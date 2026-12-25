import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { verifyGeometryAxisResolution, verifiedGeometryAxisResolution, assertGeometryAxisContractBinding } from '../../src/services/geometry-axis-resolution-service.js';
import { compileAssetManifest, assertLockedAssetInputs } from '../../src/services/asset-service.js';

async function fixture(t, mutate = () => {}) {
  const root = await mkdtemp(join(tmpdir(), 'geometry-axis-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'reviews'));
  const project = { projectId: 'axis-test', realismContractsVersion: 2, artifacts: [] };
  async function lock(id, type, payload, extra = {}) {
    const raw = JSON.stringify(payload), sha256 = createHash('sha256').update(raw).digest('hex');
    const a = { id, type, revision: 1, status: 'locked', path: `${id}.json`, sha256, lockedByReviewId: `review-${id}`, ...extra };
    await writeFile(join(root, a.path), raw);
    await writeFile(join(root, 'reviews', `${a.lockedByReviewId}.json`), JSON.stringify({ actor: 'human', decision: 'approved', artifactId: id, artifactSha256: sha256 }));
    project.artifacts.push(a); return a;
  }
  const shot = { shotId: 'S1', segmentId: 'segment-001', sceneId: 'main', characterIds: ['a', 'b'],
    shotContract: '肩后观察，左侧人物等待，稳定观察', blocking: '窗侧半区不越轴，右侧人物看左侧人物',
    directorIntent: { signals: { complexBlocking: false, complexPhysicalAction: false } },
    assetUse: { role: 'identity_scene_and_explicit_performance', notAnExactFirstFrame: true } };
  const control = { executionUnitStrategy: 'single_take', plannedShotCount: 1, generatedUnitShotCount: 1, requiresIndependentShotControl: false };
  const story = { id: 'story', shotPlanning: { mode: 'shotlist', shots: [shot] }, videoSegments: [{ segmentId: 'segment-001', executionControlContract: control }],
    assetPlan: [{ assetType: 'first_frame_state', decision: 'skipped' }] };
  const segment = { id: 'segment-001', projectAssetIds: ['environment'], segmentAssetRequirements: [] };
  const geometry = { kind: 'scene_geometry_v2', version: 2, id: 'geometry', projectId: project.projectId, sceneId: 'main', applicability: 'required', directorLabel: '1/4',
    observableAnchor: Object.fromEntries(['openingDirection', 'entranceExitRelation', 'pathToDepthPlane', 'wallReveal', 'depthRead'].map(k => [k, 'observable'])),
    landmarks: ['window', 'curtain'].map(id => ({ id, worldRelation: 'fixed world', screenRelation: 'camera dependent' })),
    screenDirectionAxes: { characterTravel: 'last step', cameraSide: 'window half', eyelineAxis: 'mutual' },
    reverseShotMap: [{ shotId: shot.shotId, cameraSide: shot.shotContract, preservedScreenDirection: shot.blocking }],
    responsibility: 'observable space geometry, landmarks and screen-direction continuity only', mustNotControl: ['identity'], sourceBindings: [] };
  mutate({ project, story, shot, segment, geometry });
  const sa = await lock('story', 'story_plan', story);
  const env = await lock('environment', 'project_asset', { room: 'main' }, { sceneId: 'main', assetType: 'scene_multiview' });
  geometry.sourceBindings = [sa, env].map(a => ({ id: a.id, revision: a.revision, sha256: a.sha256 }));
  const ga = await lock('geometry', 'scene_geometry', geometry, { sceneId: geometry.sceneId, applicability: geometry.applicability });
  Object.assign(project, { verifiedStoryPlanId: sa.id, verifiedStoryPlanPayload: story, verifiedStoryPlanPayloadSha256: sa.sha256 });
  return { root, project, segment, geometry, sa, env, ga };
}

test('exact current geometry resolves only its named shot to non-media authority', async t => {
  const f = await fixture(t), before = structuredClone(f.project);
  await verifyGeometryAxisResolution(f.root, f.project, f.segment);
  const evidence = verifiedGeometryAxisResolution(f.project, f.segment);
  assert.equal(evidence.kind, 'non_media_geometry_axis_resolution_v1');
  assert.equal(evidence.geometry.sha256, f.ga.sha256);
  assert.equal(evidence.pixelReviewClaim, false);
  assertGeometryAxisContractBinding(evidence, [f.ga]);
  assert.throws(() => assertGeometryAxisContractBinding(evidence, []), /exact locked geometry/);
  assert.throws(() => assertGeometryAxisContractBinding(evidence, [{ ...f.ga, sha256: 'f'.repeat(64) }]), /exact locked geometry/);
  assert.deepEqual(f.project, before);
  assert.equal(verifiedGeometryAxisResolution({ ...f.project }, f.segment), null, 'caller supplied context cannot forge proof');
  f.project.verifiedStoryPlanPayload.shotPlanning.shots[0].blocking = 'changed';
  assert.equal(verifiedGeometryAxisResolution(f.project, f.segment), null);
});

for (const [label, mutate] of [
  ['missing shot map', f => { f.geometry.reverseShotMap = []; }],
  ['wrong scene', f => { f.geometry.sceneId = 'other'; }],
  ['changed camera relation', f => { f.geometry.reverseShotMap[0].cameraSide += 'changed'; }],
  ['changed blocking relation', f => { f.geometry.reverseShotMap[0].preservedScreenDirection += 'changed'; }],
  ['complex blocking', f => { f.shot.directorIntent.signals.complexBlocking = true; }],
  ['complex action', f => { f.shot.directorIntent.signals.complexPhysicalAction = true; }],
  ['explicit board in story', f => { f.story.assetPlan.push({ assetType: 'dialogue_axis_board', decision: 'required' }); }],
  ['explicit board in signals', f => { f.shot.directorIntent.signals.requiredAssetTypes = ['dialogue_axis_board']; }],
  ['explicit board in segment', f => { f.segment.segmentAssetRequirements = ['dialogue_axis_board']; }],
  ['unselected environment', f => { f.segment.projectAssetIds = []; }],
  ['later unmapped shot', f => { f.shot.shotId = 'S6'; }]
]) test(`geometry axis does not resolve ${label}`, async t => {
  const f = await fixture(t, mutate);
  await verifyGeometryAxisResolution(f.root, f.project, f.segment);
  assert.equal(verifiedGeometryAxisResolution(f.project, f.segment), null);
});

for (const [label, mutate] of [
  ['stale story bytes', async f => { await writeFile(join(f.root, f.sa.path), '{}'); }],
  ['stale environment bytes', async f => { await writeFile(join(f.root, f.env.path), '{}'); }],
  ['stale geometry bytes', async f => { await writeFile(join(f.root, f.ga.path), '{}'); }],
  ['unlocked source', async f => { f.env.status = 'draft'; }],
  ['bad review', async f => { await writeFile(join(f.root, 'reviews', `${f.ga.lockedByReviewId}.json`), '{}'); }]
]) test(`geometry axis rejects ${label}`, async t => {
  const f = await fixture(t); await mutate(f);
  await assert.rejects(verifyGeometryAxisResolution(f.root, f.project, f.segment));
  assert.equal(verifiedGeometryAxisResolution(f.project, f.segment), null);
});

test('unlocked geometry cannot resolve axis', async t => {
  const f = await fixture(t); f.ga.status = 'draft';
  await verifyGeometryAxisResolution(f.root, f.project, f.segment);
  assert.equal(verifiedGeometryAxisResolution(f.project, f.segment), null);
});

test('asset compiler preserves capability requirement and pixel audit while resolving only implicit axis to evidence', async t => {
  const f = await fixture(t);
  Object.assign(f.segment, { status: 'locked', lockedByReviewId: 'review-segment', previousSegmentId: null, nextSegmentId: null });
  Object.assign(f.env, { visualContractVersion: 1, visualAuditId: 'audit-env' });
  const cap = { id: 'capability', type: 'capability_manifest', status: 'locked', revision: 1, path: 'capability.json',
    lockedByReviewId: 'review-capability', routePrecision: 'explicit_v2', storyPlanSchemaVersion: 2,
    storyPlanId: f.sa.id, storyPlanSha256: f.sa.sha256, projectRequiredAssets: [],
    requiredAssetsBySegment: { [f.segment.id]: ['dialogue_axis_board'] } };
  const audit = { id: 'audit-env', type: 'asset_visual_audit', status: 'locked', revision: 1,
    path: 'audit-env.json', lockedByReviewId: 'review-audit-env', assetId: f.env.id, assetType: f.env.assetType,
    assetRevision: 1, assetSha256: f.env.sha256, decision: 'PASS', inspectionMode: 'multimodal_pixels',
    inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'inspect-env', blockerCount: 0 };
  f.project.artifacts.push(cap, audit);
  Object.assign(f.project, { workflowVersion: 2, directorRoutingVersion: 1,
    verifiedCapabilityManifestId: cap.id, segments: [f.segment] });
  assert.throws(() => assertLockedAssetInputs(compileAssetManifest(f.project, f.segment)), /not locked/);
  await verifyGeometryAxisResolution(f.root, f.project, f.segment);
  const manifest = compileAssetManifest(f.project, f.segment);
  assertLockedAssetInputs(manifest);
  assert.deepEqual(manifest.items.map(i => i.type), ['scene_multiview']);
  assert.equal(manifest.nonMediaAxisAuthorityResolution.geometry.sha256, f.ga.sha256);
  assert.deepEqual(cap.requiredAssetsBySegment[f.segment.id], ['dialogue_axis_board']);
  audit.decision = 'FAIL';
  await verifyGeometryAxisResolution(f.root, f.project, f.segment);
  assert.throws(() => compileAssetManifest(f.project, f.segment), /audit/);
});

test('legacy scene descriptor needs exact selected environment plus canonical scene scope', async t => {
  const f = await fixture(t);
  delete f.env.sceneId;
  f.segment.sceneId = 'main';
  await verifyGeometryAxisResolution(f.root, f.project, f.segment);
  assert(verifiedGeometryAxisResolution(f.project, f.segment));
  f.segment.sceneId = 'other';
  await verifyGeometryAxisResolution(f.root, f.project, f.segment);
  assert.equal(verifiedGeometryAxisResolution(f.project, f.segment), null);
});
