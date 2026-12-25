import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { initializeProject } from '../../src/services/project-service.js';
import { repairMissingAssetSupersession } from '../../src/services/artifact-lineage-repair-service.js';
import { resolveCurrentArtifacts } from '../../src/domain/current-artifact.js';
import { readJson } from '../../src/storage/json-store.js';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const jsonSha = value => sha(`${JSON.stringify(value, null, 2)}\n`);

async function writeJson(path, value) {
  await mkdir(join(path, '..'), { recursive: true });
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`);
}

async function fixture(type = 'project_asset') {
  const root = await mkdtemp(join(tmpdir(), 'asset-supersession-'));
  await initializeProject(root, { projectId: 'ASSET-SUPERSESSION', workflowVersion: 2 });
  const state = await readJson(join(root, 'project-state.json'));
  const segmentFields = type === 'segment_asset' ? { segmentId: 'segment-001' } : {};
  const artifacts = [
    { id: 'asset-v1', type, assetType: 'initial_blocking', ...segmentFields, revision: 1,
      status: 'locked', path: 'assets/v1.png', mediaKind: 'image', lockedByReviewId: 'review-v1' },
    { id: 'asset-v2', type, assetType: 'initial_blocking', ...segmentFields, revision: 2,
      status: 'locked', path: 'assets/v2.png', mediaKind: 'image', lockedByReviewId: 'review-v2',
      supersedesRevision: 1, repairReason: 'independently reviewed composition correction' }
  ];
  for (const [index, artifact] of artifacts.entries()) {
    const bytes = Buffer.from(`image-${index + 1}`);
    await mkdir(join(root, 'assets'), { recursive: true });
    await writeFile(join(root, artifact.path), bytes);
    artifact.sha256 = sha(bytes);
    await writeJson(join(root, 'reviews', `${artifact.lockedByReviewId}.json`), {
      id: artifact.lockedByReviewId, artifactId: artifact.id, decision: 'approved', actor: 'human',
      createdAt: `2026-11-04T10:0${index}:00.000Z`, artifactSha256: artifact.sha256
    });
  }
  await writeJson(join(root, 'project-state.json'), { ...state, artifacts });
  return { root, artifacts, input: {
    artifactId: 'asset-v2', priorArtifactId: 'asset-v1',
    expectedArtifactSha256: artifacts[1].sha256, expectedPriorSha256: artifacts[0].sha256,
    note: 'isolated missing-pointer repair'
  } };
}

for (const type of ['project_asset', 'segment_asset']) {
  test(`repairs a proven missing ${type} supersession pointer without changing media or reviews`, async () => {
    const { root, input } = await fixture(type);
    const before = await readJson(join(root, 'project-state.json'));
    const preservedPaths = ['assets/v1.png', 'assets/v2.png', 'reviews/review-v1.json', 'reviews/review-v2.json'];
    const preserved = await Promise.all(preservedPaths.map(path => readFile(join(root, path))));
    const result = await repairMissingAssetSupersession(root, input);
    const after = await readJson(join(root, 'project-state.json'));
    assert.equal(after.artifacts.length, before.artifacts.length);
    assert.equal(after.artifacts[0].supersedesArtifactId, undefined);
    assert.equal(after.artifacts[1].supersedesArtifactId, 'asset-v1');
    assert.equal(after.artifacts[1].supersedesRevision, 1);
    for (const [index, path] of preservedPaths.entries()) {
      assert.deepEqual(await readFile(join(root, path)), preserved[index]);
    }
    const lineage = resolveCurrentArtifacts(after.artifacts);
    assert.ok(lineage.current.some(a => a.id === 'asset-v2'));
    assert.ok(lineage.supersededIds.includes('asset-v1'));
    const evidence = await readJson(join(root, result.evidencePath));
    assert.equal(evidence.kind, 'missing_asset_supersession_repair');
    assert.equal(evidence.beforeStateSha256, jsonSha(before));
    assert.equal(evidence.afterStateSha256, jsonSha(after));
    assert.equal(evidence.evidenceSha256, jsonSha({ ...evidence, evidenceSha256: null }));
    assert.deepEqual(await readJson(join(root, evidence.beforeStatePath)), before);
    assert.deepEqual(await readJson(join(root, evidence.afterStatePath)), after);
    const journal = await readJson(join(root, '.transactions', `${result.repairId}.json`));
    assert.equal(journal.status, 'COMPLETE');
    assert.equal(journal.writes.length, 4);
    await assert.rejects(repairMissingAssetSupersession(root, input));
  });
}

test('rejects unproven replacements without writing project or repair evidence', async t => {
  const cases = [
    ['missing declared revision', async ({ root }) => {
      const state = await readJson(join(root, 'project-state.json'));
      delete state.artifacts[1].supersedesRevision;
      await writeJson(join(root, 'project-state.json'), state);
    }],
    ['nonconsecutive revision', async ({ root }) => {
      const state = await readJson(join(root, 'project-state.json'));
      state.artifacts[1].revision = 3;
      state.artifacts[1].supersedesRevision = 3;
      await writeJson(join(root, 'project-state.json'), state);
    }],
    ['existing pointer', async ({ root }) => {
      const state = await readJson(join(root, 'project-state.json'));
      state.artifacts[1].supersedesArtifactId = 'asset-v1';
      await writeJson(join(root, 'project-state.json'), state);
    }],
    ['different segment', async ({ root }) => {
      const state = await readJson(join(root, 'project-state.json'));
      state.artifacts[1].segmentId = 'segment-002';
      await writeJson(join(root, 'project-state.json'), state);
    }],
    ['ambiguous predecessor', async ({ root }) => {
      const state = await readJson(join(root, 'project-state.json'));
      state.artifacts.push({ ...state.artifacts[0], id: 'other-current-v1', path: 'assets/other.png' });
      await writeJson(join(root, 'project-state.json'), state);
    }],
    ['expected successor SHA mismatch', async ({ input }) => { input.expectedArtifactSha256 = '0'.repeat(64); }],
    ['changed prior bytes', async ({ root }) => writeFile(join(root, 'assets/v1.png'), 'tampered')]
  ];
  for (const [name, alter] of cases) await t.test(name, async () => {
    const context = await fixture();
    await alter(context);
    const before = await readFile(join(context.root, 'project-state.json'));
    await assert.rejects(repairMissingAssetSupersession(context.root, context.input));
    assert.deepEqual(await readFile(join(context.root, 'project-state.json')), before);
    assert.deepEqual(await readdir(join(context.root, 'evidence/lineage-repairs')).catch(error => error.code === 'ENOENT' ? [] : Promise.reject(error)), []);
  });
});
