import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { initializeProject } from '../../src/services/project-service.js';
import { registerArtifact } from '../../src/services/intake-service.js';
import { repairLegacyCrossScopeSupersession, repairMechanicalPromptScope, repairDraftShotNarrationMissingSegmentScope } from '../../src/services/artifact-lineage-repair-service.js';
import { resolveCurrentArtifacts } from '../../src/domain/current-artifact.js';
import { readJson } from '../../src/storage/json-store.js';

async function writeJson(path, value) {
  await mkdir(join(path, '..'), { recursive: true });
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`);
}

async function draftScopeFixture(mutate = () => {}) {
  const root = await mkdtemp(join(tmpdir(), 'draft-narration-scope-'));
  await initializeProject(root, { projectId: 'NARRATION-SCOPE', workflowVersion: 2 });
  const state = await readJson(join(root, 'project-state.json'));
  const bodies = ['prior', 'draft'].map((id, index) => ({ id, segmentId: 'segment-001',
    sourceSegmentId: 'segment-001', revision: index + 1, status: 'draft',
    shots: [{ shotId: 'shot-01', physicalActions: ['抬手'], cameraMove: '固定',
      lightSources: ['左侧日光'], emotionThroughAction: '低头' }] }));
  const artifacts = bodies.map((body, index) => ({ id: body.id, type: 'shot_narration',
    revision: body.revision, path: `${body.id}.json`, status: index ? 'draft' : 'locked',
    ...(index ? { supersedesArtifactId: 'prior' } : { segmentId: 'segment-001', lockedByReviewId: 'prior-review' }) }));
  mutate({ bodies, artifacts });
  for (const [index, body] of bodies.entries()) {
    await writeJson(join(root, artifacts[index].path), body);
    artifacts[index].sha256 = createHash('sha256').update(await readFile(join(root, artifacts[index].path))).digest('hex');
  }
  await writeJson(join(root, 'reviews/prior-review.json'), { id: 'prior-review', artifactId: 'prior',
    actor: 'human', decision: 'approved', artifactSha256: artifacts[0].sha256 });
  await writeJson(join(root, 'project-state.json'), { ...state, artifacts });
  return { root, input: { artifactId: 'draft', priorArtifactId: 'prior',
    expectedArtifactSha256: artifacts[1].sha256, expectedPriorSha256: artifacts[0].sha256, note: 'isolated fixture' } };
}

test('repairs only missing draft narration scope and commits before/after evidence without changing bytes or review', async () => {
  const { root, input } = await draftScopeFixture();
  const before = await readJson(join(root, 'project-state.json'));
  const files = ['draft.json', 'prior.json', 'reviews/prior-review.json'];
  const bytes = await Promise.all(files.map(path => readFile(join(root, path))));
  const result = await repairDraftShotNarrationMissingSegmentScope(root, input);
  const after = await readJson(join(root, 'project-state.json'));
  const expected = structuredClone(before);
  expected.artifacts[1].segmentId = 'segment-001';
  expected.updatedAt = after.updatedAt;
  assert.deepEqual(after, expected);
  for (const [index, path] of files.entries()) assert.deepEqual(await readFile(join(root, path)), bytes[index]);
  const evidence = await readJson(join(root, result.evidencePath));
  assert.deepEqual(await readJson(join(root, evidence.beforeStatePath)), before);
  assert.deepEqual(await readJson(join(root, evidence.afterStatePath)), after);
  const sha = value => createHash('sha256').update(`${JSON.stringify(value, null, 2)}\n`).digest('hex');
  assert.equal(evidence.beforeStateSha256, sha(before));
  assert.equal(evidence.afterStateSha256, sha(after));
  assert.equal(evidence.evidenceSha256, sha({ ...evidence, evidenceSha256: null }));
  const lineage = resolveCurrentArtifacts(after.artifacts);
  assert.equal(lineage.current[0].id, 'draft');
  assert.deepEqual(lineage.supersededIds, ['prior']);
  const journal = await readJson(join(root, '.transactions', `${result.repairId}.json`));
  assert.equal(journal.status, 'COMPLETE');
  assert.equal(journal.writes.length, 4);
  await assert.rejects(repairDraftShotNarrationMissingSegmentScope(root, input));
});

test('draft narration scope recovery rejects unproven states without writes', async t => {
  const cases = [
    ['locked target', ({ artifacts }) => { artifacts[1].status = 'locked'; artifacts[1].lockedByReviewId = 'target-review'; }],
    ['existing segment scope', ({ artifacts }) => { artifacts[1].segmentId = 'segment-002'; }],
    ['other nonempty scope', ({ artifacts }) => { artifacts[1].scopeKey = 'other'; }],
    ['different payload segment', ({ bodies }) => { bodies[1].segmentId = 'segment-002'; }],
    ['different payload source segment', ({ bodies }) => { bodies[1].sourceSegmentId = 'segment-002'; }],
    ['invalid narration body', ({ bodies }) => { bodies[1].shots = []; }],
    ['payload id mismatch', ({ bodies }) => { bodies[1].id = 'other'; }],
    ['payload revision mismatch', ({ bodies }) => { bodies[1].revision = 10; }],
    ['payload not draft', ({ bodies }) => { bodies[1].status = 'locked'; }],
    ['prior payload wrong segment', ({ bodies }) => { bodies[0].segmentId = 'segment-002'; }],
    ['prior not locked', ({ artifacts }) => { artifacts[0].status = 'draft'; delete artifacts[0].lockedByReviewId; }],
    ['missing supersession', ({ artifacts }) => { delete artifacts[1].supersedesArtifactId; }],
    ['expected target SHA mismatch', null, async ({ input }) => { input.expectedArtifactSha256 = '0'.repeat(64); }],
    ['expected prior SHA mismatch', null, async ({ input }) => { input.expectedPriorSha256 = '0'.repeat(64); }],
    ['changed target bytes', null, async ({ root }) => writeFile(join(root, 'draft.json'), '{}')],
    ['changed prior bytes', null, async ({ root }) => writeFile(join(root, 'prior.json'), '{}')],
    ['wrong review SHA', null, async ({ root }) => writeJson(join(root, 'reviews/prior-review.json'),
      { artifactId: 'prior', actor: 'human', decision: 'approved', artifactSha256: '0'.repeat(64) })],
    ['prior is no longer current', null, async ({ root }) => {
      const state = await readJson(join(root, 'project-state.json'));
      state.artifacts.push({ ...state.artifacts[0], id: 'new-prior', revision: 3, supersedesArtifactId: 'prior' });
      await writeJson(join(root, 'project-state.json'), state);
    }]
  ];
  for (const [name, mutate, alter] of cases) await t.test(name, async () => {
    const fixture = await draftScopeFixture(mutate ?? undefined);
    await alter?.(fixture);
    const before = await readFile(join(fixture.root, 'project-state.json'));
    await assert.rejects(repairDraftShotNarrationMissingSegmentScope(fixture.root, fixture.input));
    assert.deepEqual(await readFile(join(fixture.root, 'project-state.json')), before);
    assert.deepEqual(await readdir(join(fixture.root, 'evidence/lineage-repairs')).catch(e => e.code === 'ENOENT' ? [] : Promise.reject(e)), []);
  });
});

test('repairs only a locked one-to-one legacy cross-scope supersession without deleting either artifact', async () => {
  const root = await mkdtemp(join(tmpdir(), 'lineage-repair-'));
  await initializeProject(root, { projectId: 'LINEAGE-1', workflowVersion: 2 });
  await writeJson(join(root, 'prompts', 'narration-v1.json'), { id: 'narration-v1', segmentId: 'A1' });
  await writeJson(join(root, 'prompts', 'narration-v2.json'), { id: 'narration-v2', segmentId: 'segment-001' });
  await writeJson(join(root, 'planning', 'alias.json'), {
    schemaVersion: 1,
    id: 'alias-a1',
    kind: 'segment_id_alias',
    projectId: 'LINEAGE-1',
    storyPlanSegmentId: 'A1',
    canonicalSegmentId: 'segment-001',
    oneToOne: true
  });
  await registerArtifact(root, { id: 'narration-v1', type: 'shot_narration', segmentId: 'A1', revision: 1, status: 'draft', path: 'prompts/narration-v1.json' });
  await registerArtifact(root, { id: 'narration-v2', type: 'shot_narration', segmentId: 'segment-001', revision: 2, status: 'draft', path: 'prompts/narration-v2.json', supersedesArtifactId: 'narration-v1' });

  const before = await readJson(join(root, 'project-state.json'));
  assert.throws(() => resolveCurrentArtifacts(before.artifacts), /cannot supersede a different scope/);
  const result = await repairLegacyCrossScopeSupersession(root, {
    artifactId: 'narration-v2', priorArtifactId: 'narration-v1', segmentAliasPath: 'planning/alias.json', note: 'repair fixture'
  });
  const after = await readJson(join(root, 'project-state.json'));
  assert.equal(after.artifacts.length, 2);
  assert.equal(after.artifacts.find(item => item.id === 'narration-v2').supersedesArtifactId, undefined);
  assert.doesNotThrow(() => resolveCurrentArtifacts(after.artifacts));
  const evidence = await readJson(join(root, result.evidencePath));
  assert.equal(evidence.removedSupersession.originalSupersedesArtifactId, 'narration-v1');
  assert.equal(evidence.segmentAlias.canonicalSegmentId, 'segment-001');
});

test('refuses a repair when the supplied alias does not prove the exact scope mapping', async () => {
  const root = await mkdtemp(join(tmpdir(), 'lineage-repair-mismatch-'));
  await initializeProject(root, { projectId: 'LINEAGE-2', workflowVersion: 2 });
  await writeJson(join(root, 'prompts', 'narration-v1.json'), { id: 'narration-v1' });
  await writeJson(join(root, 'prompts', 'narration-v2.json'), { id: 'narration-v2' });
  await writeJson(join(root, 'planning', 'alias.json'), {
    schemaVersion: 1, id: 'wrong-alias', kind: 'segment_id_alias', projectId: 'LINEAGE-2',
    storyPlanSegmentId: 'wrong', canonicalSegmentId: 'segment-001', oneToOne: true
  });
  await registerArtifact(root, { id: 'narration-v1', type: 'shot_narration', segmentId: 'A1', revision: 1, status: 'draft', path: 'prompts/narration-v1.json' });
  await registerArtifact(root, { id: 'narration-v2', type: 'shot_narration', segmentId: 'segment-001', revision: 2, status: 'draft', path: 'prompts/narration-v2.json', supersedesArtifactId: 'narration-v1' });
  await assert.rejects(
    repairLegacyCrossScopeSupersession(root, { artifactId: 'narration-v2', priorArtifactId: 'narration-v1', segmentAliasPath: 'planning/alias.json', note: 'repair fixture' }),
    /does not prove/
  );
  const state = await readJson(join(root, 'project-state.json'));
  assert.equal(state.artifacts.find(item => item.id === 'narration-v2').supersedesArtifactId, 'narration-v1');
});

async function mechanicalScopeFixture(prefix, { priorReviewedAt = '2026-09-09T10:32:00.000Z' } = {}) {
  const { createHash } = await import('node:crypto');
  const sha = text => createHash('sha256').update(text).digest('hex');
  const root = await mkdtemp(join(tmpdir(), prefix));
  await initializeProject(root, { projectId: 'MECH-SCOPE', workflowVersion: 2 });
  const state = await readJson(join(root, 'project-state.json'));
  const artifacts = [];
  async function locked(artifact, body, reviewedAt) {
    const path = join(root, artifact.path);
    await mkdir(join(path, '..'), { recursive: true });
    await writeFile(path, body);
    const reviewId = `review-${artifact.id}`;
    await writeJson(join(root, 'reviews', `${reviewId}.json`), {
      id: reviewId, artifactId: artifact.id, decision: 'approved', createdAt: reviewedAt,
      actor: 'system', autoLocked: true, submittedArtifactSha256: sha(body), artifactSha256: sha(body)
    });
    artifacts.push({ ...artifact, revision: 1, status: 'locked', sha256: sha(body), lockedByReviewId: reviewId });
  }
  const segments = [];
  for (const segmentId of ['FR001', 'FR002']) {
    const oldPrompt = `${segmentId} v37 prompt`;
    const newPrompt = `${segmentId} v38 prompt`;
    await locked({ id: `${segmentId}-v37-prompt`, type: 'seedance_prompt', path: `work/v37/${segmentId}/execution-prompt.txt` }, oldPrompt, priorReviewedAt);
    await locked({ id: `${segmentId}-v37-package`, type: 'execution_package', path: `work/v37/${segmentId}/reviewed-package.json` },
      `${JSON.stringify({ segmentId, input: { prompt: oldPrompt } })}\n`, priorReviewedAt);
    await locked({ id: `${segmentId}-v38-prompt`, type: 'seedance_prompt', path: `work/v38/${segmentId}/execution-prompt.txt` }, newPrompt, '2026-09-09T10:53:00.000Z');
    segments.push({ id: segmentId, executionPrompt: { path: `work/v38/${segmentId}/execution-prompt.txt`, sha256: sha(newPrompt) } });
  }
  const packageBody = `${JSON.stringify({ executionClass: 'mechanical_asset_prompt', segments })}\n`;
  await locked({ id: 'v38-mechanical-package', type: 'execution_package', path: 'work/v38/mechanical-execution-package.json' }, packageBody, '2026-09-09T10:48:00.000Z');
  artifacts.find(item => item.id === 'v38-mechanical-package').executionClass = 'mechanical_asset_prompt';
  await writeJson(join(root, 'project-state.json'), { ...state, artifacts });
  return root;
}

test('scopes legacy unscoped mechanical prompts from locked package bindings and keeps every artifact', async () => {
  const root = await mechanicalScopeFixture('mech-scope-');
  const before = await readJson(join(root, 'project-state.json'));
  assert.throws(() => resolveCurrentArtifacts(before.artifacts), /ambiguous current seedance_prompt\|\|\|\|\|/);

  const result = await repairMechanicalPromptScope(root, {
    packageId: 'v38-mechanical-package', priorIds: ['FR001-v37-prompt', 'FR002-v37-prompt'], note: 'fixture'
  });
  const after = await readJson(join(root, 'project-state.json'));
  assert.equal(after.artifacts.length, before.artifacts.length);
  const byId = new Map(after.artifacts.map(item => [item.id, item]));
  assert.equal(byId.get('FR001-v38-prompt').segmentId, 'FR001');
  assert.equal(byId.get('FR001-v38-prompt').supersedesArtifactId, 'FR001-v37-prompt');
  assert.equal(byId.get('FR002-v37-prompt').segmentId, 'FR002');
  assert.equal(byId.get('FR002-v37-prompt').status, 'locked');
  const lineage = resolveCurrentArtifacts(after.artifacts);
  assert.ok(lineage.current.some(item => item.id === 'FR002-v38-prompt'));
  assert.ok(lineage.supersededIds.includes('FR001-v37-prompt'));
  const evidence = await readJson(join(root, result.evidencePath));
  assert.equal(evidence.kind, 'mechanical_prompt_scope_repair');
  assert.equal(evidence.scoped[0].priorBoundBy[0].packageId, 'FR001-v37-package');
});

test('refuses mechanical scope repair when the prior was not reviewed before its packaged successor', async () => {
  const root = await mechanicalScopeFixture('mech-scope-order-', { priorReviewedAt: '2026-09-09T11:00:00.000Z' });
  const before = await readJson(join(root, 'project-state.json'));
  await assert.rejects(
    repairMechanicalPromptScope(root, { packageId: 'v38-mechanical-package', priorIds: ['FR001-v37-prompt'], note: 'fixture' }),
    /not reviewed before/
  );
  assert.deepEqual(await readJson(join(root, 'project-state.json')), before);
});

test('refuses mechanical scope repair when a packaged prompt file changed after lock', async () => {
  const root = await mechanicalScopeFixture('mech-scope-bytes-');
  await writeFile(join(root, 'work/v38/FR002/execution-prompt.txt'), 'tampered');
  await assert.rejects(
    repairMechanicalPromptScope(root, { packageId: 'v38-mechanical-package', priorIds: [], note: 'fixture' })
  );
  const state = await readJson(join(root, 'project-state.json'));
  assert.equal(state.artifacts.some(item => item.segmentId), false);
});

test('refuses mechanical scope repair when the project lineage is not the unscoped prompt ambiguity', async () => {
  const root = await mechanicalScopeFixture('mech-scope-clean-');
  const state = await readJson(join(root, 'project-state.json'));
  state.artifacts = state.artifacts.filter(item => !/^FR00[12]-v37-prompt$|^FR002-v38-prompt$/.test(item.id));
  await writeJson(join(root, 'project-state.json'), state);
  await assert.rejects(
    repairMechanicalPromptScope(root, { packageId: 'v38-mechanical-package', priorIds: [], note: 'fixture' }),
    /requires the current unscoped seedance_prompt ambiguity/
  );
});
