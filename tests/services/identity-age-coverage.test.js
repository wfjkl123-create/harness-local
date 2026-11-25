import test from 'node:test';
import assert from 'node:assert/strict';
import { bindStoryIdentityAgeCoverage, assertLockedAssetInputs } from '../../src/services/asset-service.js';

function fixture() {
  const source = (id, assetType, sha256, extra = {}) => ({ id, type: 'project_asset', assetType,
    revision: 1, status: 'locked', mediaKind: 'image', characterId: 'woman-01', sha256, ...extra });
  const aged = source('old', 'character_front_face_closeup_v1', 'a'.repeat(64));
  const youngOriginal = source('young-original', 'character_front_face_closeup_v1', 'b'.repeat(64));
  const young = source('young', 'character_front_face_closeup_v1', youngOriginal.sha256, { revision: 2 });
  const opening = source('opening', 'first_frame_state', aged.sha256);
  const product = source('product', 'product_reference', 'c'.repeat(64), { characterId: undefined });
  const story = { id: 'story', revision: 3, sha256: 'd'.repeat(64), status: 'locked', type: 'story_plan' };
  const project = { artifacts: [aged, youngOriginal, young, opening, product],
    verifiedStoryPlanId: story.id, verifiedStoryPlanPayloadSha256: story.sha256, resolvedAssetSuccessorMap: { 'young-original': 'young' } };
  const payload = { id: story.id, assetPlan: [
    { assetType: 'character_front_face_closeup_v1', decision: 'required', artifactIds: ['old', 'young-original'] },
    { assetType: 'product_reference', decision: 'required', artifactIds: ['product'] },
    { assetType: 'first_frame_state', decision: 'required', artifactIds: ['opening'], reusedFromAssetId: 'old' }
  ], finalExecutionDecision: { inputStrategy: 'minimum_inputs_experimental',
    plannedImageInputArtifactIds: ['old', 'young-original', 'product'],
    firstFrameReuse: { artifactId: 'opening', reusedFromArtifactId: 'old', duplicateMediaUploadRequired: false } } };
  const manifest = { sourceArtifactIds: { script: 'story', shotlist: 'story' }, items: [product, aged, young, opening].map(a => ({
    id: a.id, revision: a.revision, type: a.assetType === 'character_front_face_closeup_v1' ? 'character_identity_single_view' : a.assetType,
    status: 'locked', mediaKind: 'image', characterId: a.characterId, sha256: a.sha256,
    responsibility: 'existing responsibility', mustNotControl: ['story action'], visualContractVersion: 1, visualAuditId: `audit-${a.id}`
  })) };
  return { project, story, payload, manifest };
}
const compile = f => bindStoryIdentityAgeCoverage(f.project, f.story, f.payload, f.manifest);

test('ordinary same-character independent identities remain rejected', () => {
  const f = fixture();
  f.manifest.items = f.manifest.items.filter(i => ['old', 'young'].includes(i.id));
  assert.throws(() => assertLockedAssetInputs(f.manifest), /exactly one independent/);
});

test('verified story pair resolves same-pixel canonical successor and opening is not uploaded twice', () => {
  const m = compile(fixture());
  assert.equal(assertLockedAssetInputs(m), true);
  assert.equal(m.items.find(i => i.id === 'opening').excludeFromGeneration, true);
  assert.deepEqual(m.items.filter(i => i.excludeFromGeneration !== true).map(i => i.id), ['product', 'old', 'young']);
  assert.equal(m.identityAgeCoverage.pair[1].sourceArtifactId, 'young-original');
  assert.equal(m.identityAgeCoverage.pair[1].id, 'young');
  assert.equal(m.items.find(i => i.id === 'young').sourceAssetType, 'character_front_face_closeup_v1');
  for (const id of ['old', 'young']) {
    const view = m.items.find(i => i.id === id);
    assert.ok(view.mustNotControl.includes('neckline'));
    assert.ok(view.mustNotControl.includes('wardrobe'));
    assert.ok(!view.responsibility.includes('neckline'));
  }
});

test('manifest pair SHA/profile/character and opening exclusion tampering are rejected', () => {
  for (const change of ['sha', 'profile', 'character', 'opening-sha', 'opening-upload', 'extra-identity', 'story-binding', 'strategy']) {
    const m = compile(fixture());
    const young = m.items.find(i => i.id === 'young');
    const opening = m.items.find(i => i.id === 'opening');
    if (change === 'sha') young.sha256 = 'e'.repeat(64);
    if (change === 'profile') young.sourceAssetType = 'character_board';
    if (change === 'character') young.characterId = 'another-woman';
    if (change === 'opening-sha') opening.sha256 = 'e'.repeat(64);
    if (change === 'opening-upload') opening.excludeFromGeneration = false;
    if (change === 'extra-identity') m.items.push({ ...young, id: 'third' });
    if (change === 'story-binding') m.storyPlanBinding.sha256 = 'e'.repeat(64);
    if (change === 'strategy') m.identityAgeCoverage.inputStrategy = 'ordinary';
    assert.throws(() => assertLockedAssetInputs(m), undefined, change);
  }
});

test('compiler rejects changed successor pixels, unapproved third image and broken opening reuse', () => {
  for (const change of ['successor-pixels', 'third-input', 'opening-pixels', 'opening-source', 'other-character', 'unlocked-source']) {
    const f = fixture();
    if (change === 'successor-pixels') f.project.artifacts.find(a => a.id === 'young').sha256 = 'e'.repeat(64);
    if (change === 'third-input') f.payload.finalExecutionDecision.plannedImageInputArtifactIds[2] = 'unapproved';
    if (change === 'opening-pixels') f.project.artifacts.find(a => a.id === 'opening').sha256 = 'e'.repeat(64);
    if (change === 'opening-source') f.payload.finalExecutionDecision.firstFrameReuse.reusedFromArtifactId = 'young-original';
    if (change === 'other-character') f.project.artifacts.find(a => a.id === 'young').characterId = 'other';
    if (change === 'unlocked-source') f.project.artifacts.find(a => a.id === 'young').status = 'draft';
    assert.throws(() => compile(f), undefined, change);
  }
});

test('unverified story payload cannot activate age-pair permission', () => {
  for (const change of ['sha', 'id', 'strategy']) {
    const f = fixture();
    if (change === 'sha') f.project.verifiedStoryPlanPayloadSha256 = 'e'.repeat(64);
    if (change === 'id') f.payload.id = 'another-story';
    if (change === 'strategy') f.payload.finalExecutionDecision.inputStrategy = 'ordinary';
    assert.throws(() => assertLockedAssetInputs(compile(f)), /exactly one independent/);
  }
});

function fourInputFixture() {
  const f = fixture();
  const prop = { id: 'triangle', type: 'project_asset', assetType: 'story_prop_v1', revision: 1,
    status: 'locked', mediaKind: 'image', sha256: 'f'.repeat(64), generationInputAllowed: true, lockedByReviewId: 'human-prop-review' };
  const audit = { id: 'audit-triangle', type: 'asset_visual_audit', status: 'locked', revision: 1,
    assetId: prop.id, assetType: prop.assetType, assetRevision: 1, assetSha256: prop.sha256,
    decision: 'PASS', inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context',
    inspectorTaskId: 'independent-prop-auditor', observedIdentityCount: 0, blockerCount: 0 };
  f.project.artifacts.push(prop, audit);
  f.payload.assetPlan.push({ assetType: 'story_prop', decision: 'required', artifactIds: [prop.id] });
  f.payload.finalExecutionDecision.inputStrategy = 'four_inputs_outer_triangle_control';
  f.payload.finalExecutionDecision.plannedImageInputArtifactIds.push(prop.id);
  f.manifest.items.push({ ...prop, type: 'story_prop', visualContractVersion: 1, visualAuditId: audit.id,
    responsibility: 'prop', mustNotControl: ['identity'] });
  return f;
}

test('four-image route binds exactly one independently audited locked triangle prop without expanding identity authority', () => {
  const m = compile(fourInputFixture());
  assert.equal(assertLockedAssetInputs(m), true);
  assert.equal(m.identityAgeCoverage.generationImageIds.length, 4);
  assert.equal(m.items.find(i => i.id === 'triangle').responsibility, 'old outer triangle briefs silhouette and grey-brown matte material only');
  assert.ok(m.items.find(i => i.id === 'triangle').mustNotControl.includes('inner product'));
});

test('four-image route rejects unreviewed, unaudited, person-shaped or extra inputs', () => {
  for (const mutation of ['draft', 'false', 'human-review-missing', 'audit-fail', 'audit-sha', 'audit-person', 'person', 'extra', 'sha']) {
    const f = fourInputFixture();
    const prop = f.project.artifacts.find(a => a.id === 'triangle');
    const audit = f.project.artifacts.find(a => a.id === 'audit-triangle');
    if (mutation === 'draft') prop.status = 'draft';
    if (mutation === 'false') prop.generationInputAllowed = false;
    if (mutation === 'human-review-missing') delete prop.lockedByReviewId;
    if (mutation === 'audit-fail') audit.decision = 'FAIL';
    if (mutation === 'audit-sha') audit.assetSha256 = 'e'.repeat(64);
    if (mutation === 'audit-person') audit.observedIdentityCount = 1;
    if (mutation === 'person') { prop.assetType = 'character_front_face_closeup_v1'; prop.characterId = 'person'; }
    if (mutation === 'extra') f.payload.finalExecutionDecision.plannedImageInputArtifactIds.push('extra-person');
    if (mutation === 'sha') f.manifest.items.find(i => i.id === 'triangle').sha256 = 'e'.repeat(64);
    assert.throws(() => compile(f), undefined, mutation);
  }
});

test('four-image runtime prop or authority tampering remains rejected', () => {
  for (const mutation of ['extra-person', 'sha', 'role', 'identity']) {
    const m = compile(fourInputFixture()); const prop = m.items.find(i => i.id === 'triangle');
    if (mutation === 'extra-person') m.items.push({ ...m.items.find(i => i.id === 'young'), id: 'extra-person' });
    if (mutation === 'sha') prop.sha256 = 'e'.repeat(64);
    if (mutation === 'role') prop.mustNotControl = [];
    if (mutation === 'identity') prop.characterId = 'woman-01';
    assert.throws(() => assertLockedAssetInputs(m), undefined, mutation);
  }
});
