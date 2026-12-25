import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initializeProject } from '../../src/services/project-service.js';
import { createCreativeBrief } from '../../src/services/creative-brief-service.js';
import { createStoryPlan } from '../../src/services/story-plan-service.js';
import { approveArtifact, autoLockArtifact, submitForReview } from '../../src/services/review-service.js';
import { registerArtifact } from '../../src/services/intake-service.js';
import { runAssetVisualAudit } from '../../src/commands/asset-visual-audit.js';
import { materializeApprovedAssetManifest } from '../../src/services/asset-manifest-materialization-service.js';
import { verifyAssetManifestEvidence } from '../../src/services/asset-manifest-evidence-service.js';
import { compileProjectAssetManifest } from '../../src/commands/assets.js';
import { persistSegmentation } from '../../src/services/segmentation-workflow-service.js';
import { routeLockedStoryPlan } from '../../src/services/director-route-service.js';
import { storyPlanSegmentationFingerprint } from '../../src/domain/story-plan.js';
import { REQUIRED_VISUAL_CHECKS } from '../../src/domain/asset-visual-audit.js';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';
import { sha256File } from '../../src/storage/checksum.js';
import { creativeBrief } from '../helpers/creative-brief-fixture.js';
import { validPlan } from '../helpers/story-plan-fixture.js';

async function fixture(t, { manualAudit = false, identity = false, imageBytes } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'policy3-manifest-bridge-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await initializeProject(root, { projectId: 'STORY-1', workflowVersion: 2, reviewPolicyVersion: 3 });
  await createCreativeBrief(root, creativeBrief({ projectId: 'STORY-1' }));
  const plan = validPlan();
  if (identity) {
    plan.assetPlan = [{ assetType: 'character_identity_single_view', decision: 'required', reason: 'one approved single-view character identity covers this single shot' }];
    plan.shotPlanning.shots = [structuredClone(plan.shotPlanning.shots[0])];
    plan.shotPlanning.shots[0].durationSec = 15;
    plan.shotPlanning.shots[0].directorIntent.signals.productInteraction = 'none';
  }
  const story = await createStoryPlan(root, plan);
  await submitForReview(root, story.id);
  await approveArtifact(root, story.id, 'fixture human approved this exact merged planning bundle');
  const path = 'assets/project/product.png';
  await writeFile(join(root, path), imageBytes ?? Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jx1sAAAAASUVORK5CYII=', 'base64'));
  const asset = await registerArtifact(root, {
    id: identity ? 'girl-fullbody-v1' : 'product-1', type: 'project_asset',
    assetType: identity ? 'character_identity_single_view' : 'product_reference', revision: 1,
    status: 'draft', mediaKind: 'image', visualContractVersion: 1, path,
    ...(identity ? { characterId: 'character-a' } : {})
  });
  const auditPath = 'assets/product-audit.json';
  const auditPayload = {
    id: 'audit-product-1', kind: 'asset_visual_audit', assetId: asset.id, assetType: asset.assetType,
    assetRevision: asset.revision, assetSha256: asset.sha256, decision: 'PASS',
    inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context',
    inspectorTaskId: 'independent-fixture-reviewer', observedIdentityCount: identity ? 1 : 0,
    checks: (REQUIRED_VISUAL_CHECKS[asset.assetType] ?? ['asset_role_fidelity']).map(id => ({ id, result: 'PASS', evidence: 'isolated fixture only; no real production acceptance' })),
    blockerCount: 0, reviewedAt: new Date().toISOString()
  };
  await writeJsonAtomic(join(root, auditPath), auditPayload);
  if (manualAudit) {
    const { checks, reviewedAt, kind, ...descriptor } = auditPayload;
    await registerArtifact(root, { ...descriptor, type: 'asset_visual_audit', revision: asset.revision, status: 'draft', path: auditPath });
    await autoLockArtifact(root, auditPayload.id, 'fixture exact registered independent pixel audit');
    await autoLockArtifact(root, asset.id, 'fixture policy 3 image accepted by exact registered audit');
  } else {
    await runAssetVisualAudit(['--project', root, '--input', join(root, auditPath)]);
  }
  const state = await readJson(join(root, 'project-state.json'));
  const locked = state.artifacts.find(a => a.id === asset.id);
  const audit = state.artifacts.find(a => a.id === 'audit-product-1');
  const manifest = {
    id: 'segment-001-asset-manifest', segmentId: 'segment-001', status: 'awaiting_review',
    sourceArtifactIds: { script: story.id, shotlist: story.id },
    items: [{
      id: locked.id, type: locked.assetType, scope: 'project', status: 'locked', revision: locked.revision,
      path: locked.path, sha256: locked.sha256, lockedByReviewId: locked.lockedByReviewId, mediaKind: 'image',
      ...(identity ? { characterId: locked.characterId, visualContractVersion: 1, visualAuditId: audit.id } : {}),
      responsibility: 'product structure only', mustNotControl: ['identity', 'sound']
    }]
  };
  return { root, story, asset: locked, audit, auditPath, manifest, path: 'assets/segment-001-asset-manifest.json' };
}

function materialize(f) {
  return materializeApprovedAssetManifest(f.root, 'segment-001', { compileManifest: async () => structuredClone(f.manifest) });
}

for (const missing of ['artifact', 'manifest', 'both']) {
  test(`legacy PNG with missing ${missing} mediaKind retains exact receipts and immutable state`, async t => {
    const f = await fixture(t);
    if (missing !== 'manifest') await editState(f, s => { delete s.artifacts.find(a => a.id === f.asset.id).mediaKind; });
    if (missing !== 'artifact') delete f.manifest.items[0].mediaKind;
    const before = await readFile(join(f.root, 'project-state.json'), 'utf8');
    const receiptPath = join(f.root, 'reviews', `${f.asset.lockedByReviewId}.json`);
    const receipt = await readFile(receiptPath, 'utf8');
    const result = await materialize(f);
    await verifyAssetManifestEvidence(f.root, await readJson(join(f.root, 'project-state.json')), result.manifest, f.path);
    assert.equal(await readFile(join(f.root, 'project-state.json'), 'utf8'), before);
    assert.equal(await readFile(receiptPath, 'utf8'), receipt);
  });
}

for (const location of ['artifact', 'manifest']) {
  for (const mediaKind of ['audio', 'video', null, '']) {
    test(`legacy image fallback rejects explicit ${String(mediaKind)} on ${location}`, async t => {
      const f = await fixture(t);
      await editState(f, s => {
        const asset = s.artifacts.find(a => a.id === f.asset.id);
        if (location === 'artifact') asset.mediaKind = mediaKind;
        else delete asset.mediaKind;
      });
      if (location === 'artifact') delete f.manifest.items[0].mediaKind;
      else f.manifest.items[0].mediaKind = mediaKind;
      await assert.rejects(materialize(f));
      await assert.rejects(readFile(join(f.root, f.path)), { code: 'ENOENT' });
    });
  }
}

for (const [label, imageBytes] of [
  ['fake PNG extension', Buffer.from('not a PNG despite its filename')],
  ['partial PNG signature', Buffer.from('89504e470d0a1a', 'hex')],
  ['partial JPEG signature', Buffer.from('ffd8', 'hex')],
  ['empty file', Buffer.alloc(0)]
]) {
  test(`legacy image fallback rejects ${label} even with internally matched fixture receipts`, async t => {
    const f = await fixture(t, { imageBytes });
    await editState(f, s => { delete s.artifacts.find(a => a.id === f.asset.id).mediaKind; });
    delete f.manifest.items[0].mediaKind;
    await assert.rejects(materialize(f), /verified legacy PNG\/JPEG signature/);
  });
}

async function editState(f, change) {
  const path = join(f.root, 'project-state.json');
  const state = await readJson(path);
  change(state);
  await writeJsonAtomic(path, state);
}

async function editReview(f, change) {
  const path = join(f.root, 'reviews', `${f.asset.lockedByReviewId}.json`);
  const review = await readJson(path);
  change(review);
  await writeJsonAtomic(path, review);
}

async function editAuditPayload(f, change) {
  const path = join(f.root, f.auditPath);
  const audit = await readJson(path);
  change(audit);
  await writeJsonAtomic(path, audit);
  const sha256 = await sha256File(path);
  await editState(f, state => { state.artifacts.find(a => a.id === f.audit.id).sha256 = sha256; });
  const reviewPath = join(f.root, 'reviews', `${f.audit.lockedByReviewId}.json`);
  const review = await readJson(reviewPath);
  review.artifactSha256 = sha256;
  await writeJsonAtomic(reviewPath, review);
  await editReview(f, review => { review.machineEvidence.visualAuditSha256 = sha256; });
}

test('policy 3 materialization and consumer verify the same exact machine PASS without changing its actor or project state', async t => {
  const f = await fixture(t);
  const stateBefore = await readFile(join(f.root, 'project-state.json'), 'utf8');
  const assetReviewBefore = await readFile(join(f.root, 'reviews', `${f.asset.lockedByReviewId}.json`), 'utf8');
  const result = await materialize(f);
  assert.equal(result.review.actor, 'system');
  assert.equal(result.review.delegatedByCheckpoint, 'checkpoint_assets');
  assert.deepEqual(result.review.sourceAssetReviewIds, [f.asset.lockedByReviewId]);
  const evidence = await verifyAssetManifestEvidence(f.root, await readJson(join(f.root, 'project-state.json')), result.manifest, f.path);
  assert.equal(evidence.reviewId, result.review.id);
  assert.equal((await materialize(f)).review.id, result.review.id);
  assert.equal(await readFile(join(f.root, 'project-state.json'), 'utf8'), stateBefore);
  assert.equal(await readFile(join(f.root, 'reviews', `${f.asset.lockedByReviewId}.json`), 'utf8'), assetReviewBefore);
});

const corruptions = [
  ['stale input revision', f => editState(f, s => { s.artifacts.find(a => a.id === f.asset.id).revision += 1; })],
  ['superseded input', f => editState(f, s => { s.artifacts.push({ ...f.asset, id: 'product-successor', revision: 2, supersedesArtifactId: f.asset.id }); })],
  ['invalidated input', f => editState(f, s => { s.artifacts.find(a => a.id === f.asset.id).invalidatedByScopeRevisionId = 'later-direction'; })],
  ['old system receipt without policy 3', f => editReview(f, r => { delete r.reviewPolicyVersion; })],
  ['unreviewed system receipt', f => editReview(f, r => { r.machineReviewed = false; })],
  ['wrong review actor', f => editReview(f, r => { r.actor = 'assistant'; })],
  ['machine receipt relabeled as human', f => editReview(f, r => { r.actor = 'human'; })],
  ['wrong review asset SHA', f => editReview(f, r => { r.machineEvidence.assetSha256 = '0'.repeat(64); })],
  ['wrong review audit SHA', f => editReview(f, r => { r.machineEvidence.visualAuditSha256 = '0'.repeat(64); })],
  ['invalidated pixel audit', f => editState(f, s => { s.artifacts.find(a => a.id === f.audit.id).invalidatedByScopeRevisionId = 'later-direction'; })],
  ['changed asset bytes', f => writeFile(join(f.root, f.asset.path), 'changed bytes')],
  ['changed audit bytes', f => writeFile(join(f.root, f.auditPath), '{}')],
  ['FAIL payload despite rehashed descriptor', f => editAuditPayload(f, a => { a.decision = 'FAIL'; a.blockerCount = 1; a.checks[0].result = 'FAIL'; })],
  ['non-independent audit payload despite rehashed descriptor', f => editAuditPayload(f, a => { a.inspectorContextMode = 'inherited_context'; })],
  ['wrong inspected asset despite rehashed descriptor', f => editAuditPayload(f, a => { a.assetId = 'another-product'; })],
  ['failed required check despite PASS label', f => editAuditPayload(f, a => { a.checks[0].result = 'FAIL'; })],
  ['declared PASS check list mismatch', f => editState(f, s => { s.artifacts.find(a => a.id === f.audit.id).checkIds = ['not-in-payload']; })],
  ['declared failed-check list mismatch', f => editState(f, s => { s.artifacts.find(a => a.id === f.audit.id).failedCheckIds = ['not-in-payload']; })],
  ['human visual exception', f => editState(f, s => { s.artifacts.find(a => a.id === f.asset.id).humanVisualExceptionId = 'exception-1'; })],
  ['planning no longer current and locked', async f => { await createStoryPlan(f.root, validPlan({ id: 'story-plan-v2' })); }]
];

for (const [name, corrupt] of corruptions) {
  test(`policy 3 producer rejects ${name} before publishing`, async t => {
    const f = await fixture(t);
    await corrupt(f);
    await assert.rejects(materialize(f));
    await assert.rejects(readFile(join(f.root, f.path)), { code: 'ENOENT' });
  });
  test(`policy 3 consumer rejects ${name} after publication`, async t => {
    const f = await fixture(t);
    const result = await materialize(f);
    await corrupt(f);
    await assert.rejects(verifyAssetManifestEvidence(f.root, await readJson(join(f.root, 'project-state.json')), result.manifest, f.path));
  });
}

test('policy 3 bridge refuses a manifest that names historical planning', async t => {
  const f = await fixture(t);
  f.manifest.sourceArtifactIds = { script: 'historical-story', shotlist: 'historical-story' };
  await assert.rejects(materialize(f));
});

test('policy 3 materializer revalidates an existing bridge before idempotent reuse', async t => {
  const f = await fixture(t);
  await materialize(f);
  await editReview(f, review => { review.machineEvidence.assetSha256 = '0'.repeat(64); });
  await assert.rejects(materialize(f));
});

test('policy 3 bridge requires the exact current human merged planning receipt', async t => {
  const f = await fixture(t);
  const state = await readJson(join(f.root, 'project-state.json'));
  const story = state.artifacts.find(a => a.id === f.story.id);
  const path = join(f.root, 'reviews', `${story.lockedByReviewId}.json`);
  const review = await readJson(path);
  delete review.planningBindings;
  await writeJsonAtomic(path, review);
  await assert.rejects(materialize(f));
});

test('legacy human-only input materialization remains supported without manufacturing policy 3 evidence', async t => {
  const f = await fixture(t);
  await editState(f, s => { s.reviewPolicyVersion = 2; });
  await editReview(f, r => { r.actor = 'human'; delete r.machineReviewed; delete r.reviewPolicyVersion; delete r.machineEvidence; });
  const result = await materialize(f);
  await verifyAssetManifestEvidence(f.root, await readJson(join(f.root, 'project-state.json')), result.manifest, f.path);
});

test('policy 3 bridge retains exact historical human inputs alongside newly machine-reviewed inputs', async t => {
  const f = await fixture(t);
  const humanAsset = { ...f.asset, id: 'adopted-product', path: 'assets/project/adopted-product.png', lockedByReviewId: 'human-adoption' };
  await writeFile(join(f.root, humanAsset.path), await readFile(join(f.root, f.asset.path)));
  await writeJsonAtomic(join(f.root, 'reviews/human-adoption.json'), {
    id: humanAsset.lockedByReviewId, artifactId: humanAsset.id, actor: 'human', decision: 'approved', artifactSha256: humanAsset.sha256
  });
  await editState(f, state => { state.artifacts.push(humanAsset); });
  f.manifest.items.push({ ...f.manifest.items[0], id: humanAsset.id, path: humanAsset.path, lockedByReviewId: humanAsset.lockedByReviewId });
  const result = await materialize(f);
  await verifyAssetManifestEvidence(f.root, await readJson(join(f.root, 'project-state.json')), result.manifest, f.path);
  assert.deepEqual(result.review.sourceAssetReviewIds, [humanAsset.lockedByReviewId, f.asset.lockedByReviewId].sort());
});

test('policy 3 bridge verifies a formally registered v1 audit without optional descriptor check lists', async t => {
  const f = await fixture(t, { manualAudit: true });
  assert.equal(f.audit.revision, 1);
  assert.equal(Object.hasOwn(f.audit, 'checkIds'), false);
  assert.equal(Object.hasOwn(f.audit, 'failedCheckIds'), false);
  const result = await materialize(f);
  await verifyAssetManifestEvidence(f.root, await readJson(join(f.root, 'project-state.json')), result.manifest, f.path);
});

test('automatic cast completion carries the matched audit into the real compiled and materialized manifest without changing the asset', async t => {
  const f = await fixture(t, { manualAudit: true, identity: true });
  assert.equal(f.asset.visualAuditId, undefined);
  const plan = await readJson(join(f.root, f.story.path));
  const unit = plan.videoSegments[0];
  const shot = plan.shotPlanning.shots[0];
  const segmentation = await persistSegmentation(f.root, {
    id: 'segmentation-v1', revision: 1, path: 'segments/segmentation-v1.json',
    storyPlanBinding: { storyPlanId: f.story.id, storyPlanSemanticSha256: storyPlanSegmentationFingerprint(plan) },
    segments: [{
      id: unit.segmentId, duration: 15, status: 'awaiting_review', narrativeTask: shot.purpose,
      startState: { sourceStartSec: 0, description: shot.startState }, endState: { sourceEndSec: 15, description: shot.endState },
      actionNodes: [{ order: 1, description: shot.subjectAction }], projectAssetIds: [],
      segmentAssetRequirements: ['character_identity_single_view'], continuityStrategy: 'canonical_open',
      previousSegmentId: null, nextSegmentId: null, timeRange: [0, 15]
    }]
  });
  await autoLockArtifact(f.root, segmentation.id, 'fixture reviewed story canonical segmentation');
  await routeLockedStoryPlan(f.root, f.story.id);
  const before = await readFile(join(f.root, 'project-state.json'), 'utf8');
  const compiled = await compileProjectAssetManifest(f.root, 'segment-001');
  const identity = compiled.items.find(item => item.id === 'girl-fullbody-v1');
  assert.equal(identity.visualContractVersion, 1);
  assert.equal(identity.visualAuditId, f.audit.id);
  const result = await materializeApprovedAssetManifest(f.root, 'segment-001');
  await verifyAssetManifestEvidence(f.root, await readJson(join(f.root, 'project-state.json')), result.manifest, f.path);
  assert.equal(await readFile(join(f.root, 'project-state.json'), 'utf8'), before);
});

test('historical revision verifies its original locked planning approvals while current validation stays strict', async t => {
  const f = await fixture(t);
  const first = await materialize(f);
  const original = await readJson(join(f.root, f.story.path));
  const replacement = await createStoryPlan(f.root, { ...original, id: 'story-newer-approved' });
  await submitForReview(f.root, replacement.id);
  await approveArtifact(f.root, replacement.id, 'fixture independently approved newer revision');
  const state = await readJson(join(f.root, 'project-state.json'));
  await assert.rejects(verifyAssetManifestEvidence(f.root, state, first.manifest, f.path), /current merged planning story/);
  const historical = { allowHistoricalPlanning: true };
  await verifyAssetManifestEvidence(f.root, state, first.manifest, f.path, historical);
  const reviewPath = join(f.root, 'reviews', `${state.artifacts.find(a => a.id === f.story.id).lockedByReviewId}.json`);
  const review = await readJson(reviewPath);
  await writeJsonAtomic(reviewPath, { ...review, artifactSha256: 'e'.repeat(64) });
  await assert.rejects(verifyAssetManifestEvidence(f.root, state, first.manifest, f.path, historical), /checksum binding|exact human approvals/);
  await writeJsonAtomic(reviewPath, review);
  const changed = structuredClone(state); changed.artifacts.find(a => a.id === f.story.id).sha256 = 'd'.repeat(64);
  await assert.rejects(verifyAssetManifestEvidence(f.root, changed, first.manifest, f.path, historical));
  await writeJsonAtomic(reviewPath, { ...review, planningBindings: [] });
  await assert.rejects(verifyAssetManifestEvidence(f.root, state, first.manifest, f.path, historical), /exact current merged planning approval/);
});
