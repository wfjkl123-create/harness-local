import '../helpers/clean-temp.js';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runAssetVisualAudit } from '../../src/commands/asset-visual-audit.js';
import { initializeProject } from '../../src/services/project-service.js';
import { registerArtifact } from '../../src/services/intake-service.js';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';
import { sha256File } from '../../src/storage/checksum.js';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'source-preservation-cli-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await initializeProject(root, { projectId: 'SOURCE-AUDIT-TEST', workflowVersion: 2 });
  const state = await readJson(join(root, 'project-state.json'));
  async function locked(id, type, content, extra = {}) {
    const path = `planning/${id}.json`;
    await writeJsonAtomic(join(root, path), content);
    const sha256 = await sha256File(join(root, path));
    const artifact = { id, type, revision: 1, status: 'locked', path, sha256, lockedByReviewId: `review-${id}`, ...extra };
    await writeJsonAtomic(join(root, 'reviews', `${artifact.lockedByReviewId}.json`), {
      id: artifact.lockedByReviewId, actor: 'human', decision: 'approved', artifactId: id, artifactSha256: sha256
    });
    state.artifacts.push(artifact);
    return artifact;
  }
  const source = await locked('source', 'reference_video', { syntheticTestBytes: true });
  const story = await locked('story', 'story_plan', { schemaVersion: 2 });
  const manifest = { id: 'cap', schemaVersion: 1, kind: 'capability_manifest', routeVersion: 'director-route-v7',
    routePrecision: 'explicit_v2', storyPlanSchemaVersion: 2, projectId: state.projectId,
    storyPlanId: story.id, storyPlanSha256: story.sha256, projectType: 'narrative', directorialVoice: 'source retention',
    projectRequiredAssets: [], requiredAssetsBySegment: { 'segment-001': ['character_product_state'] }, requiredArtifactsBySegment: {},
    createdAt: '2026-09-16T00:00:00Z',
    executability: { status: 'PASS', findings: [], generationGuidance: [{ segmentId: 'segment-001', durationSec: 5 }] },
    shots: [{ shotId: 'shot-001', segmentId: 'segment-001', sceneId: 'scene-001', legacyInference: false,
      characterIds: ['lead', 'background'], capabilities: [{ id: 'character-performance-v1', reason: 'preserve source people' }],
      requiredSkillIds: ['seedance2-prompt'], requiredAssets: ['character_product_state'] }] };
  const cap = await locked('cap', 'capability_manifest', manifest, { storyPlanId: story.id, storyPlanSha256: story.sha256,
    routePrecision: 'explicit_v2', storyPlanSchemaVersion: 2, segmentIds: ['segment-001'] });
  state.verifiedCapabilityManifestId = cap.id;
  state.directorRoutingVersion = 1;
  await writeJsonAtomic(join(root, 'segments', 'segment-001.json'), { id: 'segment-001', duration: 5 });
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  const sourcePreservation = { kind: 'source_preservation', referenceVideoId: source.id, referenceVideoSha256: source.sha256,
    storyPlanId: story.id, storyPlanSha256: story.sha256, capabilityManifestId: cap.id, capabilityManifestSha256: cap.sha256,
    segmentId: 'segment-001', characterIds: ['lead', 'background'] };
  await writeFile(join(root, 'assets', 'source-clip.mp4'), 'synthetic isolated test bytes');
  const asset = await registerArtifact(root, { id: 'source-clip', type: 'segment_asset', revision: 1, status: 'draft',
    path: 'assets/source-clip.mp4', assetType: 'character_product_state', mediaKind: 'video', segmentId: 'segment-001',
    sourcePreservation, visualAuditId: 'audit-source' });
  const audit = { id: 'audit-source', kind: 'asset_visual_audit', assetId: asset.id, assetType: asset.assetType,
    assetRevision: 1, assetSha256: asset.sha256, decision: 'PASS', inspectionMode: 'multimodal_pixels',
    inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'synthetic-reviewer', observedIdentityCount: 2,
    checks: [{ id: 'asset_role_fidelity', result: 'PASS', evidence: 'Synthetic test evidence only.' }],
    blockerCount: 0, reviewedAt: '2026-09-16T00:00:00Z', mediaKind: 'video', segmentId: 'segment-001', sourcePreservation };
  const input = join(root, 'reviews', 'audit-input.json');
  await writeJsonAtomic(input, audit);
  return { root, input, audit, asset };
}

test('complete audit command registers and auto-locks checksum-bound source-preserved video audit', async t => {
  const { root, input, audit } = await fixture(t);
  const result = await runAssetVisualAudit(['--project', root, '--input', input]);
  assert.equal(result.artifact.status, 'locked');
  const state = await readJson(join(root, 'project-state.json'));
  const registered = state.artifacts.find(item => item.id === audit.id);
  assert.equal(registered.observedIdentityCount, 2);
  assert.deepEqual(registered.sourcePreservation, audit.sourcePreservation);
  assert.equal(registered.mediaKind, 'video');
  const review = await readJson(join(root, 'reviews', `${registered.lockedByReviewId}.json`));
  assert.equal(review.artifactSha256, registered.sha256);
});

test('direct intake cannot bypass source cast validation in the audit command', async t => {
  const { root, input, audit } = await fixture(t);
  audit.sourcePreservation.characterIds = ['lead', 'stranger'];
  await writeJsonAtomic(input, audit);
  await assert.rejects(registerArtifact(root, { ...audit, type: 'asset_visual_audit', revision: 1, status: 'draft', path: 'reviews/audit-input.json' }), /registered asset provenance/);
  assert.ok(!(await readJson(join(root, 'project-state.json'))).artifacts.some(item => item.id === audit.id));
});


test('CLI process executes the full source audit registration and persisted lock', async t => {
  const { root, input, audit } = await fixture(t);
  await promisify(execFile)(process.execPath, [fileURLToPath(new URL('../../src/cli.js', import.meta.url)),
    'asset-visual-audit', '--project', root, '--input', input]);
  const state = await readJson(join(root, 'project-state.json'));
  const result = state.artifacts.find(item => item.id === audit.id);
  assert.equal(result.status, 'locked');
  assert.equal(result.observedIdentityCount, 2);
  assert.deepEqual(result.sourcePreservation, audit.sourcePreservation);
});
