import test from 'node:test';
import assert from 'node:assert/strict';
import { compileAssetManifest, assertLockedAssetInputs } from '../../src/services/asset-service.js';
import { declaredResponsibilities } from '../../src/services/seedance-package-service.js';

const locked = (id, type, extra = {}) => ({
  id,
  type,
  revision: 1,
  status: 'locked',
  path: `${type}/${id}.json`,
  lockedByReviewId: `review-${id}`,
  ...(['project_asset', 'segment_asset', 'video_segment'].includes(type) ? { sha256: 'a'.repeat(64) } : {}),
  ...extra
});

function project(overrides = {}) {
  const character = locked('character-001', 'project_asset', {
    assetType: 'character_board', characterId: 'character-a', visualContractVersion: 1,
    visualAuditId: 'visual-audit-character-001'
  });
  const visualAudit = locked('visual-audit-character-001', 'asset_visual_audit', {
    assetId: character.id, assetType: 'character_board', assetRevision: character.revision,
    assetSha256: character.sha256, decision: 'PASS', inspectionMode: 'multimodal_pixels',
    inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'fresh-agent-001',
    observedIdentityCount: 1, blockerCount: 0
  });
  return {
    artifacts: [
      locked('script-001', 'script'),
      locked('shotlist-001', 'shotlist'),
      character,
      visualAudit,
      locked('product-001', 'project_asset', { assetType: 'product_reference' })
    ],
    segments: [firstSegment],
    ...overrides
  };
}

const firstSegment = {
  id: 'segment-001',
  status: 'locked',
  lockedByReviewId: 'review-segment-001',
  previousSegmentId: null,
  nextSegmentId: null,
  projectAssetIds: ['character-001', 'product-001'],
  segmentAssetRequirements: ['initial_blocking', 'camera_blocking', 'storyboard']
};

const evidencedField = (value, basis = 'observed', timestamps = [7.25, 8.75, 9.75]) => ({ value, basis, timestamps });

test('exact locked product-only source modification honors skipped character board while other scopes remain fail-closed', () => {
  const segment = { ...firstSegment, projectAssetIds: ['product-001'], segmentAssetRequirements: ['character_board'] };
  const story = locked('product-only-story', 'story_plan', { sha256: 'b'.repeat(64) });
  const cap = locked('product-only-cap', 'capability_manifest', {
    routePrecision: 'explicit_v2', storyPlanSchemaVersion: 2, storyPlanId: story.id,
    storyPlanSha256: story.sha256, requiredAssetsBySegment: { [segment.id]: ['character_board', 'product_reference'] }
  });
  const payload = { id: story.id,
    creativeDecision: { referenceWorkflow: { referenceIntent: 'source_modification' },
      directorCreativeContract: { structureMode: 'local_edit' } },
    sourceFactContract: { dialoguePolicy: 'none', executionReplacementMap: [{
      executionAction: '只将本镜旧颜色旧商品换成用户米肤色款；保留身体轻摆、持牛仔裤动作、机位及原时钟'
    }] },
    assetPlan: [{ assetType: 'character_board', decision: 'skipped' },
      { assetType: 'product_reference', decision: 'required' },
      { assetType: 'depth_video_reference', decision: 'required' },
      { assetType: 'timing_audio_reference', decision: 'required' }],
    shotPlanning: { mode: 'shotlist', shots: [{ segmentId: segment.id, characterIds: ['source-model'] }] },
    characters: [{ characterId: 'source-model' }]
  };
  const state = project({ workflowVersion: 2, directorRoutingVersion: 1, segments: [segment], verifiedStoryPlanId: story.id,
    verifiedCapabilityManifestId: cap.id, verifiedStoryPlanPayload: payload,
    verifiedStoryPlanPayloadSha256: story.sha256,
    artifacts: [story, cap, ...project().artifacts.filter(a => a.assetType === 'product_reference')] });
  state.artifacts.push(locked('product-audit', 'asset_visual_audit', {
    assetId: 'product-001', assetType: 'product_reference', assetRevision: 1,
    assetSha256: 'a'.repeat(64), decision: 'PASS', inspectionMode: 'multimodal_pixels',
    inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'product-review', blockerCount: 0
  }));
  const manifest = compileAssetManifest(state, segment);
  assert.deepEqual(manifest.items.map(item => item.id), ['product-001']);
  for (const change of ['unverified SHA', 'other story', 'inspiration', 'full remake', 'dialogue',
    'required board', 'additional asset', 'identity edit', 'missing replacement map']) {
    const altered = structuredClone(state);
    const p = altered.verifiedStoryPlanPayload;
    if (change === 'unverified SHA') altered.verifiedStoryPlanPayloadSha256 = 'c'.repeat(64);
    if (change === 'other story') p.id = 'another-story';
    if (change === 'inspiration') p.creativeDecision.referenceWorkflow.referenceIntent = 'inspiration_only';
    if (change === 'full remake') p.creativeDecision.directorCreativeContract.structureMode = 'new_story';
    if (change === 'dialogue') p.sourceFactContract.dialoguePolicy = 'preserve';
    if (change === 'required board') p.assetPlan[0].decision = 'required';
    if (change === 'additional asset') p.assetPlan.push({ assetType: 'scene_multiview', decision: 'required' });
    if (change === 'identity edit') p.sourceFactContract.executionReplacementMap[0].executionAction = '只将商品替换，同时替换人物';
    if (change === 'missing replacement map') delete p.sourceFactContract.executionReplacementMap;
    assert.throws(() => compileAssetManifest(altered, segment), /character_board/, change);
  }
});

test('capability-routed segment timing uses one current source window and never promotes analysis audio to upload', () => {
  const segment = { ...firstSegment, projectAssetIds: [], segmentAssetRequirements: ['timing_audio_reference'] };
  const story = locked('timing-story', 'story_plan', { sha256: 'b'.repeat(64) });
  const cap = locked('timing-capability', 'capability_manifest', {
    routePrecision: 'explicit_v2', storyPlanSchemaVersion: 2, storyPlanId: story.id,
    storyPlanSha256: story.sha256, projectRequiredAssets: [],
    requiredAssetsBySegment: { [segment.id]: ['timing_audio_reference'] }
  });
  const timing = locked('source-window-timing', 'segment_asset', {
    assetType: 'timing_audio_reference', segmentId: segment.id, mediaKind: 'audio',
    segmentationId: 'timing-segmentation', segmentationSha256: 'c'.repeat(64),
    generationInputAllowed: false, excludeFromGeneration: true, videoBindingAllowed: false
  });
  const state = project({ workflowVersion: 2, directorRoutingVersion: 1, segments: [segment],
    verifiedStoryPlanId: story.id, verifiedCapabilityManifestId: cap.id,
    verifiedSegmentationId: timing.segmentationId, verifiedSegmentationSha256: timing.segmentationSha256,
    artifacts: [story, cap, timing] });
  const item = compileAssetManifest(state, segment).items[0];
  assert.equal(item.id, timing.id);
  assert.equal(item.scope, 'segment');
  assert.equal(item.excludeFromGeneration, true);
  assert.equal(item.generationInputAllowed, false);
  assert.equal(item.required, false);
  for (const change of ['missing', 'wrong segment', 'stale segmentation', 'duplicate', 'unlocked', 'unbound']) {
    const altered = structuredClone(state);
    const audio = altered.artifacts.find(a => a.id === timing.id);
    if (change === 'missing') altered.artifacts = altered.artifacts.filter(a => a.id !== timing.id);
    if (change === 'wrong segment') audio.segmentId = 'segment-002';
    if (change === 'stale segmentation') audio.segmentationSha256 = 'd'.repeat(64);
    if (change === 'duplicate') altered.artifacts.push({ ...audio, id: 'unrelated-timing', revision: 2 });
    if (change === 'unlocked') audio.status = 'draft';
    if (change === 'unbound') delete altered.verifiedSegmentationSha256;
    assert.throws(() => compileAssetManifest(altered, segment), /segment timing_audio_reference|current segmentation SHA/, change);
  }
  const successor = { ...timing, id: 'source-window-timing-v2', revision: 2, supersedesArtifactId: timing.id };
  assert.equal(compileAssetManifest({ ...state, artifacts: [...state.artifacts, successor] }, segment).items[0].id, successor.id);
  successor.segmentationSha256 = 'd'.repeat(64);
  assert.throws(() => compileAssetManifest({ ...state, artifacts: [...state.artifacts, successor] }, segment), /found 0/);
  const global = locked('legacy-global-timing', 'project_asset', { assetType: 'timing_audio_reference', mediaKind: 'audio' });
  const explicit = { ...segment, projectAssetIds: [global.id] };
  const globalState = { ...state, segments: [explicit], artifacts: [...state.artifacts, global] };
  assert.equal(compileAssetManifest(globalState, explicit).items[0].id, global.id);
  const globalCap = structuredClone(cap); globalCap.projectRequiredAssets = ['timing_audio_reference'];
  assert.equal(compileAssetManifest({ ...state, artifacts: [story, globalCap, global] }, segment).items[0].id, global.id);
});

test('native postproduction text fulfils prop coverage but is always excluded from model media', () => {
  const p = { kind: 'editable_static_svg_text_v1', exactCopy: '不要再穿内裤了，太落后了', readingOrder: [0],
    storyPlanId: 'text-story', storyPlanSha256: 'b'.repeat(64), segmentId: 'segment-001',
    geometry: { viewBox: [0, 0, 900, 300], textNodes: [{ x: 450, y: 150, fontSize: 72 }] } };
  const text = locked('native-banner-text', 'project_asset', { assetType: 'postproduction_text_layer_v1', mediaKind: 'svg',
    postproductionText: p, visualAuditId: 'native-text-audit', generationInputAllowed: false });
  const audit = locked('native-text-audit', 'asset_visual_audit', { assetId: text.id, assetType: text.assetType,
    assetRevision: text.revision, assetSha256: text.sha256, decision: 'PASS', inspectionMode: 'multimodal_pixels',
    inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'static-text-review', observedIdentityCount: 0, blockerCount: 0,
    postproductionTextVerified: true, postproductionText: structuredClone(p) });
  const segment = { ...firstSegment, projectAssetIds: [text.id], segmentAssetRequirements: [] };
  const state = project({ segments: [segment] }); state.artifacts.push(text, audit, locked('text-story', 'story_plan', { sha256: p.storyPlanSha256 }));
  const manifest = compileAssetManifest(state, segment);
  assert.equal(manifest.items[0].type, 'story_prop');
  assert.equal(manifest.items[0].sourceAssetType, 'postproduction_text_layer_v1');
  assert.equal(manifest.items[0].generationInputAllowed, false);
  assert.equal(manifest.items[0].excludeFromGeneration, true);
  assert.ok(manifest.items[0].mustNotControl.includes('cloth geometry'));
  assert.ok(manifest.items[0].mustNotControl.includes('motion'));
  const unsafe = structuredClone(state); unsafe.artifacts.find(a => a.id === text.id).generationInputAllowed = true;
  assert.throws(() => compileAssetManifest(unsafe, segment), /excluded from model media/);
  const changed = structuredClone(state); changed.artifacts.find(a => a.id === audit.id).postproductionText.exactCopy = '错文案';
  assert.throws(() => compileAssetManifest(changed, segment), /binding is stale/);
  const wrongSegment = structuredClone(state);
  wrongSegment.artifacts.find(a => a.id === text.id).postproductionText.segmentId = 'segment-002';
  wrongSegment.artifacts.find(a => a.id === audit.id).postproductionText.segmentId = 'segment-002';
  assert.throws(() => compileAssetManifest(wrongSegment, segment), /exact segment/);
  const method = locked('cloth-method', 'project_asset', { assetType: 'story_prop_v1', videoBindingAllowed: false,
    authority: 'intra-asset blank cloth method demonstration only' });
  const other = structuredClone(text); other.id = 'other-segment-layer'; other.postproductionText.segmentId = 'segment-002';
  const implicit = { ...segment, projectAssetIds: [], segmentAssetRequirements: ['story_prop'] };
  const implicitState = { ...state, segments: [implicit], artifacts: [...state.artifacts, method, other] };
  assert.deepEqual(compileAssetManifest(implicitState, implicit).items.map(i => i.id), [text.id]);
  const duplicate = structuredClone(text); duplicate.id = 'same-segment-duplicate';
  assert.throws(() => compileAssetManifest({ ...implicitState, artifacts: [...implicitState.artifacts, duplicate] }, implicit), /exactly one locked project/);
});

test('exact source face profile satisfies one identity role without granting scene, wardrobe or unresolved detail authority', () => {
  const provenance = { kind: 'exact_source_face_crop_v1', referenceVideoId: 'source-face-video', referenceVideoSha256: 'b'.repeat(64),
    storyPlanId: 'source-face-story', storyPlanSha256: 'c'.repeat(64), segmentId: 'segment-001', characterId: 'source-person',
    sourceFrameIndex: 5, cropBounds: { x: 10, y: 12, width: 48, height: 60 }, decodedRgbSha256: 'd'.repeat(64) };
  const face = locked('exact-source-face', 'project_asset', { assetType: 'character_identity_source_face_crop_v1', characterId: 'source-person',
    mediaKind: 'image', visualContractVersion: 1, sourceFaceCrop: provenance, visualAuditId: 'exact-source-face-audit' });
  const audit = locked('exact-source-face-audit', 'asset_visual_audit', { assetId: face.id, assetType: face.assetType,
    assetRevision: face.revision, assetSha256: face.sha256, decision: 'PASS', inspectionMode: 'multimodal_pixels',
    inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'source-face-pixel-inspector', observedIdentityCount: 1, blockerCount: 0,
    sourceFaceCropVerified: true, sourceFaceCrop: structuredClone(provenance) });
  const segment = { ...firstSegment, projectAssetIds: [face.id], segmentAssetRequirements: [] };
  const state = project({ segments: [segment] });
  state.artifacts.push(face, audit,
    locked('source-face-video', 'reference_video', { sha256: provenance.referenceVideoSha256 }),
    locked('source-face-story', 'story_plan', { sha256: provenance.storyPlanSha256 }));
  const manifest = compileAssetManifest(state, segment);
  assert.equal(manifest.items.length, 1);
  assert.equal(manifest.items[0].type, 'character_identity_single_view');
  assert.equal(manifest.items[0].characterId, 'source-person');
  assert.deepEqual(manifest.items[0].sourceFaceCrop, provenance);
  assert.match(manifest.items[0].responsibility, /source-visible low-resolution face and hair identity only/);
  assert.equal(manifest.items[0].mustNotControl.includes('hair styling'), false);
  assert.ok(manifest.items[0].mustNotControl.includes('unseen hair styling or hair detail'));
  for (const exclusion of ['wardrobe', 'scene', 'camera', 'first frame', 'unresolved eye direction', 'unresolved skin texture']) {
    assert.ok(manifest.items[0].mustNotControl.includes(exclusion));
  }
  assert.doesNotThrow(() => assertLockedAssetInputs(manifest));
  const altered = structuredClone(state); altered.artifacts.find(a => a.id === audit.id).sourceFaceCrop.cropBounds.x += 2;
  assert.throws(() => compileAssetManifest(altered, segment), /provenance binding is stale/);
});

function observedHandoff(overrides = {}) {
  return locked('handoff-001', 'handoff', {
    segmentId: 'segment-001',
    observed: true,
    preparedHandoffId: 'handoff-prepared-segment-001',
    preparedHandoffSha256: 'b'.repeat(64),
    sourceVideoId: 'video-segment-001',
    sourceVideoSha256: 'c'.repeat(64),
    evidenceTimestamps: [7.25, 8.75, 9.75],
    people: evidencedField([{ personId: 'person-1', leftRight: 'left', depth: 'foreground', bodyDirection: 'camera-right', faceDirection: 'toward-person-2', gaze: 'person-2' }]),
    distances: evidencedField([{ from: 'person-1', to: 'person-2', distance: 'one arm length' }]),
    productState: evidencedField({ description: 'worn and waistband flat' }),
    props: evidencedField([{ propId: 'phone', state: 'held upright', holder: 'person-2' }]),
    camera: evidencedField({ position: 'front-left medium distance', direction: 'toward room center', shotSize: 'medium' }),
    openMotion: evidencedField(['person-1 continues turning right'], 'multi_frame_inference'),
    unknowns: evidencedField(['exact lens focal length']),
    sha256: 'd'.repeat(64),
    ...overrides
  });
}

function canonicalHdRestorationHandoff(source, overrides = {}) {
  return locked('handoff-restoration-001', 'handoff', {
    segmentId: 'segment-001',
    observed: false,
    handoffKind: 'canonical_hd_restoration',
    derivation: 'canonical_hd_reconstruction',
    sourceArtifactId: source.id,
    sourceArtifactSha256: source.sha256,
    sha256: 'e'.repeat(64),
    ...overrides
  });
}

function handoffReconciliation(source, overrides = {}) {
  return locked('handoff-reconciliation-001-002', 'handoff_reconciliation', {
    segmentId: 'segment-002', previousSegmentId: 'segment-001', nextSegmentId: 'segment-002',
    decision: 'PASS', observedHandoffId: source.id, observedHandoffSha256: source.sha256,
    sourceSegmentationId: 'segmentation-v2', sourceSegmentationSha256: 'f'.repeat(64),
    canonicalAuthorityArtifactIds: ['character-001'], sha256: '1'.repeat(64),
    ...overrides
  });
}

test('compiles recognized project and conditional segment assets with bounded responsibilities', () => {
  const manifest = compileAssetManifest(project(), firstSegment);
  assert.deepEqual(manifest.sourceArtifactIds, { script: 'script-001', shotlist: 'shotlist-001' });
  assert.deepEqual(manifest.items.map(({ type }) => type), [
    'character_board', 'product_reference', 'initial_blocking', 'camera_blocking', 'storyboard'
  ]);
  for (const item of manifest.items) {
    assert.equal(typeof item.responsibility, 'string');
    assert.ok(item.responsibility.length > 0);
    assert.ok(Array.isArray(item.mustNotControl) && item.mustNotControl.length > 0);
  }
  const camera = manifest.items.find(({ type }) => type === 'camera_blocking');
  assert.deepEqual(camera.mustNotControl, ['identity', 'wardrobe', 'product appearance', 'color grade', 'final texture']);
  assert.deepEqual(manifest.items[0], {
    ...manifest.items[0],
    revision: 1,
    path: 'project_asset/character-001.json',
    lockedByReviewId: 'review-character-001',
    sha256: 'a'.repeat(64)
  });
});

test('rejects unknown asset types', () => {
  const segment = { ...firstSegment, segmentAssetRequirements: ['mystery_board'] };
  assert.throws(() => compileAssetManifest(project({ segments: [segment] }), segment), /unknown segment asset type/);
});

test('an atomic expression profile keeps its exact pixel audit and only expression responsibility', () => {
  const expression = locked('expression-single', 'project_asset', { assetType: 'character_expression_single_view', mediaKind: 'image' });
  const audit = locked('audit-expression-single', 'asset_visual_audit', { assetId: expression.id, assetType: expression.assetType, assetRevision: 1, assetSha256: expression.sha256, decision: 'PASS', inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'fresh-expression-auditor', observedIdentityCount: 1, blockerCount: 0 });
  const segment = { ...firstSegment, projectAssetIds: [expression.id], segmentAssetRequirements: [] };
  const state = project({ segments: [segment], artifacts: [...project().artifacts, expression, audit] });
  const item = compileAssetManifest(state, segment).items[0];
  assert.equal(item.id, expression.id);
  assert.equal(item.type, 'expression_board');
  assert.equal(item.visualAuditId, audit.id);
  assert.ok(item.mustNotControl.includes('identity'));
  assert.ok(item.mustNotControl.includes('product appearance'));
  assert.throws(() => compileAssetManifest({ ...state, artifacts: state.artifacts.map(a => a.id === audit.id ? { ...a, assetSha256: 'b'.repeat(64) } : a) }, segment), /stale or does not match|requires a locked asset_visual_audit/);
  assert.throws(() => compileAssetManifest({ ...state, artifacts: state.artifacts.filter(a => a.id !== audit.id) }, segment), /requires a locked asset_visual_audit/);
});

test('explicit source video and rhythm audio retain narrow project reference roles', () => {
  const video = locked('host-source', 'project_asset', { assetType: 'source_video_reference', mediaKind: 'video' });
  const audio = locked('host-rhythm', 'project_asset', { assetType: 'timing_audio_reference', mediaKind: 'audio' });
  const segment = { ...firstSegment, projectAssetIds: [...firstSegment.projectAssetIds, video.id, audio.id], segmentAssetRequirements: [] };
  const state = project({ segments: [segment], artifacts: [...project().artifacts, video, audio] });
  const manifest = compileAssetManifest(state, segment);
  assert.equal(manifest.items.find(item => item.id === video.id).mediaKind, 'video');
  assert.ok(manifest.items.find(item => item.id === video.id).mustNotControl.includes('identity'));
  assert.ok(manifest.items.find(item => item.id === video.id).mustNotControl.includes('watermarks'));
  assert.ok(manifest.items.find(item => item.id === audio.id).mustNotControl.includes('dialogue wording'));
  assert.throws(() => compileAssetManifest({ ...state, artifacts: state.artifacts.map(item => item.id === video.id ? { ...item, mediaKind: 'image' } : item) }, segment), /mediaKind video/);
});

test('a precise human full-body exception narrows identity authority and cannot accept a stale SHA', () => {
  const portrait = locked('portrait', 'project_asset', { assetType: 'character_identity_single_view', mediaKind: 'image', characterId: 'character-a', visualContractVersion: 1, visualAuditId: 'audit-portrait', humanVisualExceptionId: 'exception-portrait' });
  const audit = locked('audit-portrait', 'asset_visual_audit', { assetId: portrait.id, assetType: portrait.assetType, assetRevision: 1, assetSha256: portrait.sha256, decision: 'FAIL', inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'independent-auditor', observedIdentityCount: 1, blockerCount: 2, failedCheckIds: ['front_full_body', 'no_product_scene_text_watermark_ui'] });
  const exception = locked('exception-portrait', 'human_visual_exception', { assetId: portrait.id, assetRevision: 1, assetSha256: portrait.sha256, visualAuditId: audit.id, acceptedFailedCheckIds: audit.failedCheckIds, sha256: 'b'.repeat(64) });
  const segment = { ...firstSegment, projectAssetIds: [portrait.id], segmentAssetRequirements: [] };
  const state = project({ segments: [segment], artifacts: [...project().artifacts, portrait, audit, exception] });
  const item = compileAssetManifest(state, segment).items[0];
  assert.equal(item.identityScope, 'source_visible_only');
  assert.equal(item.humanVisualExceptionBinding.sha256, exception.sha256);
  assert.ok(item.mustNotControl.includes('unseen body proportions'));
  assert.equal(audit.decision, 'FAIL');
  assert.throws(() => compileAssetManifest({ ...state, artifacts: state.artifacts.map(item => item.id === exception.id ? { ...item, assetSha256: 'c'.repeat(64) } : item) }, segment), /stale or does not match/);
});

test('exact wardrobe/hair exceptions do not compete with the sole facial identity', () => {
  const main = locked('main-identity', 'project_asset', { assetType: 'character_identity_single_view', mediaKind: 'image', characterId: 'character-a', visualContractVersion: 1, visualAuditId: 'audit-main' });
  const mainAudit = locked('audit-main', 'asset_visual_audit', { assetId: main.id, assetType: main.assetType, assetRevision: 1, assetSha256: main.sha256, decision: 'PASS', inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'main-reviewer', observedIdentityCount: 1, blockerCount: 0 });
  const side = locked('side-wardrobe', 'project_asset', { ...main, id: 'side-wardrobe', visualAuditId: 'audit-side', humanVisualExceptionId: 'exception-side' });
  const sideAudit = locked('audit-side', 'asset_visual_audit', { ...mainAudit, id: 'audit-side', assetId: side.id, decision: 'FAIL', blockerCount: 1, failedCheckIds: ['front_full_body'] });
  const exception = locked('exception-side', 'human_visual_exception', { assetId: side.id, assetRevision: 1, assetSha256: side.sha256, visualAuditId: sideAudit.id, acceptedFailedCheckIds: ['front_full_body'], authorityScope: 'wardrobe_hair_only', sha256: 'b'.repeat(64) });
  const segment = { ...firstSegment, projectAssetIds: [main.id, side.id], segmentAssetRequirements: [] };
  const story = locked('wardrobe-story', 'story_plan', { sha256: 'c'.repeat(64) });
  const cap = locked('wardrobe-cap', 'capability_manifest', { routePrecision: 'explicit_v2', storyPlanSchemaVersion: 2, storyPlanId: story.id, storyPlanSha256: story.sha256, requiredAssetsBySegment: { [segment.id]: ['character_identity_single_view'] } });
  const payload = { id: story.id, characters: [{ characterId: 'character-a' }], shotPlanning: { mode: 'shotlist', shots: [{ segmentId: segment.id, characterIds: ['character-a'] }] } };
  const state = project({ workflowVersion: 2, directorRoutingVersion: 1, segments: [segment], verifiedStoryPlanId: story.id, verifiedStoryPlanPayload: payload, verifiedStoryPlanPayloadSha256: story.sha256, verifiedCapabilityManifestId: cap.id, artifacts: [story, cap, main, mainAudit, side, sideAudit, exception] });
  const manifest = compileAssetManifest(state, segment);
  const item = manifest.items.find(i => i.id === side.id);
  assert.equal(item.type, 'wardrobe_board');
  assert.equal(item.sourceAssetType, 'character_identity_single_view');
  assert.equal(item.authorityScope, 'wardrobe_hair_only');
  assert.equal(item.visualAuditId, sideAudit.id);
  assert.equal(item.humanVisualExceptionBinding.id, exception.id);
  for (const role of ['identity', 'face', 'body shape', 'body proportions', 'product appearance']) assert.ok(item.mustNotControl.includes(role));
  assert.deepEqual(manifest.items.filter(i => i.type === 'character_identity_single_view').map(i => i.id), [main.id]);
  assertLockedAssetInputs(manifest);
  assert.equal(side.assetType, 'character_identity_single_view');
  assert.equal(sideAudit.decision, 'FAIL');
  for (const change of ['missing exception', 'stale exception', 'unlocked exception', 'scope only on asset', 'unapproved scope', 'extra accepted check', 'additional failed check', 'unaccepted additional failure', 'blocker count mismatch', 'missing failure ledger', 'passing audit without matched exception', 'missing audit', 'stale audit']) {
    const altered = structuredClone(state);
    const ex = altered.artifacts.find(a => a.id === exception.id);
    if (change === 'missing exception') altered.artifacts = altered.artifacts.filter(a => a.id !== exception.id);
    if (change === 'stale exception') ex.assetSha256 = 'd'.repeat(64);
    if (change === 'unlocked exception') ex.status = 'draft';
    if (change === 'scope only on asset') { delete ex.authorityScope; altered.artifacts.find(a => a.id === side.id).authorityScope = 'wardrobe_hair_only'; }
    if (change === 'unapproved scope') ex.authorityScope = 'identity';
    if (change === 'extra accepted check') ex.acceptedFailedCheckIds.push('no_product_scene_text_watermark_ui');
    if (change === 'additional failed check') {
      ex.acceptedFailedCheckIds.push('no_product_scene_text_watermark_ui');
      altered.artifacts.find(a => a.id === sideAudit.id).failedCheckIds.push('no_product_scene_text_watermark_ui');
    }
    if (change === 'unaccepted additional failure') {
      const a = altered.artifacts.find(a => a.id === sideAudit.id);
      a.failedCheckIds.push('no_product_scene_text_watermark_ui'); a.blockerCount = 2;
    }
    if (change === 'blocker count mismatch') altered.artifacts.find(a => a.id === sideAudit.id).blockerCount = 2;
    if (change === 'missing failure ledger') delete altered.artifacts.find(a => a.id === sideAudit.id).failedCheckIds;
    if (change === 'passing audit without matched exception') {
      const a = altered.artifacts.find(a => a.id === sideAudit.id);
      a.decision = 'PASS'; a.blockerCount = 0; a.failedCheckIds = [];
    }
    if (change === 'missing audit') altered.artifacts = altered.artifacts.filter(a => a.id !== sideAudit.id);
    if (change === 'stale audit') altered.artifacts.find(a => a.id === sideAudit.id).assetSha256 = 'd'.repeat(64);
    assert.throws(() => compileAssetManifest(altered, segment), /stale or does not match|requires a locked asset_visual_audit|exactly one|accepts a check not failed|exact front_full_body/, change);
  }
});

test('selected identity story-state image keeps its real registration and bounded role', () => {
  const asset = locked('selected-identity', 'character_story_state', {
    path: 'assets/selected.png', mediaKind: 'image', characterId: 'lead', sha256: 'c'.repeat(64),
    purpose: 'identity whiteT stripedbag photographicstyle only; exclude background pose framing pantcolor'
  });
  const segment = { ...firstSegment, projectAssetIds: [asset.id], segmentAssetRequirements: [] };
  const state = project({ segments: [segment], artifacts: [...project().artifacts, asset] });
  const manifest = compileAssetManifest(state, segment);
  const item = manifest.items[0];
  assert.equal(item.type, 'character_identity_single_view');
  assert.equal(item.sourceArtifactType, 'character_story_state');
  assert.equal(item.path, asset.path);
  assert.equal(item.sha256, asset.sha256);
  assert.match(item.responsibility, /identity whiteT stripedbag photographicstyle only/);
  for (const role of ['background', 'pose', 'framing', 'pants color', 'bag shoulder side', 'body proportions']) {
    assert.ok(item.mustNotControl.includes(role));
  }
  assert.equal(assertLockedAssetInputs(manifest), true);
  assert.equal(asset.type, 'character_story_state');
  for (const bad of [{ path: 'brief/state.json' }, { mediaKind: 'video' }, { mediaKind: undefined },
    { purpose: 'pose timing only' }, { sha256: undefined }, { characterId: undefined }, { assetType: 'scene_multiview' }]) {
    const invalid = { ...asset, ...bad };
    assert.throws(() => compileAssetManifest({ ...state, artifacts: [...project().artifacts, invalid] }, segment), /unsupported type/);
  }
});

test('compiles an anonymous B-roll controller as non-pixel, no-text generation guidance', () => {
  const segment = {
    ...firstSegment,
    projectAssetIds: [],
    segmentAssetRequirements: ['anonymous-broll-control-br001', 'source-timed-graphic-overlay-map']
  };
  const controller = locked('anonymous-broll-control-br001-r1', 'segment_asset', {
    assetType: 'director_view_proxy',
    segmentId: segment.id,
    mediaKind: 'video',
    authorityScope: 'anonymous B-roll controller only: source-relative composition, camera scale, pacing, action, non-head blocking, and trim boundary; never final visual pixels, old identity or head, readable text, logo, claim, body/wardrobe/product identity, or source audio authority.',
    sourceTimedGraphicOverlayMap: {
      id: 'source-timed-graphic-overlay-map-v1',
      path: 'planning/source-timed-graphic-overlay-map-v1.json',
      sha256: 'b'.repeat(64),
      entrySegmentId: segment.id
    }
  });
  const state = project({ segments: [segment], artifacts: [...project().artifacts, controller] });
  const manifest = compileAssetManifest(state, segment);
  const item = manifest.items.find(candidate => candidate.id === controller.id);
  assert.equal(item.type, 'director_view_proxy');
  assert.match(item.responsibility, /source-relative composition/);
  for (const prohibited of ['final visual pixels', 'gray face masks', 'readable text', 'marketing claims', 'source audio', 'final audio']) {
    assert.ok(item.mustNotControl.includes(prohibited), prohibited);
  }
  assert.deepEqual(item.sourceTimedGraphicOverlayMap, controller.sourceTimedGraphicOverlayMap);
});

test('never resolves a scope-invalidated asset as a current explicit input', () => {
  const state = project();
  const character = state.artifacts.find(artifact => artifact.id === 'character-001');
  character.invalidatedByScopeRevisionId = 'direction-revision-2';
  character.invalidationReason = 'execution direction changed';
  assert.throws(() => compileAssetManifest(state, firstSegment), /referenced project asset character-001 is not locked/);
});

test('routes project asset types declared in the segment input contract to the project lane', () => {
  const segment = {
    ...firstSegment,
    projectAssetIds: [],
    segmentAssetRequirements: ['initial_blocking', 'product_reference']
  };
  const manifest = compileAssetManifest(project({ segments: [segment] }), segment);
  assert.deepEqual(manifest.items.map(({ type }) => type).sort(), ['initial_blocking', 'product_reference']);
  assert.equal(manifest.items.find(({ type }) => type === 'product_reference').scope, 'project');
});

test('a verified scene opening may be a project asset only with exact segment binding and visual audit', () => {
  const story = locked('reviewed-two-scene-story', 'story_plan', { sha256: 'c'.repeat(64) });
  const frame = locked('scene-01-first-frame-v1', 'project_asset', {
    assetType: 'initial_blocking', visualAuditId: 'audit-scene-01', visualContractVersion: 1
  });
  const audit = locked('audit-scene-01', 'asset_visual_audit', {
    assetId: frame.id, assetType: frame.assetType, assetRevision: frame.revision,
    assetSha256: frame.sha256, decision: 'PASS', inspectionMode: 'multimodal_pixels',
    inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'independent-review',
    observedIdentityCount: 1, blockerCount: 0
  });
  const payload = {
    id: story.id, schemaVersion: 2,
    assetPlan: [
      { assetType: 'initial_blocking', decision: 'required', reason: 'Two scene first frames own adviser identity' },
      { assetType: 'product_reference', decision: 'required', reason: 'Product appearance' }
    ],
    finalExecutionDecision: { assetScopeBasis: 'Only two first frames and existing product image are essential' },
    firstFrameContracts: ['scene-01', 'scene-02'].map(sceneId => ({
      id: `${sceneId}-first-frame`, sceneId, aspectRatio: '9:16', acceptance: ['Identity', 'Wardrobe', 'Opening']
    })),
    videoSegments: [
      { segmentId: 'segment-001', sceneIds: ['scene-01'], continuityStrategy: 'canonical_open' },
      { segmentId: 'segment-002', sceneIds: ['scene-02'], continuityStrategy: 'editorial_cut' }
    ],
    shotPlanning: { mode: 'shotlist', shots: [
      { segmentId: 'segment-001', sceneId: 'scene-01', characterIds: ['adviser'], shotContract: 'locked eye-level medium', directorIntent: { signals: {} } },
      { segmentId: 'segment-002', sceneId: 'scene-02', characterIds: ['adviser', 'customer'], shotContract: 'locked eye-level medium; screen right entrance', blocking: 'Customer enters screen right; adviser stays center', directorIntent: { signals: {} } }
    ] }
  };
  const first = { ...firstSegment, nextSegmentId: 'segment-002', sceneIds: ['scene-01'],
    projectAssetIds: [frame.id, 'product-001'], segmentAssetRequirements: ['initial_blocking', 'product_reference'] };
  const second = { ...first, id: 'segment-002', previousSegmentId: 'segment-001', nextSegmentId: null,
    sceneIds: ['scene-02'], projectAssetIds: ['scene-02-first-frame-v1', 'product-001'] };
  const state = project({ workflowVersion: 2, verifiedStoryPlanId: story.id,
    verifiedStoryPlanPayload: payload, verifiedStoryPlanPayloadSha256: story.sha256,
    verifiedSegmentationId: 'segmentation-v2', verifiedSegmentationSha256: 'd'.repeat(64),
    segments: [first, second], artifacts: [...project().artifacts, story, frame, audit] });
  const manifest = compileAssetManifest(state, first);
  const item = manifest.items.find(candidate => candidate.id === frame.id);
  assert.equal(item.scope, 'project');
  assert.match(item.responsibility, /adviser face, hair, wardrobe/);
  assert.ok(!item.mustNotControl.includes('identity'));
  assert.ok(item.mustNotControl.includes('product structure or color'));
  assert.throws(() => compileAssetManifest({ ...state, segments: [{ ...first, projectAssetIds: ['wrong-scene-first-frame-v1', 'product-001'] }, second] },
    { ...first, projectAssetIds: ['wrong-scene-first-frame-v1', 'product-001'] }), /one explicit current-scene project asset/);
  assert.throws(() => compileAssetManifest({ ...state, artifacts: state.artifacts.filter(item => item.id !== audit.id) }, first), /asset_visual_audit PASS/);
});

test('canonicalizes a reviewed source-observed prop set to the story_prop manifest role', () => {
  const propSet = locked('negative-prop-set-v1', 'project_asset', { assetType: 'story_prop_set_v1' });
  const segment = {
    ...firstSegment,
    projectAssetIds: [propSet.id],
    segmentAssetRequirements: []
  };
  const state = project({ segments: [segment] });
  state.artifacts.push(propSet);
  const manifest = compileAssetManifest(state, segment);
  assert.deepEqual(manifest.items.map(({ id, type, scope }) => ({ id, type, scope })), [
    { id: propSet.id, type: 'story_prop', scope: 'project' }
  ]);
});

test('resolves a hands-only local board to the canonical character role with bounded authority', () => {
  const character = locked('hands-local-board-v2', 'project_asset', {
    assetType: 'character_hands_local_board_v1',
    characterId: 'hands-only-presenter',
    visualContractVersion: 1,
    visualAuditId: 'visual-audit-hands-local-board-v2'
  });
  const visualAudit = locked('visual-audit-hands-local-board-v2', 'asset_visual_audit', {
    assetId: character.id,
    assetType: character.assetType,
    assetRevision: character.revision,
    assetSha256: character.sha256,
    decision: 'PASS',
    inspectionMode: 'multimodal_pixels',
    inspectorContextMode: 'clean_zero_context',
    inspectorTaskId: 'fresh-hands-local-auditor',
    observedIdentityCount: 1,
    blockerCount: 0
  });
  const segment = { ...firstSegment, projectAssetIds: [character.id], segmentAssetRequirements: ['character_board'] };
  const state = project({
    segments: [segment],
    artifacts: [
      ...project().artifacts.filter(item => !['character-001', 'visual-audit-character-001', 'product-001'].includes(item.id)),
      character,
      visualAudit
    ]
  });

  const manifest = compileAssetManifest(state, segment);
  assert.equal(manifest.items.length, 1);
  assert.equal(manifest.items[0].type, 'character_board');
  assert.equal(manifest.items[0].sourceAssetType, 'character_hands_local_board_v1');
  assert.match(manifest.items[0].responsibility, /hands-only/);
  for (const forbidden of ['face', 'full-body proportions', 'product appearance', 'scene']) {
    assert.ok(manifest.items[0].mustNotControl.includes(forbidden));
  }
});

test('resolves a source-visible character profile to the canonical single-view requirement without transferring its scene', () => {
  const character = locked('character-lead-source-visible-v1', 'project_asset', {
    assetType: 'character_identity_source_visible_v1',
    characterId: 'lead-presenter',
    visualContractVersion: 1,
    visualAuditId: 'visual-audit-character-lead-source-visible-v1'
  });
  const visualAudit = locked('visual-audit-character-lead-source-visible-v1', 'asset_visual_audit', {
    assetId: character.id,
    assetType: character.assetType,
    assetRevision: character.revision,
    assetSha256: character.sha256,
    decision: 'PASS',
    inspectionMode: 'multimodal_pixels',
    inspectorContextMode: 'clean_zero_context',
    inspectorTaskId: 'fresh-source-visible-auditor',
    observedIdentityCount: 1,
    blockerCount: 0
  });
  const segment = {
    ...firstSegment,
    projectAssetIds: [],
    segmentAssetRequirements: ['character_identity_single_view']
  };
  const state = project({
    segments: [segment],
    artifacts: [
      ...project().artifacts.filter(item => !['character-001', 'visual-audit-character-001'].includes(item.id)),
      character,
      visualAudit
    ]
  });

  const manifest = compileAssetManifest(state, segment);
  assert.equal(manifest.items.length, 1);
  assert.deepEqual(manifest.items[0], {
    id: character.id,
    type: 'character_identity_single_view',
    scope: 'project',
    status: 'locked',
    responsibility: 'single identity, face, hair, white mesh top, plaid skirt, and body proportions visible in the source frame from head through at least the knees only',
    mustNotControl: ['source scene appearance or layout', 'story action', 'camera', 'product appearance', 'text', 'watermark', 'UI', 'color grade', 'unseen full-body proportions', 'reference-board layout'],
    revision: 1,
    path: character.path,
    lockedByReviewId: character.lockedByReviewId,
    sha256: character.sha256,
    characterId: 'lead-presenter',
    visualContractVersion: 1,
    visualAuditId: visualAudit.id
  });
});

test('uses the highest locked script and shotlist revisions as manifest sources', () => {
  const state = project();
  state.artifacts.push(
    locked('script-002', 'script', { revision: 2 }),
    locked('shotlist-002', 'shotlist', { revision: 2 })
  );
  const manifest = compileAssetManifest(state, firstSegment);
  assert.deepEqual(manifest.sourceArtifactIds, { script: 'script-002', shotlist: 'shotlist-002' });
});

test('workflowVersion 2 requires verified story-plan evidence and uses it as script and shot truth', () => {
  const storyPlan = locked('story-plan-v1', 'story_plan');
  const state = project({ workflowVersion: 2, verifiedStoryPlanId: storyPlan.id });
  state.artifacts.push(storyPlan);
  const manifest = compileAssetManifest(state, firstSegment);
  assert.deepEqual(manifest.sourceArtifactIds, { script: storyPlan.id, shotlist: storyPlan.id });
  assert.throws(() => compileAssetManifest({ ...state, verifiedStoryPlanId: null }, firstSegment), /story_plan/);
});

test('uses resolved editorial-to-canonical capability requirements without silently dropping locked assets', () => {
  const segment = {
    ...firstSegment,
    projectAssetIds: [],
    segmentAssetRequirements: []
  };
  const state = project({ segments: [segment] });
  const storyPlan = locked('story-plan-a1', 'story_plan');
  const capability = locked('capability-a1', 'capability_manifest', {
    storyPlanId: storyPlan.id,
    storyPlanSha256: 'd'.repeat(64),
    routePrecision: 'explicit_v2',
    storyPlanSchemaVersion: 2,
    requiredAssetsBySegment: { A1: ['character_board', 'scene_multiview', 'depth_video_reference', 'dialogue_audio_reference'] },
    requiredArtifactsBySegment: { A1: [] }
  });
  const scene = locked('scene-a1', 'project_asset', {
    assetType: 'scene_multiview', visualAuditId: 'visual-audit-scene-a1'
  });
  const sceneAudit = locked('visual-audit-scene-a1', 'asset_visual_audit', {
    assetId: scene.id, assetType: scene.assetType, assetRevision: scene.revision,
    assetSha256: scene.sha256, decision: 'PASS', inspectionMode: 'multimodal_pixels',
    inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'fresh-agent-scene', observedIdentityCount: 0, blockerCount: 0
  });
  const depth = locked('depth-a1', 'segment_asset', {
    assetType: 'depth_video_reference', segmentId: 'segment-001', mediaKind: 'video',
    visualAuditId: 'visual-audit-depth-a1'
  });
  const depthAudit = locked('visual-audit-depth-a1', 'asset_visual_audit', {
    assetId: depth.id, assetType: depth.assetType, assetRevision: depth.revision,
    assetSha256: depth.sha256, decision: 'PASS', inspectionMode: 'multimodal_pixels',
    inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'fresh-agent-depth', observedIdentityCount: 0, blockerCount: 0
  });
  const audio = locked('audio-a1', 'segment_asset', {
    assetType: 'dialogue_audio_reference', segmentId: 'segment-001', mediaKind: 'audio'
  });
  state.workflowVersion = 2;
  state.verifiedStoryPlanId = storyPlan.id;
  state.verifiedCapabilityManifestId = capability.id;
  state.directorRoutingVersion = 1;
  state.resolvedCapabilityRequirementsBySegment = {
    'segment-001': ['character_board', 'scene_multiview', 'depth_video_reference', 'dialogue_audio_reference']
  };
  state.resolvedCapabilityArtifactsBySegment = { 'segment-001': [] };
  state.artifacts.push(storyPlan, capability, scene, sceneAudit, depth, depthAudit, audio);

  const manifest = compileAssetManifest(state, segment);
  assert.deepEqual(manifest.items.map(item => item.type), [
    'character_board', 'scene_multiview', 'depth_video_reference', 'dialogue_audio_reference'
  ]);
});

test('excludes a story-plan-denied locked segment asset instead of silently reusing it', () => {
  const storyPlan = locked('story-plan-v2', 'story_plan', {
    excludedAssetIds: ['legacy-storyboard-rgb']
  });
  const oldStoryboard = locked('legacy-storyboard-rgb', 'segment_asset', {
    assetType: 'storyboard', segmentId: 'segment-001'
  });
  const state = project({ workflowVersion: 2, verifiedStoryPlanId: storyPlan.id });
  state.artifacts.push(storyPlan, oldStoryboard);
  const manifest = compileAssetManifest(state, firstSegment);
  const storyboard = manifest.items.find(({ type }) => type === 'storyboard');
  assert.equal(storyboard.id, 'segment-001-storyboard');
  assert.equal(storyboard.status, 'awaiting_review');
  assert.deepEqual(manifest.sourceArtifactIds.excludedAssetIds, ['legacy-storyboard-rgb']);
});

test('excludes a byte-identical legacy alias of a story-plan-denied asset', () => {
  const denied = locked('legacy-storyboard-rgb', 'segment_asset', {
    assetType: 'storyboard', segmentId: 'segment-001', path: 'assets/old-rgb.png', sha256: 'b'.repeat(64)
  });
  const alias = locked('legacy-storyboard-rgb-alias', 'segment_asset', {
    assetType: 'storyboard', segmentId: 'segment-001', path: 'assets/old-rgb.png', sha256: 'b'.repeat(64), revision: 2
  });
  const storyPlan = locked('story-plan-v3', 'story_plan', {
    excludedAssetIds: [denied.id]
  });
  const state = project({ workflowVersion: 2, verifiedStoryPlanId: storyPlan.id });
  state.artifacts.push(storyPlan, denied, alias);
  const manifest = compileAssetManifest(state, firstSegment);
  const storyboard = manifest.items.find(({ type }) => type === 'storyboard');
  assert.equal(storyboard.id, 'segment-001-storyboard');
  assert.equal(storyboard.status, 'awaiting_review');
});

test('compiles a director-view proxy as a composition-only conditional asset', () => {
  const segment = {
    ...firstSegment,
    segmentAssetRequirements: ['director_view_proxy']
  };
  const manifest = compileAssetManifest(project({ segments: [segment] }), segment);
  const proxy = manifest.items.find(({ type }) => type === 'director_view_proxy');
  assert.equal(proxy.scope, 'segment');
  assert.match(proxy.responsibility, /final camera-view subject order/);
  assert.ok(proxy.mustNotControl.includes('identity'));
  assert.ok(proxy.mustNotControl.includes('mannequin color transfer'));
});

test('supports project-level wardrobe and color boards and preserves generation exclusions', () => {
  const wardrobe = locked('wardrobe-001', 'project_asset', { assetType: 'wardrobe_board' });
  const palette = locked('palette-001', 'project_asset', { assetType: 'color_board' });
  const proxy = locked('proxy-001', 'segment_asset', {
    assetType: 'director_view_proxy', segmentId: 'segment-001', required: false, excludeFromGeneration: true
  });
  const segment = {
    ...firstSegment,
    projectAssetIds: ['character-001', 'product-001', wardrobe.id, palette.id],
    segmentAssetRequirements: ['director_view_proxy']
  };
  const state = project({ segments: [segment] });
  state.artifacts.push(wardrobe, palette, proxy);
  const manifest = compileAssetManifest(state, segment);
  const wardrobeItem = manifest.items.find(({ id }) => id === wardrobe.id);
  const paletteItem = manifest.items.find(({ id }) => id === palette.id);
  const proxyItem = manifest.items.find(({ id }) => id === proxy.id);
  assert.equal(wardrobeItem.scope, 'project');
  assert.equal(wardrobeItem.segmentId, undefined);
  assert.equal(paletteItem.scope, 'project');
  assert.equal(paletteItem.segmentId, undefined);
  assert.equal(proxyItem.required, false);
  assert.equal(proxyItem.excludeFromGeneration, true);
});

test('keeps overlapping wardrobe and color board types segment-scoped when required by a segment', () => {
  const segment = {
    ...firstSegment,
    segmentAssetRequirements: ['wardrobe_board', 'color_board']
  };
  const wardrobe = locked('segment-wardrobe-001', 'segment_asset', {
    assetType: 'wardrobe_board', segmentId: 'segment-001'
  });
  const palette = locked('segment-color-001', 'segment_asset', {
    assetType: 'color_board', segmentId: 'segment-001'
  });
  const state = project({ segments: [segment], artifacts: [...project().artifacts, wardrobe, palette] });
  const manifest = compileAssetManifest(state, segment);
  const wardrobeItem = manifest.items.find(({ id }) => id === wardrobe.id);
  const paletteItem = manifest.items.find(({ id }) => id === palette.id);
  assert.equal(wardrobeItem.scope, 'segment');
  assert.equal(wardrobeItem.segmentId, 'segment-001');
  assert.equal(paletteItem.scope, 'segment');
  assert.equal(paletteItem.segmentId, 'segment-001');
});

test('preserves a locked dialogue audio reference as an audio input', () => {
  const segment = {
    ...firstSegment,
    segmentAssetRequirements: ['dialogue_audio_reference']
  };
  const audio = locked('dialogue-audio-001', 'segment_asset', {
    assetType: 'dialogue_audio_reference', segmentId: 'segment-001', mediaKind: 'audio',
    path: 'assets/segment-001/dialogue.m4a', shotIds: ['shot-001']
  });
  const state = project({ segments: [segment], artifacts: [...project().artifacts, audio] });
  const manifest = compileAssetManifest(state, segment);
  const item = manifest.items.find(({ type }) => type === 'dialogue_audio_reference');
  assert.equal(item.mediaKind, 'audio');
  assert.deepEqual(item.shotIds, ['shot-001']);
  assert.match(item.responsibility, /written prompt text supplies dialogue words/);
  assert.ok(item.mustNotControl.includes('dialogue wording'));
  assert.ok(item.mustNotControl.includes('visual identity'));
});

test('manifest retains the explicit speaker-timbre-only scope and never assigns it the dialogue clock', () => {
  const segment = {...firstSegment, segmentAssetRequirements:['dialogue_audio_reference']};
  const audio = locked('timbre-only-001', 'segment_asset', {assetType:'dialogue_audio_reference',segmentId:'segment-001',mediaKind:'audio',characterId:'woman-a',authorityScope:'speaker_timbre_only',path:'assets/segment-001/voice.wav'});
  const state = project({segments:[segment],artifacts:[...project().artifacts,audio]});
  const entry = compileAssetManifest(state,segment).items.find(x=>x.id===audio.id);
  assert.equal(entry.authorityScope,'speaker_timbre_only');
  assert.equal(entry.characterId,'woman-a');
  assert.match(entry.responsibility,/vocal timbre and accent only/);
  for(const denied of ['reference dialogue words','dialogue_timing','speaker_timing','action_clock','action_timing']) assert.ok(entry.mustNotControl.includes(denied));
  for(const mutation of [{characterId:undefined},{characterId:123},{characterId:'woman a'}]) {
    const bad=project({segments:[segment],artifacts:[...project().artifacts,{...audio,...mutation}]});
    assert.throws(()=>compileAssetManifest(bad,segment),/speaker_timbre_only.*explicit characterId/);
  }
});

test('preserves a locked AI timing audio reference without source-audio authority', () => {
  const segment = {
    ...firstSegment,
    projectAssetIds: [],
    segmentAssetRequirements: ['timing_audio_reference']
  };
  const audio = locked('timing-audio-001', 'segment_asset', {
    assetType: 'timing_audio_reference', segmentId: 'segment-001', mediaKind: 'audio',
    path: 'assets/segment-001/timing.wav', shotIds: ['shot-001']
  });
  const state = project({ segments: [segment], artifacts: [...project().artifacts, audio] });
  state.directorRoutingVersion = 1;
  const manifest = compileAssetManifest(state, segment);
  const item = manifest.items.find(({ type }) => type === 'timing_audio_reference');
  assert.equal(item.mediaKind, 'audio');
  assert.match(item.responsibility, /dialogue entry timing/);
  assert.match(item.responsibility, /speaker handoff/);
  assert.ok(item.mustNotControl.includes('dialogue wording'));
  assert.ok(item.mustNotControl.includes('final speaker timbre'));
  assert.ok(item.mustNotControl.includes('visual identity'));
});

test('preserves an explicit non-dialogue timing-audio contract', () => {
  const segment = {
    ...firstSegment,
    projectAssetIds: [],
    segmentAssetRequirements: ['timing_audio_reference']
  };
  const audio = locked('timing-sfx-001', 'segment_asset', {
    assetType: 'timing_audio_reference', segmentId: 'segment-001', mediaKind: 'audio',
    path: 'assets/segment-001/timing-sfx.wav',
    responsibility: 'abstract mineral-SFX onset windows and action clock only',
    mustNotControl: ['dialogue wording', 'voice identity', 'music', 'visual identity']
  });
  const state = project({ segments: [segment], artifacts: [...project().artifacts, audio] });
  state.directorRoutingVersion = 1;
  const manifest = compileAssetManifest(state, segment);
  const item = manifest.items.find(({ type }) => type === 'timing_audio_reference');
  assert.equal(item.responsibility, 'abstract mineral-SFX onset windows and action clock only');
  assert.ok(!item.responsibility.includes('speaker handoff'));
  assert.ok(item.mustNotControl.includes('voice identity'));
  assert.ok(!item.mustNotControl.includes('final speaker timbre'));
});

test('preserves every locked identity pair board and its deterministic slot metadata', () => {
  const segment = {
    ...firstSegment,
    projectAssetIds: [],
    segmentAssetRequirements: ['identity_pair_board']
  };
  const pair = (number, left, right) => locked(`identity-pair-${number}`, 'segment_asset', {
    assetType: 'identity_pair_board', segmentId: 'segment-001', mediaKind: 'image',
    path: `assets/segment-001/identity-pair-${number}.png`,
    sourceAssetIds: [left, right],
    identitySlotBindings: [
      { slot: 'left', sourceAssetId: left },
      { slot: 'right', sourceAssetId: right }
    ],
    compositionMethod: 'deterministic_center_crop_hstack',
    shotIds: [`shot-${number}`]
  });
  const pairs = [
    pair('01', 'mother-01', 'mother-02'),
    pair('02', 'mother-03', 'mother-04'),
    pair('03', 'mother-05', 'mother-06'),
    pair('04', 'mother-07', 'mother-08')
  ];
  const state = project({ segments: [segment], artifacts: [...project().artifacts, ...pairs] });
  const manifest = compileAssetManifest(state, segment);
  const items = manifest.items.filter(({ type }) => type === 'identity_pair_board');
  assert.equal(items.length, 4);
  assert.deepEqual(items.map(({ id }) => id), pairs.map(({ id }) => id));
  assert.deepEqual(items[3].sourceAssetIds, ['mother-07', 'mother-08']);
  assert.deepEqual(items[3].identitySlotBindings, [
    { slot: 'left', sourceAssetId: 'mother-07' },
    { slot: 'right', sourceAssetId: 'mother-08' }
  ]);
  assert.equal(items[3].compositionMethod, 'deterministic_center_crop_hstack');
});

test('a segment that still requires a source audio candidate (final mux) fails with the user-forbidden reason', () => {
  const segment = {
    ...firstSegment,
    projectAssetIds: [],
    segmentAssetRequirements: ['source_audio_candidate']
  };
  const audio = locked('source-audio-a1-001', 'segment_asset', {
    assetType: 'source_audio_candidate', segmentId: 'segment-001', mediaKind: 'audio',
    path: 'assets/segment-001/source-audio-a1.m4a', shotIds: ['shot-001']
  });
  const state = project({ segments: [segment], artifacts: [...project().artifacts, audio] });
  assert.throws(() => compileAssetManifest(state, segment), /该策略已被用户禁止/);
});

test('simple remake voice reference picker binds reference audio into generation instead of a final-mux candidate', () => {
  const segment = {
    ...firstSegment,
    projectAssetIds: [],
    segmentAssetRequirements: []
  };
  const state = project({
    workflowProfile: {
      id: 'simple_remake', selectedBy: 'user', reason: 'faithful source remake', updatedAt: '2026-08-24T00:00:00.000Z'
    },
    assetSelection: { selected: ['voice_reference'] },
    segments: [segment]
  });
  const manifest = compileAssetManifest(state, segment);
  assert.equal(manifest.items.filter(({ type }) => type === 'source_audio_candidate').length, 0);
  assert.equal(manifest.items.filter(({ type }) => type === 'dialogue_audio_reference').length, 1);
});

test('precise director route prevents legacy picker selections from appending extra assets', () => {
  const segment = {
    ...firstSegment,
    projectAssetIds: [],
    segmentAssetRequirements: []
  };
  const storyPlan = locked('story-plan-direct-edit-v1', 'story_plan');
  const capability = locked('capability-direct-edit-v1', 'capability_manifest', {
    storyPlanId: storyPlan.id,
    storyPlanSha256: storyPlan.sha256,
    routePrecision: 'explicit_v2',
    storyPlanSchemaVersion: 2,
    requiredAssetsBySegment: { 'segment-001': [] },
    requiredArtifactsBySegment: { 'segment-001': [] }
  });
  const state = project({
    workflowVersion: 2,
    workflowProfile: {
      id: 'simple_remake', selectedBy: 'user', reason: 'direct source edit', updatedAt: '2026-08-25T00:00:00.000Z'
    },
    assetSelection: { selected: ['character_reference', 'voice_reference'] },
    verifiedStoryPlanId: storyPlan.id,
    verifiedCapabilityManifestId: capability.id,
    directorRoutingVersion: 1,
    resolvedCapabilityRequirementsBySegment: { 'segment-001': [] },
    resolvedCapabilityArtifactsBySegment: { 'segment-001': [] },
    segments: [segment],
    artifacts: [...project().artifacts, storyPlan, capability]
  });

  const manifest = compileAssetManifest(state, segment);
  assert.deepEqual(manifest.items, []);
});

test('workflowVersion 2 ignores a segment asset bound to an older segmentation', () => {
  const segment = {
    ...firstSegment,
    projectAssetIds: [],
    segmentAssetRequirements: ['timing_audio_reference']
  };
  const storyPlan = locked('story-plan-v2', 'story_plan');
  const staleAudio = locked('timing-audio-stale', 'segment_asset', {
    assetType: 'timing_audio_reference', segmentId: 'segment-001', mediaKind: 'audio',
    segmentationId: 'segmentation-old', segmentationSha256: 'b'.repeat(64)
  });
  const state = project({
    workflowVersion: 2,
    verifiedStoryPlanId: storyPlan.id,
    verifiedSegmentationId: 'segmentation-current',
    verifiedSegmentationRevision: 2,
    verifiedSegmentationSha256: 'c'.repeat(64),
    segments: [segment],
    artifacts: [...project().artifacts, storyPlan, staleAudio]
  });
  const manifest = compileAssetManifest(state, segment);
  const item = manifest.items.find(({ type }) => type === 'timing_audio_reference');
  assert.equal(item.id, 'segment-001-timing_audio_reference');
  assert.equal(item.status, 'awaiting_review');
  assert.equal(manifest.sourceArtifactIds.segmentation, 'segmentation-current');
});

test('rejects a timing audio reference that is mislabeled as an image', () => {
  const segment = { ...firstSegment, segmentAssetRequirements: ['timing_audio_reference'] };
  const wrong = locked('timing-audio-wrong', 'segment_asset', {
    assetType: 'timing_audio_reference', segmentId: 'segment-001', mediaKind: 'image',
    path: 'assets/segment-001/timing.png'
  });
  const state = project({ segments: [segment], artifacts: [...project().artifacts, wrong] });
  assert.throws(() => compileAssetManifest(state, segment), /timing_audio_reference.*mediaKind audio/);
});

test('compiles a Blender-derived animatic as a video-only control asset', () => {
  const segment = { ...firstSegment, segmentAssetRequirements: ['spatial_control_animatic'] };
  const animatic = locked('animatic-001', 'segment_asset', {
    assetType: 'spatial_control_animatic', segmentId: 'segment-001', mediaKind: 'video',
    sourceControlModelId: 'spatial-control-001', sourceControlModelSha256: 'b'.repeat(64),
    path: 'assets/segment-001/control-animatic.mp4'
  });
  const state = project({ segments: [segment], artifacts: [...project().artifacts, animatic] });
  const manifest = compileAssetManifest(state, segment);
  const item = manifest.items.find(({ type }) => type === 'spatial_control_animatic');
  assert.equal(item.mediaKind, 'video');
  assert.match(item.responsibility, /camera-matched blocking/);
  assert.ok(item.mustNotControl.includes('identity'));
  assert.equal(item.sourceControlModelId, 'spatial-control-001');
});

test('rejects a spatial control animatic mislabeled as an image', () => {
  const segment = { ...firstSegment, segmentAssetRequirements: ['spatial_control_animatic'] };
  const wrong = locked('animatic-wrong', 'segment_asset', {
    assetType: 'spatial_control_animatic', segmentId: 'segment-001', mediaKind: 'image'
  });
  const state = project({ segments: [segment], artifacts: [...project().artifacts, wrong] });
  assert.throws(() => compileAssetManifest(state, segment), /spatial_control_animatic.*mediaKind video/);
});

test('compiles a monocular depth reference as a video-only control asset', () => {
  const segment = { ...firstSegment, segmentAssetRequirements: ['depth_video_reference'] };
  const depth = locked('depth-a1-001', 'segment_asset', {
    assetType: 'depth_video_reference', segmentId: 'segment-001', mediaKind: 'video',
    path: 'assets/segment-001/depth-a1.mp4'
  });
  const state = project({ segments: [segment], artifacts: [...project().artifacts, depth] });
  const manifest = compileAssetManifest(state, segment);
  const item = manifest.items.find(({ type }) => type === 'depth_video_reference');
  assert.equal(item.mediaKind, 'video');
  assert.match(item.responsibility, /monocular relative depth/);
  assert.ok(item.mustNotControl.includes('identity'));
  assert.ok(item.mustNotControl.includes('depth grayscale as final color'));
});

test('rejects a depth video reference mislabeled as an image', () => {
  const segment = { ...firstSegment, segmentAssetRequirements: ['depth_video_reference'] };
  const wrong = locked('depth-a1-wrong', 'segment_asset', {
    assetType: 'depth_video_reference', segmentId: 'segment-001', mediaKind: 'image'
  });
  const state = project({ segments: [segment], artifacts: [...project().artifacts, wrong] });
  assert.throws(() => compileAssetManifest(state, segment), /depth_video_reference.*mediaKind video/);
});

test('character-product state cannot override identity, wardrobe, or product appearance', () => {
  const segment = {
    ...firstSegment,
    segmentAssetRequirements: ['character_product_state']
  };
  const stateAsset = locked('state-001', 'segment_asset', {
    assetType: 'character_product_state', segmentId: 'segment-001'
  });
  const state = project({ segments: [segment], artifacts: [...project().artifacts, stateAsset] });
  const manifest = compileAssetManifest(state, segment);
  const item = manifest.items.find(({ type }) => type === 'character_product_state');
  assert.ok(item.mustNotControl.includes('identity'));
  assert.ok(item.mustNotControl.includes('wardrobe'));
  assert.ok(item.mustNotControl.includes('product appearance'));
});

test('product-wearing alias preserves exact locked artifact identity and canonical state exclusions', () => {
  const segment = { ...firstSegment, projectAssetIds: ['wearing-reference'], segmentAssetRequirements: [] };
  const wearing = locked('wearing-reference', 'project_asset', { assetType: 'product_wearing_reference' });
  const state = project({ segments: [segment], artifacts: [...project().artifacts, wearing] });
  const snapshot = structuredClone(state);
  const manifest = compileAssetManifest(state, segment);
  const item = manifest.items[0];
  assert.equal(item.id, wearing.id);
  assert.equal(item.type, 'character_product_state');
  assert.equal(item.sha256, wearing.sha256);
  assert.equal(item.lockedByReviewId, wearing.lockedByReviewId);
  assert.equal(item.sourceAssetType, 'product_wearing_reference');
  assert.ok(item.mustNotControl.includes('new identity'));
  assert.ok(item.mustNotControl.includes('non-product wardrobe'));
  assert.ok(item.mustNotControl.includes('product structure'));
  assert.ok(item.mustNotControl.includes('new surface patterns'));
  assert.deepEqual(state, snapshot);
});

test('compiles every locked project-scoped character-product state and treats a camera-path contract as non-media', () => {
  const segment = {
    ...firstSegment,
    projectAssetIds: [],
    segmentAssetRequirements: ['character_product_state', 'continuous_camera_path_contract']
  };
  const stateA = locked('state-a', 'project_asset', { assetType: 'character_product_state' });
  const stateB = locked('state-b', 'project_asset', { assetType: 'character_product_state' });
  const state = project({ segments: [segment], artifacts: [...project().artifacts, stateA, stateB] });
  const manifest = compileAssetManifest(state, segment);
  assert.deepEqual(manifest.items.map(({ id }) => id), ['state-a', 'state-b']);
  assert.ok(manifest.items.every(item => item.scope === 'project'));
  assert.ok(manifest.items.every(item => item.type === 'character_product_state'));
});

test('preserves the unique global owner contract for a project-scoped character state', () => {
  const segment = { ...firstSegment, projectAssetIds: [], segmentAssetRequirements: ['character_product_state'] };
  const canonical = locked('state-canonical', 'project_asset', {
    assetType: 'character_product_state', stateRole: 'canonical_after', ownerScope: 'unique_global_owner'
  });
  const manifest = compileAssetManifest(project({ segments: [segment], artifacts: [...project().artifacts, canonical] }), segment);
  const item = manifest.items[0];
  assert.equal(item.ownerScope, 'unique_global_owner');
  assert.equal(item.stateRole, 'canonical_after');
  assert.match(item.responsibility, /unique global owner/);
  assert.ok(!item.mustNotControl.includes('identity'));
});

test('grants only bounded angle endpoints to local state references without contradicting camera-path ownership', () => {
  const segment = { ...firstSegment, projectAssetIds: [], segmentAssetRequirements: ['character_product_state'] };
  const side = locked('state-side', 'project_asset', {
    assetType: 'character_product_state', stateRole: 'sag_after_flat_profile', ownerScope: 'local_shape_pose_camera_endpoint_only'
  });
  const manifest = compileAssetManifest(project({ segments: [segment], artifacts: [...project().artifacts, side] }), segment);
  const item = manifest.items[0];
  assert.match(item.responsibility, /90-degree side-angle endpoint/);
  assert.ok(item.mustNotControl.includes('camera path'));
  assert.ok(!item.mustNotControl.includes('camera'));
  assert.ok(item.mustNotControl.includes('subject scale'));
  assert.ok(item.mustNotControl.includes('crop'));
});

test('requires locked script, shotlist, and referenced project assets', () => {
  const unlockedScript = project({ artifacts: project().artifacts.map((item) => item.id === 'script-001' ? { ...item, status: 'awaiting_review' } : item) });
  assert.throws(() => compileAssetManifest(unlockedScript, firstSegment), /locked script/);

  const manifest = compileAssetManifest(project(), firstSegment);
  manifest.items[0].status = 'awaiting_review';
  assert.throws(() => assertLockedAssetInputs(manifest), /not locked/);
  const fullyLocked = compileAssetManifest(project(), firstSegment);
  fullyLocked.items.forEach((item) => { item.status = 'locked'; });
  assert.equal(assertLockedAssetInputs(fullyLocked), true);
});

test('resolves a Gate 2 project asset ID through one explicit locked Gate 3 successor chain', () => {
  const state = project();
  const predecessor = state.artifacts.find(item => item.id === 'character-001');
  predecessor.status = 'draft';
  delete predecessor.lockedByReviewId;
  const successor = locked('character-002', 'project_asset', {
    revision: 2,
    assetType: 'character_board',
    characterId: 'character-a-v2',
    visualContractVersion: 1,
    visualAuditId: 'visual-audit-character-002',
    supersedesArtifactId: 'character-001'
  });
  const audit = locked('visual-audit-character-002', 'asset_visual_audit', {
    assetId: successor.id,
    assetType: successor.assetType,
    assetRevision: successor.revision,
    assetSha256: successor.sha256,
    decision: 'PASS',
    inspectionMode: 'multimodal_pixels',
    inspectorContextMode: 'clean_zero_context',
    inspectorTaskId: 'fresh-agent-002',
    observedIdentityCount: 1,
    blockerCount: 0
  });
  state.artifacts.push(successor, audit);
  const manifest = compileAssetManifest(state, firstSegment);
  assert.equal(manifest.items.find(item => item.type === 'character_board').id, 'character-002');
});

test('normalizes the locked legacy scene_multiview_v1 asset type without changing its artifact ID', () => {
  const scene = locked('scene-legacy-v1', 'project_asset', { assetType: 'scene_multiview_v1' });
  const segment = { ...firstSegment, projectAssetIds: ['scene-legacy-v1'], segmentAssetRequirements: [] };
  const state = project({ segments: [segment], artifacts: [...project().artifacts, scene] });
  const manifest = compileAssetManifest(state, segment);
  assert.deepEqual(manifest.items.map(item => ({ id: item.id, type: item.type })), [
    { id: 'scene-legacy-v1', type: 'scene_multiview' }
  ]);
});

test('routes a legacy segment asset ID stored in projectAssetIds through its locked successor into the segment lane', () => {
  const predecessor = {
    id: 'depth-old', type: 'segment_asset', revision: 1, status: 'draft', path: 'segment_asset/depth-old.mp4',
    assetType: 'depth_video_reference', segmentId: 'segment-001', mediaKind: 'video', sha256: 'b'.repeat(64)
  };
  const successor = locked('depth-new', 'segment_asset', {
    revision: 2, assetType: 'depth_video_reference', segmentId: 'segment-001', mediaKind: 'video',
    supersedesArtifactId: 'depth-old'
  });
  const segment = {
    ...firstSegment,
    projectAssetIds: ['character-001', 'depth-old'],
    segmentAssetRequirements: ['depth_video_reference']
  };
  const state = project({ segments: [segment], artifacts: [...project().artifacts, predecessor, successor] });
  const manifest = compileAssetManifest(state, segment);
  assert.equal(manifest.items.find(item => item.type === 'depth_video_reference').id, 'depth-new');
  assert.equal(manifest.items.find(item => item.type === 'depth_video_reference').scope, 'segment');
});

test('uses a reviewed same-scope successor map when the final asset is not linked directly in artifact metadata', () => {
  const predecessor = {
    id: 'depth-reviewed-old', type: 'segment_asset', revision: 1, status: 'draft', path: 'segment_asset/depth-reviewed-old.mp4',
    assetType: 'depth_video_reference', segmentId: 'segment-001', mediaKind: 'video', sha256: 'b'.repeat(64)
  };
  const successor = locked('depth-reviewed-final', 'segment_asset', {
    revision: 4, assetType: 'depth_video_reference', segmentId: 'segment-001', mediaKind: 'video'
  });
  const segment = {
    ...firstSegment,
    projectAssetIds: ['character-001', 'depth-reviewed-old'],
    segmentAssetRequirements: ['depth_video_reference']
  };
  const state = project({
    segments: [segment],
    artifacts: [...project().artifacts, predecessor, successor],
    resolvedAssetSuccessorMap: { 'depth-reviewed-old': 'depth-reviewed-final' }
  });
  const manifest = compileAssetManifest(state, segment);
  assert.equal(manifest.items.find(item => item.type === 'depth_video_reference').id, 'depth-reviewed-final');
});

test('does not request a redundant initial blocking image when the reviewed capability route uses depth control', () => {
  const storyPlan = locked('story-plan-depth', 'story_plan');
  const capability = locked('capability-depth', 'capability_manifest', {
    storyPlanId: storyPlan.id,
    storyPlanSha256: 'd'.repeat(64),
    routePrecision: 'explicit_v2',
    storyPlanSchemaVersion: 2,
    requiredAssetsBySegment: { 'segment-001': ['depth_video_reference'] },
    requiredArtifactsBySegment: { 'segment-001': [] }
  });
  const depth = locked('depth-control', 'segment_asset', {
    assetType: 'depth_video_reference', segmentId: 'segment-001', mediaKind: 'video',
    visualAuditId: 'visual-audit-depth-control'
  });
  const depthAudit = locked('visual-audit-depth-control', 'asset_visual_audit', {
    assetId: depth.id, assetType: depth.assetType, assetRevision: depth.revision,
    assetSha256: depth.sha256, decision: 'PASS', inspectionMode: 'multimodal_pixels',
    inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'fresh-agent-depth-control',
    observedIdentityCount: 0, blockerCount: 0
  });
  const segment = {
    ...firstSegment,
    projectAssetIds: ['character-001', 'depth-control'],
    segmentAssetRequirements: ['initial_blocking', 'depth_video_reference']
  };
  const state = project({
    workflowVersion: 2,
    directorRoutingVersion: 1,
    verifiedStoryPlanId: storyPlan.id,
    verifiedCapabilityManifestId: capability.id,
    resolvedCapabilityRequirementsBySegment: { 'segment-001': ['depth_video_reference'] },
    resolvedCapabilityArtifactsBySegment: { 'segment-001': [] },
    segments: [segment],
    artifacts: [...project().artifacts, storyPlan, capability, depth, depthAudit]
  });
  const manifest = compileAssetManifest(state, segment);
  assert.equal(manifest.items.some(item => item.type === 'initial_blocking'), false);
  assert.equal(manifest.items.find(item => item.type === 'depth_video_reference').id, 'depth-control');
});

test('refuses ambiguous Gate 3 successor forks for a Gate 2 project asset ID', () => {
  const state = project();
  state.artifacts.push(
    locked('character-002a', 'project_asset', { revision: 2, assetType: 'character_board', supersedesArtifactId: 'character-001' }),
    locked('character-002b', 'project_asset', { revision: 2, assetType: 'character_board', supersedesArtifactId: 'character-001' })
  );
  assert.throws(() => compileAssetManifest(state, firstSegment), /ambiguous successors/);
});

test('blocks segment-specific assets until prior segment and its observed handoff are locked', () => {
  const second = {
    ...firstSegment,
    id: 'segment-002',
    previousSegmentId: 'segment-001',
    segmentAssetRequirements: ['handoff_blocking', 'camera_blocking']
  };
  const prior = { ...firstSegment, status: 'awaiting_review', lockedByReviewId: undefined, nextSegmentId: 'segment-002' };
  assert.throws(() => compileAssetManifest(project({ segments: [prior, second] }), second), /earlier segment.*locked/);

  const approvedPrior = { ...prior, status: 'locked', lockedByReviewId: 'review-segment-001' };
  assert.throws(() => compileAssetManifest(project({ segments: [approvedPrior, second] }), second), /locked observed handoff/);

  const handoff = observedHandoff();
  assert.throws(() => compileAssetManifest(project({
    realismContractsVersion: 2,
    segments: [approvedPrior, second], artifacts: [...project().artifacts, handoff],
    verifiedObservedHandoffIds: [handoff.id]
  }), second), /canonical HD restoration handoff/);

  const derived = canonicalHdRestorationHandoff(handoff);
  const lockedManifest = compileAssetManifest(project({
    realismContractsVersion: 2,
    segments: [approvedPrior, second],
    verifiedObservedHandoffIds: [handoff.id],
    // This test isolates the v2 restoration dependency.  Reconciliation has
    // its own exact observed-tail coverage below.
    artifacts: [...project().artifacts, handoff, derived, handoffReconciliation(handoff)]
  }), second);
  assert.equal(lockedManifest.observedHandoffId, 'handoff-001');
  assert.equal(lockedManifest.canonicalHdRestorationHandoffId, 'handoff-restoration-001');
});

test('handoff reconciliation resolves the complete ancestry before excluding invalidated artifacts', () => {
  const second = { ...firstSegment, id: 'segment-002', previousSegmentId: 'segment-001',
    continuityStrategy: 'continuous_proxy_handoff', segmentAssetRequirements: ['handoff_blocking', 'camera_blocking'] };
  const prior = { ...firstSegment, nextSegmentId: 'segment-002' };
  const handoff = observedHandoff();
  const oldBrief = locked('creative-old', 'creative_brief', { invalidatedByScopeRevisionId: 'scope-2' });
  const newBrief = locked('creative-new', 'creative_brief', { revision: 2, supersedesArtifactId: oldBrief.id });
  const manifest = compileAssetManifest(project({
    realismContractsVersion: 2, segments: [prior, second], verifiedObservedHandoffIds: [handoff.id],
    artifacts: [...project().artifacts, oldBrief, newBrief, handoff,
      canonicalHdRestorationHandoff(handoff), handoffReconciliation(handoff)]
  }), second);
  assert.equal(manifest.observedHandoffId, handoff.id);
});

test('canonical-open and editorial-cut segments do not invent an observed-handoff dependency', () => {
  for (const continuityStrategy of ['canonical_open', 'editorial_cut']) {
    const prior = { ...firstSegment, nextSegmentId: 'segment-002' };
    const second = {
      ...firstSegment,
      id: 'segment-002',
      previousSegmentId: 'segment-001',
      continuityStrategy,
      projectAssetIds: ['character-001', 'product-001'],
      segmentAssetRequirements: []
    };
    const manifest = compileAssetManifest(project({ segments: [prior, second] }), second);
    assert.equal(manifest.observedHandoffId, null);
    assert.equal(manifest.canonicalHdRestorationHandoffId, null);
  }
});

test('realism v2 continuous handoff requires the locked three-way reconciliation for the exact observed tail', () => {
  const second = {
    ...firstSegment, id: 'segment-002', previousSegmentId: 'segment-001', lockedByReviewId: 'review-segment-002',
    continuityStrategy: 'continuous_proxy_handoff', segmentAssetRequirements: ['handoff_blocking']
  };
  const first = { ...firstSegment, nextSegmentId: second.id };
  const observed = observedHandoff();
  const restoration = canonicalHdRestorationHandoff(observed);
  const base = {
    realismContractsVersion: 2,
    segments: [first, second],
    artifacts: [...project().artifacts, observed, restoration],
    verifiedObservedHandoffIds: [observed.id]
  };
  assert.throws(() => compileAssetManifest(project(base), second), /locked PASS handoff reconciliation/);
  const reconciliation = handoffReconciliation(observed);
  const manifest = compileAssetManifest(project({ ...base, artifacts: [...base.artifacts, reconciliation] }), second);
  assert.equal(manifest.handoffReconciliationId, reconciliation.id);

  const stale = { ...reconciliation, id: 'handoff-reconciliation-stale', observedHandoffSha256: '9'.repeat(64) };
  assert.throws(() => compileAssetManifest(project({ ...base, artifacts: [...base.artifacts, stale] }), second), /locked PASS handoff reconciliation/);
});

test('rejects planned or unlocked handoffs for a later segment', () => {
  const second = { ...firstSegment, id: 'segment-002', previousSegmentId: 'segment-001', segmentAssetRequirements: ['handoff_blocking'] };
  const prior = { ...firstSegment, nextSegmentId: 'segment-002' };
  const planned = locked('handoff-001', 'handoff', { segmentId: 'segment-001', observed: false });
  assert.throws(() => compileAssetManifest(project({ segments: [prior, second], artifacts: [...project().artifacts, planned] }), second), /locked observed handoff/);
});

test('requires the current segment itself to be locked by human review', () => {
  const awaiting = { ...firstSegment, status: 'awaiting_review', lockedByReviewId: undefined };
  assert.throws(() => compileAssetManifest(project({ segments: [awaiting] }), awaiting), /current segment.*locked/);
});

test('derives first segment and adjacency from canonical project order', () => {
  const second = {
    ...firstSegment,
    id: 'segment-002',
    previousSegmentId: null,
    nextSegmentId: null,
    lockedByReviewId: 'review-segment-002',
    segmentAssetRequirements: ['handoff_blocking']
  };
  assert.throws(() => compileAssetManifest(project({ segments: [{ ...firstSegment, nextSegmentId: 'segment-002' }, second] }), second), /previousSegmentId.*segment-001/);

  const wrongOrderFirst = { ...firstSegment, previousSegmentId: 'segment-999' };
  assert.throws(() => compileAssetManifest(project({ segments: [wrongOrderFirst] }), wrongOrderFirst), /previousSegmentId.*null/);
});

test('rejects caller segment data that disagrees with the canonical project segment', () => {
  const canonical = { ...firstSegment, nextSegmentId: null };
  const caller = { ...canonical, nextSegmentId: 'segment-002' };
  assert.throws(() => compileAssetManifest(project({ segments: [canonical] }), caller), /canonical segment/);
});

test('rejects fake locked artifacts and segments without required review or checksum evidence', () => {
  const cases = [
    ['script', (state) => { delete state.artifacts.find(({ type }) => type === 'script').lockedByReviewId; }],
    ['shotlist', (state) => { delete state.artifacts.find(({ type }) => type === 'shotlist').lockedByReviewId; }],
    ['project asset review', (state) => { delete state.artifacts.find(({ type }) => type === 'project_asset').lockedByReviewId; }],
    ['project asset checksum', (state) => { delete state.artifacts.find(({ type }) => type === 'project_asset').sha256; }]
  ];
  for (const [label, mutate] of cases) {
    const state = structuredClone(project({ segments: [firstSegment] }));
    mutate(state);
    assert.throws(() => compileAssetManifest(state, firstSegment), /lockedByReviewId|sha256/, label);
  }

  const fakeCurrent = { ...firstSegment, lockedByReviewId: undefined };
  assert.throws(() => compileAssetManifest(project({ segments: [fakeCurrent] }), fakeCurrent), /current segment.*review evidence/);

  const second = { ...firstSegment, id: 'segment-002', previousSegmentId: 'segment-001', lockedByReviewId: 'review-segment-002', segmentAssetRequirements: ['handoff_blocking'] };
  const fakePrevious = { ...firstSegment, lockedByReviewId: undefined, nextSegmentId: 'segment-002' };
  assert.throws(() => compileAssetManifest(project({ segments: [fakePrevious, second] }), second), /earlier segment.*review evidence/);

  const fakeHandoff = locked('handoff-001', 'handoff', { segmentId: 'segment-001', observed: true });
  delete fakeHandoff.lockedByReviewId;
  assert.throws(
    () => compileAssetManifest(project({ segments: [{ ...firstSegment, nextSegmentId: 'segment-002' }, second], artifacts: [...project().artifacts, fakeHandoff] }), second),
    /lockedByReviewId/
  );
});

test('sorts canonical segments by validated numeric IDs and rejects ambiguous sequences', () => {
  const first = { ...firstSegment, nextSegmentId: 'segment-002' };
  const second = { ...firstSegment, id: 'segment-002', previousSegmentId: 'segment-001', lockedByReviewId: 'review-segment-002' };
  const handoff = observedHandoff();
  const restoration = canonicalHdRestorationHandoff(handoff);
  const unordered = project({
    segments: [second, first], artifacts: [...project().artifacts, handoff, restoration],
    verifiedObservedHandoffIds: [handoff.id]
  });
  assert.equal(compileAssetManifest(unordered, second).observedHandoffId, 'handoff-001');

  const invalidCases = [
    [{ ...first, id: 'scene-001' }],
    [first, { ...second, id: 'segment-001' }],
    [first, { ...second, id: 'segment-003', previousSegmentId: 'segment-001' }]
  ];
  for (const segments of invalidCases) {
    assert.throws(() => compileAssetManifest(project({ segments }), segments.at(-1)), /segment ID|duplicate|contiguous/);
  }
});

test('retained source video grants source identity and wardrobe only after exact pixel audit', () => {
  const segment = { ...firstSegment, projectAssetIds: [], segmentAssetRequirements: ['character_product_state'] };
  const state = project({ segments: [segment], directorRoutingVersion: 1, verifiedCapabilityManifestId: 'source-cap' });
  const source = locked('original', 'reference_video', { sha256: 'b'.repeat(64) });
  const story = locked('source-story', 'story_plan', { sha256: 'c'.repeat(64) });
  const capability = locked('source-cap', 'capability_manifest', { sha256: 'd'.repeat(64), routePrecision: 'explicit_v2', storyPlanSchemaVersion: 2,
    storyPlanId: story.id, storyPlanSha256: story.sha256, segmentIds: [segment.id] });
  const sourcePreservation = { kind: 'source_preservation', referenceVideoId: source.id, referenceVideoSha256: source.sha256,
    storyPlanId: story.id, storyPlanSha256: story.sha256, capabilityManifestId: capability.id,
    capabilityManifestSha256: capability.sha256, segmentId: segment.id, characterIds: ['lead', 'background'] };
  const asset = locked('source-clip', 'segment_asset', { assetType: 'character_product_state',
    segmentId: segment.id, mediaKind: 'video', sourcePreservation, visualAuditId: 'source-audit' });
  const evidence = locked('source-audit', 'asset_visual_audit', { assetId: asset.id, assetType: asset.assetType,
    assetRevision: asset.revision, assetSha256: asset.sha256, mediaKind: 'video', sourcePreservation,
    observedIdentityCount: 2, decision: 'PASS', inspectionMode: 'multimodal_pixels',
    inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'pixel-reviewer', blockerCount: 0 });
  state.artifacts.push(source, story, capability, asset, evidence);
  const manifest = compileAssetManifest(state, segment);
  const item = manifest.items.find(item => item.id === asset.id);
  assert.match(item.responsibility, /source-visible identities, wardrobe/);
  assert.deepEqual(item.sourcePreservation, sourcePreservation);
  assert.ok(!item.mustNotControl.includes('identity'));
  evidence.observedIdentityCount = 1;
  assert.throws(() => compileAssetManifest(state, segment), /stale/);
  evidence.observedIdentityCount = 2;
  asset.sourcePreservation = { ...sourcePreservation, referenceVideoSha256: 'e'.repeat(64) };
  assert.throws(() => compileAssetManifest(state, segment), /bindings/);
});

test('explicit source preservation clips stay segment-scoped across two capability-routed segments', () => {
  const segments = [1, 2].map(n => ({ ...firstSegment, id: `segment-00${n}`,
    previousSegmentId: n === 1 ? null : 'segment-001', nextSegmentId: n === 1 ? 'segment-002' : null,
    continuityStrategy: 'editorial_cut', projectAssetIds: [`source-clip-${n}`], segmentAssetRequirements: ['character_product_state'] }));
  const source = locked('original', 'reference_video', { sha256: 'b'.repeat(64) });
  const story = locked('source-story', 'story_plan', { sha256: 'c'.repeat(64) });
  const cap = locked('source-cap', 'capability_manifest', { sha256: 'd'.repeat(64), routePrecision: 'explicit_v2',
    storyPlanSchemaVersion: 2, storyPlanId: story.id, storyPlanSha256: story.sha256, projectRequiredAssets: [],
    segmentIds: segments.map(s => s.id), requiredAssetsBySegment: Object.fromEntries(segments.map(s => [s.id, ['character_product_state']])) });
  const state = project({ workflowVersion: 2, segments, directorRoutingVersion: 1,
    verifiedStoryPlanId: story.id, verifiedCapabilityManifestId: cap.id, artifacts: [source, story, cap] });
  for (const [i, segment] of segments.entries()) {
    const sourcePreservation = { kind: 'source_preservation', referenceVideoId: source.id, referenceVideoSha256: source.sha256,
      storyPlanId: story.id, storyPlanSha256: story.sha256, capabilityManifestId: cap.id, capabilityManifestSha256: cap.sha256,
      segmentId: segment.id, characterIds: i === 0 ? ['lead'] : ['lead', 'background'] };
    const asset = locked(`source-clip-${i + 1}`, 'segment_asset', { assetType: 'character_product_state', segmentId: segment.id,
      mediaKind: 'video', sourcePreservation, visualAuditId: `source-audit-${i + 1}`, sha256: String(i + 1).repeat(64) });
    state.artifacts.push(asset, locked(asset.visualAuditId, 'asset_visual_audit', { assetId: asset.id, assetType: asset.assetType,
      assetRevision: asset.revision, assetSha256: asset.sha256, mediaKind: 'video', sourcePreservation,
      observedIdentityCount: i + 1, decision: 'PASS', inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context',
      inspectorTaskId: `pixel-reviewer-${i + 1}`, blockerCount: 0 }));
  }
  for (const [i, segment] of segments.entries()) {
    const manifest = compileAssetManifest(state, segment);
    assert.equal(manifest.items.length, 1);
    assert.equal(manifest.items[0].id, `source-clip-${i + 1}`);
    assert.equal(manifest.items[0].scope, 'segment');
    assert.equal(manifest.items[0].segmentId, segment.id);
    assert.equal(manifest.items[0].sha256, String(i + 1).repeat(64));
  }
  segments[1].projectAssetIds = ['source-clip-1'];
  assert.throws(() => compileAssetManifest(state, segments[1]), /unexpected segment asset/);
  segments[1].projectAssetIds = ['source-clip-2'];
  cap.projectRequiredAssets = ['character_product_state'];
  assert.throws(() => compileAssetManifest(state, segments[1]), /locked project character_product_state/);
});

function implicitFaceManifest(extra = [], reverse = false) {
  const face = locked('face-v4', 'project_asset', { assetType: 'character_front_face_closeup_v1', revision: 4 });
  const segment = { ...firstSegment, projectAssetIds: [], segmentAssetRequirements: ['character_identity_single_view'] };
  const artifacts = [...project().artifacts, face, ...extra];
  for (const asset of artifacts.filter(a => a.assetType === 'character_front_face_closeup_v1')) {
    asset.visualContractVersion = 1; asset.visualAuditId = `audit-${asset.id}`;
    artifacts.push(locked(asset.visualAuditId, 'asset_visual_audit', {
      assetId: asset.id, assetType: asset.assetType, assetRevision: asset.revision, assetSha256: asset.sha256,
      decision: 'PASS', inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context',
      inspectorTaskId: `inspect-${asset.id}`, observedIdentityCount: 1, blockerCount: 0
    }));
  }
  return compileAssetManifest(project({ segments: [segment], artifacts: reverse ? artifacts.reverse() : artifacts }), segment);
}
const faceSuccessor = patch => locked('face-v5', 'project_asset', {
  assetType: 'character_front_face_closeup_v1', revision: 5, characterId: 'character-a', supersedesArtifactId: 'face-v4', ...patch
});
test('implicit project requirement uses a locked same-type successor regardless of registry order', () => {
  for (const reverse of [false, true]) {
    const manifest = implicitFaceManifest([faceSuccessor()], reverse);
    assert.deepEqual(manifest.items.filter(i => i.type === 'character_identity_single_view').map(i => i.id), ['face-v5']);
  }
});
test('implicit project requirement does not let draft or invalidated successor remove parent', () => {
  for (const patch of [{ status: 'draft' }, { invalidatedByScopeRevisionId: 'scope-old' }]) {
    assert.equal(implicitFaceManifest([faceSuccessor(patch)]).items.find(i => i.type === 'character_identity_single_view').id, 'face-v4');
  }
});
test('implicit project requirement does not let different asset type remove parent', () => {
  for (const patch of [{ assetType: 'product_reference' }, { type: 'segment_asset', segmentId: 'segment-001' }]) {
    assert.equal(implicitFaceManifest([faceSuccessor(patch)]).items.find(i => i.type === 'character_identity_single_view').id, 'face-v4');
  }
});
test('implicit project requirement keeps locked successor forks ambiguous', () => {
  assert.throws(() => implicitFaceManifest([faceSuccessor(), faceSuccessor({ id: 'face-v5-fork' })]), /exactly one locked project character_identity_single_view.*found 2/);
});
test('implicit project requirement follows locked successor chain without accepting draft leaf', () => {
  const leaf = faceSuccessor({ id: 'face-v6', revision: 6, supersedesArtifactId: 'face-v5' });
  assert.equal(implicitFaceManifest([faceSuccessor(), leaf]).items.find(i => i.type === 'character_identity_single_view').id, 'face-v6');
  assert.equal(implicitFaceManifest([faceSuccessor(), { ...leaf, status: 'draft' }]).items.find(i => i.type === 'character_identity_single_view').id, 'face-v5');
});


function multiCastSingleViewProject() {
  const segment = { ...firstSegment, projectAssetIds: [], segmentAssetRequirements: ['character_identity_single_view'] };
  const state = project({ segments: [segment], verifiedStoryPlanPayload: {
    shotPlanning: { mode: 'shotlist', shots: [{ segmentId: segment.id, visibleCharacterIds: ['child', 'grandma', 'daughter'] }] }
  } });
  state.artifacts = state.artifacts.filter(item => !['project_asset', 'asset_visual_audit'].includes(item.type));
  for (const characterId of ['child', 'grandma', 'daughter']) {
    const asset = locked(`identity-${characterId}`, 'project_asset', { assetType: 'character_identity_single_view', characterId,
      visualContractVersion: 1, visualAuditId: `audit-${characterId}`, candidateOnly: false });
    state.artifacts.push(asset, locked(`audit-${characterId}`, 'asset_visual_audit', {
      assetId: asset.id, assetType: asset.assetType, assetRevision: 1, assetSha256: asset.sha256,
      decision: 'PASS', inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context',
      inspectorTaskId: `independent-${characterId}`, observedIdentityCount: 1, blockerCount: 0
    }));
  }
  return { state, segment };
}
test('single-view cast resolves exactly one audited canonical identity for every visible role', () => {
  const { state, segment } = multiCastSingleViewProject();
  const manifest = compileAssetManifest(state, segment);
  assert.deepEqual(manifest.items.map(x => x.characterId).sort(), ['child','daughter','grandma']);
  assert.ok(manifest.items.every(x => x.type === 'character_identity_single_view'));
  assertLockedAssetInputs(manifest);
});
for (const [label, mutate, error] of [
  ['missing', s => { s.artifacts = s.artifacts.filter(x => x.id !== 'identity-grandma'); }, /exactly one current.*grandma/],
  ['duplicate', s => { s.artifacts.push({ ...s.artifacts.find(x => x.id === 'identity-child'), id: 'duplicate-child' }); }, /exactly one current.*child/],
  ['wrong role', s => { s.artifacts.find(x => x.id === 'identity-child').characterId = 'unselected-a'; }, /exactly one current.*child/],
  ['unselected candidate', s => { s.artifacts.find(x => x.id === 'identity-child').candidateOnly = true; }, /exactly one current.*child/],
  ['missing audit', s => { s.artifacts = s.artifacts.filter(x => x.id !== 'audit-child'); }, /locked asset_visual_audit PASS/]
]) test(`single-view cast rejects ${label}`, () => {
  const { state, segment } = multiCastSingleViewProject(); mutate(state);
  assert.throws(() => compileAssetManifest(state, segment), error);
});
test('explicit unselected child reference cannot bypass canonical cast resolution', () => {
  const { state, segment } = multiCastSingleViewProject();
  state.artifacts.find(x => x.id === 'identity-child').candidateOnly = true;
  segment.projectAssetIds = ['identity-child'];
  assert.throws(() => compileAssetManifest(state, segment), /unselected identity candidate/);
});
test('selected child canonical successor binds its actual role without changing candidate', () => {
  const { state, segment } = multiCastSingleViewProject();
  const child = state.artifacts.find(x => x.id === 'identity-child');
  const candidate = { ...child, id: 'candidate-b', characterId: 'candidate-b', candidateOnly: true };
  child.supersedesArtifactId = candidate.id;
  state.artifacts.push(candidate);
  const manifest = compileAssetManifest(state, segment);
  assert.equal(manifest.items.find(x => x.characterId === 'child').id, child.id);
  assert.equal(candidate.characterId, 'candidate-b');
  assert.ok(!manifest.items.some(x => x.id === candidate.id));
});


test('approved project depth video is preserved as exact video reference rather than RGB source',()=>{
 const segment={...firstSegment,projectAssetIds:[...firstSegment.projectAssetIds,'project-depth'],segmentAssetRequirements:[]};
 const state=project({segments:[segment]});const depth=locked('project-depth','project_asset',{assetType:'depth_video_reference',mediaKind:'video',path:'depth.mp4',sha256:'d'.repeat(64)});state.artifacts.push(depth);
 const manifest=compileAssetManifest(state,segment);const selected=manifest.items.find(x=>x.id===depth.id);assert.equal(selected.type,'depth_video_reference');assert.equal(selected.scope,'project');assert.equal(selected.mediaKind,'video');assert.equal(selected.sha256,depth.sha256);
 depth.mediaKind='image';assert.throws(()=>compileAssetManifest(state,segment),/mediaKind video/);
});

test('exact master identity bridge satisfies Shotlist role without changing source character', () => {
  const segment = { ...firstSegment, projectAssetIds: ['selected-state'], segmentAssetRequirements: ['character_identity_single_view'] };
  const source = locked('selected-state', 'character_story_state', { path: 'assets/identity.png', mediaKind: 'image',
    purpose: 'identity whiteT stripedbag photographicstyle only', characterId: 'old-role', sha256: 'a'.repeat(64), visualAuditId: 'state-audit' });
  const master = locked('acting-master', 'character_acting_master', { characterId: 'current-role', sha256: 'b'.repeat(64) });
  const binding = { characterId: 'current-role', sourceCharacterId: source.characterId,
    sourceArtifactId: source.id, sourceArtifactRevision: source.revision, sourceArtifactSha256: source.sha256,
    masterArtifactId: master.id, masterArtifactRevision: master.revision, masterArtifactSha256: master.sha256 };
  const state = project({ segments: [segment], verifiedStoryPlanPayload: { shotPlanning: { mode: 'shotlist',
    shots: [{ segmentId: segment.id, visibleCharacterIds: ['current-role'] }] } },
    verifiedIdentityStoryStateBindings: { [source.id]: binding } });
  state.artifacts = state.artifacts.filter(a => !['project_asset', 'asset_visual_audit'].includes(a.type));
  state.artifacts.push(source, master, locked('state-audit', 'asset_visual_audit', {
    assetId: source.id, assetType: 'character_story_state', assetRevision: source.revision, assetSha256: source.sha256,
    decision: 'PASS', inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context',
    inspectorTaskId: 'independent-state', observedIdentityCount: 1, blockerCount: 0 }));
  const manifest = compileAssetManifest(state, segment);
  assert.equal(manifest.items.length, 1);
  assert.equal(manifest.items[0].characterId, 'current-role');
  assert.equal(manifest.items[0].sourceCharacterId, 'old-role');
  assert.deepEqual(manifest.items[0].identityMasterBinding, binding);
  assert.equal(source.characterId, 'old-role');
  assert.throws(() => compileAssetManifest({ ...state, verifiedIdentityStoryStateBindings: {} }, segment), /unexpected Shotlist role/);
  assert.throws(() => compileAssetManifest({ ...state, verifiedIdentityStoryStateBindings: { [source.id]: { ...binding, sourceArtifactSha256: 'c'.repeat(64) } } }, segment), /master binding/);
});

function multiCastFrontProfileProject() {
  const fixture = multiCastSingleViewProject();
  fixture.segment.segmentAssetRequirements = ['character_front_face_closeup_v1'];
  for (const a of fixture.state.artifacts) {
    if (a.assetType === 'character_identity_single_view') a.assetType = 'character_front_face_closeup_v1';
  }
  return fixture;
}
function preciseFrontProfileProject() {
  const fixture = multiCastFrontProfileProject();
  const story = locked('front-profile-story', 'story_plan', { sha256: 'b'.repeat(64) });
  const capability = locked('front-profile-capability', 'capability_manifest', {
    routePrecision: 'explicit_v2', storyPlanSchemaVersion: 2,
    storyPlanId: story.id, storyPlanSha256: story.sha256,
    projectRequiredAssets: [],
    requiredAssetsBySegment: { [fixture.segment.id]: ['character_front_face_closeup_v1'] }
  });
  Object.assign(fixture.state, {
    workflowVersion: 2, directorRoutingVersion: 1,
    verifiedStoryPlanId: story.id, verifiedCapabilityManifestId: capability.id,
    verifiedStoryPlanPayloadSha256: story.sha256
  });
  fixture.state.verifiedStoryPlanPayload.id = story.id;
  fixture.state.artifacts.push(story, capability);
  return fixture;
}
test('precise capability front-face requirement survives the single-view transport alias', () => {
  const { state, segment } = preciseFrontProfileProject();
  const manifest = compileAssetManifest(state, segment);
  assert.deepEqual(manifest.items.map(item => item.characterId).sort(), ['child', 'daughter', 'grandma']);
  for (const item of manifest.items) {
    const source = state.artifacts.find(artifact => artifact.id === item.id);
    assert.equal(item.type, 'character_identity_single_view');
    assert.equal(source.assetType, 'character_front_face_closeup_v1');
    assert.equal(item.sha256, source.sha256);
    assert.equal(item.status, 'locked');
  }
  assertLockedAssetInputs(manifest);
});
test('precise capability cannot promote generic audited identities to exact front-face profiles', () => {
  const { state, segment } = preciseFrontProfileProject();
  segment.segmentAssetRequirements = ['character_identity_single_view'];
  for (const artifact of state.artifacts) {
    if (artifact.assetType === 'character_front_face_closeup_v1') artifact.assetType = 'character_identity_single_view';
  }
  assert.throws(() => compileAssetManifest(state, segment),
    /director capability assets missing.*character_front_face_closeup_v1/);
});
test('an unselected locked front-face profile cannot satisfy selected generic identities', () => {
  const { state, segment } = preciseFrontProfileProject();
  const spare = { ...state.artifacts.find(a => a.id === 'identity-child'),
    id: 'unselected-front-profile', characterId: 'unselected-role', visualAuditId: 'audit-unselected-front' };
  const spareAudit = { ...state.artifacts.find(a => a.id === 'audit-child'),
    id: spare.visualAuditId, assetId: spare.id };
  segment.segmentAssetRequirements = ['character_identity_single_view'];
  segment.projectAssetIds = ['identity-child', 'identity-daughter', 'identity-grandma'];
  for (const artifact of state.artifacts) {
    if (artifact.assetType === 'character_front_face_closeup_v1') artifact.assetType = 'character_identity_single_view';
  }
  state.artifacts.push(spare, spareAudit);
  assert.throws(() => compileAssetManifest(state, segment),
    /director capability assets missing.*character_front_face_closeup_v1/);
});
for (const [label, mutate, error] of [
  ['changed source SHA', state => { state.artifacts.find(a => a.id === 'identity-child').sha256 = 'f'.repeat(64); }, /stale or does not match/],
  ['missing pixel audit', state => { state.artifacts = state.artifacts.filter(a => a.id !== 'audit-child'); }, /locked asset_visual_audit PASS/],
  ['unlocked pixel audit', state => { state.artifacts.find(a => a.id === 'audit-child').status = 'draft'; }, /locked asset_visual_audit PASS/]
]) test(`precise front-face alias rejects ${label}`, () => {
  const { state, segment } = preciseFrontProfileProject();
  mutate(state);
  assert.throws(() => compileAssetManifest(state, segment), error);
});
test('atomic front-face requirement resolves each visible role with its exact profile pixel audit', () => {
  const { state, segment } = multiCastFrontProfileProject();
  const manifest = compileAssetManifest(state, segment);
  assert.deepEqual(manifest.items.map(x => x.characterId).sort(), ['child','daughter','grandma']);
  assert.ok(manifest.items.every(x => x.type === 'character_identity_single_view'));
  assert.ok(state.artifacts.filter(x => x.type === 'project_asset').every(x => x.assetType === 'character_front_face_closeup_v1'));
  assertLockedAssetInputs(manifest);
});

for (const prohibition of ['generationInputAllowed', 'excludeFromGeneration']) {
  test(`cast resolution ignores explicitly non-runtime ${prohibition} preview but keeps the accepted same-pixel reference`, () => {
    const { state, segment } = multiCastFrontProfileProject();
    const ready = state.artifacts.find(a => a.id === 'identity-child');
    const preview = { ...ready, id: 'child-review-preview', [prohibition]: prohibition === 'generationInputAllowed' ? false : true };
    state.artifacts.push(preview);
    const manifest = compileAssetManifest(state, segment);
    assert.equal(manifest.items.find(a => a.characterId === 'child').id, ready.id);
    assert.equal(manifest.items.some(a => a.id === preview.id), false);
    // Removing the explicit prohibition must restore ambiguity; no guessing.
    delete preview[prohibition];
    assert.throws(() => compileAssetManifest(state, segment), /exactly one current/);
  });
}
for (const [label, mutate, error] of [
  ['wrong role', s => { s.artifacts.find(x => x.id === 'identity-child').characterId = 'stranger'; }, /exactly one current.*child/],
  ['changed pixel SHA', s => { s.artifacts.find(x => x.id === 'identity-child').sha256 = 'f'.repeat(64); }, /stale or does not match/],
  ['wrong audit profile', s => { s.artifacts.find(x => x.id === 'audit-child').assetType = 'character_board'; }, /stale or does not match/],
  ['failed audit', s => { s.artifacts.find(x => x.id === 'audit-child').decision = 'FAIL'; }, /stale or does not match/],
  ['draft identity', s => { s.artifacts.find(x => x.id === 'identity-child').status = 'draft'; }, /exactly one current.*child/]
]) test(`atomic front-face cast rejects ${label}`, () => {
  const { state, segment } = multiCastFrontProfileProject(); mutate(state);
  assert.throws(() => compileAssetManifest(state, segment), error);
});
test('atomic face cannot satisfy the old character_board cast requirement', () => {
  const { state, segment } = multiCastFrontProfileProject();
  segment.segmentAssetRequirements = ['character_board'];
  assert.throws(() => compileAssetManifest(state, segment), /exactly one current character_board/);
});

test('only explicitly waived incidental role may omit its identity while principal roles remain audited', () => {
  const {state,segment}=multiCastFrontProfileProject();
  state.verifiedStoryPlanPayload.characters=[{characterId:'child'},{characterId:'daughter'},{characterId:'grandma',identityAssetRequired:false}];
  state.artifacts=state.artifacts.filter(a=>!['identity-grandma','audit-grandma'].includes(a.id));
  const manifest=compileAssetManifest(state,segment);
  assert.deepEqual(manifest.items.map(x=>x.characterId).sort(),['child','daughter']);
  state.verifiedStoryPlanPayload.characters[2].identityAssetRequired=undefined;
  assert.throws(()=>compileAssetManifest(state,segment),/exactly one current.*grandma/);
});

function segmentImageStateProject() {
  const segments = [1, 2].map(n => ({ ...firstSegment, id: `segment-00${n}`,
    previousSegmentId: n === 1 ? null : 'segment-001', nextSegmentId: n === 1 ? 'segment-002' : null,
    continuityStrategy: 'editorial_cut', projectAssetIds: [`repair-frame-${n}`], segmentAssetRequirements: ['character_product_state'] }));
  const story = locked('image-story', 'story_plan', { sha256: 'c'.repeat(64) });
  const capability = locked('image-cap', 'capability_manifest', { sha256: 'd'.repeat(64), routePrecision: 'explicit_v2',
    storyPlanSchemaVersion: 2, storyPlanId: story.id, storyPlanSha256: story.sha256, projectRequiredAssets: [],
    segmentIds: segments.map(s => s.id), requiredAssetsBySegment: Object.fromEntries(segments.map(s => [s.id, ['character_product_state']])) });
  const state = project({ workflowVersion: 2, segments, directorRoutingVersion: 1,
    verifiedStoryPlanId: story.id, verifiedCapabilityManifestId: capability.id, artifacts: [story, capability] });
  for (const [i, segment] of segments.entries()) {
    const asset = locked(`repair-frame-${i + 1}`, 'segment_asset', { assetType: 'character_product_state', segmentId: segment.id,
      mediaKind: 'image', visualAuditId: `repair-audit-${i + 1}`, sha256: String(i + 1).repeat(64) });
    state.artifacts.push(asset, locked(asset.visualAuditId, 'asset_visual_audit', { assetId: asset.id, assetType: asset.assetType,
      assetRevision: asset.revision, assetSha256: asset.sha256, observedIdentityCount: 1, decision: 'PASS', inspectionMode: 'multimodal_pixels',
      inspectorContextMode: 'clean_zero_context', inspectorTaskId: `repair-reviewer-${i + 1}`, blockerCount: 0 }));
  }
  return { state, segments, capability };
}

test('explicit audited image state remains segment-scoped when capability requires no global state', () => {
  const { state, segments } = segmentImageStateProject();
  for (const [i, segment] of segments.entries()) {
    const manifest = compileAssetManifest(state, segment);
    assert.equal(manifest.items.length, 1);
    assert.equal(manifest.items[0].id, `repair-frame-${i + 1}`);
    assert.equal(manifest.items[0].scope, 'segment');
    assert.equal(manifest.items[0].segmentId, segment.id);
  }
});

for (const condition of ['global state', 'wrong segment', 'not explicit', 'draft', 'stale audit', 'failed audit', 'ambiguous']) {
  test(`segment image state exception rejects ${condition}`, () => {
    const { state, segments, capability } = segmentImageStateProject();
    const asset = state.artifacts.find(a => a.id === 'repair-frame-1');
    const audit = state.artifacts.find(a => a.id === 'repair-audit-1');
    if (condition === 'global state') capability.projectRequiredAssets = ['character_product_state'];
    if (condition === 'wrong segment') asset.segmentId = segments[1].id;
    if (condition === 'not explicit') segments[0].projectAssetIds = [];
    if (condition === 'draft') asset.status = 'draft';
    if (condition === 'stale audit') audit.assetSha256 = 'e'.repeat(64);
    if (condition === 'failed audit') audit.decision = 'FAIL';
    if (condition === 'ambiguous') {
      state.artifacts.push({ ...asset, id: 'repair-duplicate' });
      segments[0].projectAssetIds.push('repair-duplicate');
    }
    assert.throws(() => compileAssetManifest(state, segments[0]), /locked project character_product_state|not locked|unexpected segment|stale|PASS|exactly one/);
  });
}

test('a persegment requirement cannot override an explicit global state scope', () => {
  const { state, segments, capability } = segmentImageStateProject();
  capability.projectRequiredAssets = ['character_product_state'];
  assert.throws(() => compileAssetManifest(state, segments[0]), /locked project character_product_state/);
});


test('two-frame expression compatibility is provenance-only and does not expand project taxonomy', () => {
  const base = project();
  base.artifacts.push(locked('expression-observation', 'project_asset', { assetType: 'expression_board', mediaKind: 'image' }));
  const ordinary = { ...firstSegment, projectAssetIds: [...firstSegment.projectAssetIds, 'expression-observation'] };
  base.segments = [ordinary];
  assert.throws(() => compileAssetManifest(base, ordinary), /unknown project asset type: expression_board/);
  const frames = { ...ordinary, plannedFirstFrameAssetId: 'approved-first', frameControlCandidate: {
    mode: 'frames2video', plannedMediaCount: 2, firstFrameAssetId: 'approved-first', lastFrameAssetId: 'approved-last',
    mediaOrder: ['first_frame', 'last_frame'] } };
  base.segments = [frames];
  const manifest = compileAssetManifest(base, frames);
  const expression = manifest.items.find(item => item.id === 'expression-observation');
  assert.equal(expression.excludeFromGeneration, true);
  assert.equal(expression.required, false);
  assert.match(expression.excludeFromGenerationReason, /never a runtime input/);
  frames.frameControlCandidate.plannedMediaCount = 3;
  assert.throws(() => compileAssetManifest(base, frames), /unknown project asset type: expression_board/);
});

test('clean first-frame host has its own image authority and checksum-bound pixel audit', () => {
  const frame = locked('clean-opening', 'project_asset', { assetType: 'first_frame_state', mediaKind: 'image',
    characterId: 'source-host', visualContractVersion: 1, visualAuditId: 'clean-opening-audit' });
  const audit = locked(frame.visualAuditId, 'asset_visual_audit', { assetId: frame.id, assetType: frame.assetType,
    assetRevision: 1, assetSha256: frame.sha256, decision: 'PASS', inspectionMode: 'multimodal_pixels',
    inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'clean-opening-inspector', observedIdentityCount: 1, blockerCount: 0 });
  const segment = { ...firstSegment, projectAssetIds: [frame.id], segmentAssetRequirements: [] };
  const state = project({ artifacts: [locked('script-001','script'), locked('shotlist-001','shotlist'), frame, audit], segments: [segment] });
  const manifest = compileAssetManifest(state, segment);
  assert.equal(manifest.items[0].type, 'first_frame_state');
  assert.match(manifest.items[0].responsibility, /camera framing and initial pose/);
  assert.ok(manifest.items[0].mustNotControl.includes('unseen full-body shape or proportions'));
  assert.ok(manifest.items[0].mustNotControl.includes('dialogue wording'));
  assert.doesNotThrow(() => assertLockedAssetInputs(manifest));
  const stale = structuredClone(state); stale.artifacts.find(a => a.id === audit.id).assetSha256 = 'b'.repeat(64);
  assert.throws(() => compileAssetManifest(stale, segment), /stale or does not match/);
  const video = structuredClone(state); video.artifacts.find(a => a.id === frame.id).mediaKind = 'video';
  assert.throws(() => compileAssetManifest(video, segment), /must declare mediaKind image/);
  const missing = structuredClone(state); missing.artifacts = missing.artifacts.filter(a => a.id !== audit.id);
  assert.throws(() => compileAssetManifest(missing, segment), /requires a locked asset_visual_audit/);
});

function multiCastThreePanelProject() {
  const { state, segment } = multiCastSingleViewProject();
  for (const a of state.artifacts) {
    if (a.assetType === 'character_identity_single_view') a.assetType = 'character_reference_three_panel';
  }
  segment.projectAssetIds = ['identity-child', 'identity-grandma', 'identity-daughter'];
  return { state, segment };
}

test('three-panel identities retain their real type and narrow role while satisfying single-view cast coverage', () => {
  const { state, segment } = multiCastThreePanelProject();
  const manifest = compileAssetManifest(state, segment);
  assert.equal(manifest.items.length, 3);
  for (const item of manifest.items) {
    assert.equal(item.type, 'character_reference_three_panel');
    assert.match(item.responsibility, /headshot.*front\/back wardrobe/);
    assert.ok(item.mustNotControl.includes('reference-board layout'));
    assert.ok(item.mustNotControl.includes('unseen body or wardrobe details'));
  }
  assert.equal(assertLockedAssetInputs(manifest), true);
});

for (const [label, mutate, expected] of [
  ['missing audit', s => { s.artifacts = s.artifacts.filter(a => a.id !== 'audit-child'); }, /locked asset_visual_audit PASS/],
  ['stale audit', s => { s.artifacts.find(a => a.id === 'audit-child').assetSha256 = 'f'.repeat(64); }, /stale or does not match/],
  ['failed audit', s => { s.artifacts.find(a => a.id === 'audit-child').decision = 'FAIL'; }, /stale or does not match/],
  ['wrong role', s => { s.artifacts.find(a => a.id === 'identity-child').characterId = 'other'; }, /unexpected Shotlist role|exactly one current/],
  ['missing descriptor contract', s => { delete s.artifacts.find(a => a.id === 'identity-child').visualContractVersion; }, /visualContractVersion/]
]) test(`three-panel identity rejects ${label}`, () => {
  const { state, segment } = multiCastThreePanelProject(); mutate(state);
  assert.throws(() => compileAssetManifest(state, segment), expected);
});

test('three-panel coverage cannot satisfy a four-view character_board requirement', () => {
  const { state, segment } = multiCastThreePanelProject();
  segment.segmentAssetRequirements = ['character_board'];
  assert.throws(() => compileAssetManifest(state, segment), /exactly one current character_board/);
});

test('explicit reusable expression requires an exact locked pixel audit', () => {
  const { state, segment } = multiCastThreePanelProject();
  const expression = locked('surprise', 'project_asset', { assetType: 'expression_board', characterId: 'grandma', visualAuditId: 'audit-surprise' });
  const audit = locked('audit-surprise', 'asset_visual_audit', { assetId: expression.id, assetType: 'expression_board', assetRevision: 1, assetSha256: expression.sha256, decision: 'PASS', inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'independent', observedIdentityCount: 1, blockerCount: 0 });
  state.artifacts.push(expression, audit);segment.projectAssetIds.push(expression.id);
  assert.equal(compileAssetManifest(state, segment).items.find(x => x.id === expression.id).type, 'expression_board');
  audit.assetSha256 = 'f'.repeat(64);
  assert.throws(() => compileAssetManifest(state, segment), /stale or does not match/);
});

 test('three-panel explicit extra identity cannot bypass single-view Shotlist cast', () => {
  const { state, segment } = multiCastThreePanelProject();
  const source = state.artifacts.find(a => a.id === 'identity-child');
  const extra = { ...source, id: 'extra-person', characterId: 'unlisted', visualAuditId: 'audit-extra' };
  const audit = { ...state.artifacts.find(a => a.id === 'audit-child'), id: 'audit-extra', assetId: extra.id };
  state.artifacts.push(extra, audit); segment.projectAssetIds.push(extra.id);
  assert.throws(() => compileAssetManifest(state, segment), /unexpected Shotlist role/);
});

for (const controlType of ['camera_blocking', 'dialogue_axis_board']) test(`explicit locked project ${controlType} is reusable without automatic cross-scope discovery`, () => {
  const segment = { ...firstSegment, projectAssetIds: [...firstSegment.projectAssetIds, 'shared-camera'], segmentAssetRequirements: [controlType] };
  const camera = locked('shared-camera', 'project_asset', { assetType: controlType, mediaKind: 'image' });
  const state = project({ segments: [segment] }); state.artifacts.push(camera);
  const result = compileAssetManifest(state, segment);
  const item = result.items.find(item => item.id === camera.id);
  assert.equal(item.scope, 'project'); assert.equal(item.type, controlType);
  assert.equal(item.sha256, camera.sha256); assert.equal(item.lockedByReviewId, camera.lockedByReviewId);
  assert.ok(item.mustNotControl.includes('identity'));
  const unselected = { ...segment, projectAssetIds: firstSegment.projectAssetIds };
  const missing = compileAssetManifest({ ...state, segments: [unselected] }, unselected);
  assert.equal(missing.items.some(item => item.id === camera.id), false);
  assert.throws(() => assertLockedAssetInputs(missing), new RegExp(controlType));
  camera.status = 'awaiting_review';
  assert.throws(() => compileAssetManifest(state, segment), /not locked/);
});

function localBodyStateProject() {
  const segment = { ...firstSegment, projectAssetIds: [...firstSegment.projectAssetIds, 'local-body'], segmentAssetRequirements: [] };
  const state = project({ segments: [segment] });
  const body = locked('local-body', 'project_asset', { assetType: 'character_body_state_single_view', characterId: 'character-a', mediaKind: 'image', visualContractVersion: 1 });
  const audit = locked('audit-local-body', 'asset_visual_audit', { assetId: body.id, assetType: body.assetType, assetRevision: 1, assetSha256: body.sha256, decision: 'PASS', inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'body-only-review', observedIdentityCount: 1, blockerCount: 0 });
  state.artifacts.push(body, audit);
  return { state, segment, body, audit };
}

test('reviewed local body state compiles as auxiliary geometry and retains independent identity', () => {
  const { state, segment } = localBodyStateProject();
  const manifest = compileAssetManifest(state, segment);
  const body = manifest.items.find(i => i.id === 'local-body');
  assert.equal(body.type, 'character_body_state_single_view');
  assert.equal(body.visualAuditId, 'audit-local-body');
  assert.ok(body.mustNotControl.includes('identity'));
  assert.ok(body.mustNotControl.includes('whole-body shape'));
  assertLockedAssetInputs(manifest);
  const alone = { ...manifest, items: [body] };
  assert.throws(() => assertLockedAssetInputs(alone), /independent canonical identity/);
  const mismatch = structuredClone(manifest); mismatch.items.find(i => i.id === 'character-001').characterId = 'other';
  assert.throws(() => assertLockedAssetInputs(mismatch), /same character/);
  const elevated = structuredClone(manifest); elevated.items.find(i => i.id === 'local-body').mustNotControl = ['scene'];
  assert.throws(() => assertLockedAssetInputs(elevated), /local-only authority/);
});

for (const scenario of ['missing', 'stale sha', 'unlocked', 'failed']) test(`body-state without exact audit is blocked: ${scenario}`, () => {
  const { state, segment, audit } = localBodyStateProject();
  if (scenario === 'missing') state.artifacts = state.artifacts.filter(a => a !== audit);
  if (scenario === 'stale sha') audit.assetSha256 = 'c'.repeat(64);
  if (scenario === 'unlocked') audit.status = 'draft';
  if (scenario === 'failed') audit.decision = 'FAIL';
  assert.throws(() => compileAssetManifest(state, segment), /asset_visual_audit|visual audit PASS/);
});

test('body state alone cannot satisfy a canonical character board requirement', () => {
  const { state, segment } = localBodyStateProject();
  segment.projectAssetIds = ['local-body']; segment.segmentAssetRequirements = ['character_board'];
  state.artifacts = state.artifacts.filter(a => a.id !== 'character-001');
  assert.throws(() => compileAssetManifest(state, segment), /character_board|independent canonical identity/);
});

function primaryAudioSuccessorProject(assetType = 'dialogue_audio_reference') {
  const audio = locked('primary-audio-old', 'segment_asset', {
    assetType, segmentId: firstSegment.id, mediaKind: 'audio'
  });
  const segment = { ...firstSegment, projectAssetIds: [], segmentAssetRequirements: [assetType] };
  const state = project({ segments: [segment], audioReferenceArtifactIdBySegment: { [segment.id]: audio.id } });
  state.artifacts.push(audio);
  return { state, segment, audio };
}

for (const assetType of ['dialogue_audio_reference', 'timing_audio_reference']) {
  test(`primary ${assetType} uses reviewed same-byte successor once without re-adding old ID`, () => {
    const { state, segment, audio } = primaryAudioSuccessorProject(assetType);
    const successor = { ...audio, id: 'primary-audio-reviewed', revision: 2, lockedByReviewId: 'review-new-audio' };
    // Reviewed same-byte replacements need not contain an explicit metadata link.
    state.artifacts.push(successor);
    state.resolvedAssetSuccessorMap = { [audio.id]: successor.id };
    const manifest = compileAssetManifest(state, segment);
    assert.deepEqual(manifest.items.map(item => item.id), [successor.id]);
    assert.equal(manifest.items[0].sha256, audio.sha256);
    assert.equal(manifest.items[0].lockedByReviewId, successor.lockedByReviewId);
  });

  test(`primary ${assetType} remains unchanged when there is no successor`, () => {
    const { state, segment, audio } = primaryAudioSuccessorProject(assetType);
    assert.deepEqual(compileAssetManifest(state, segment).items.map(item => item.id), [audio.id]);
    // Also exercise the primary-audio append path without another requirement.
    segment.segmentAssetRequirements = [];
    assert.deepEqual(compileAssetManifest(state, segment).items.map(item => item.id), [audio.id]);
  });
}

for (const scenario of ['missing', 'draft', 'invalidated', 'wrong registry type', 'wrong asset type', 'wrong segment', 'wrong media']) {
  test(`primary audio rejects ${scenario} reviewed successor without falling back to old audio`, () => {
    const { state, segment, audio } = primaryAudioSuccessorProject();
    segment.segmentAssetRequirements = [];
    const successor = { ...audio, id: 'primary-audio-unusable', revision: 2 };
    if (scenario === 'draft') successor.status = 'draft';
    if (scenario === 'invalidated') successor.invalidatedByScopeRevisionId = 'scope-new';
    if (scenario === 'wrong registry type') successor.type = 'project_asset';
    if (scenario === 'wrong asset type') successor.assetType = 'depth_video_reference';
    if (scenario === 'wrong segment') successor.segmentId = 'segment-002';
    if (scenario === 'wrong media') successor.mediaKind = 'image';
    if (scenario !== 'missing') state.artifacts.push(successor);
    state.resolvedAssetSuccessorMap = { [audio.id]: successor.id };
    assert.throws(() => compileAssetManifest(state, segment), /reviewed asset successor|approved reference audio/);
  });
}

test('primary audio rejects ambiguous explicit successor forks', () => {
  const { state, segment, audio } = primaryAudioSuccessorProject();
  segment.segmentAssetRequirements = [];
  state.artifacts.push(...['a', 'b'].map(suffix => ({ ...audio, id: `primary-audio-${suffix}`,
    revision: 2, supersedesArtifactId: audio.id })));
  assert.throws(() => compileAssetManifest(state, segment), /ambiguous successors/);
});

function explicitFaceBodyProject() {
  const { state, segment } = preciseFrontProfileProject();
  const faces = state.artifacts.filter(a => a.type === 'project_asset');
  const bodies = faces.map(face => {
    face.mediaKind = 'image';
    const body = locked(`body-${face.characterId}`, 'project_asset', { assetType: 'character_identity_single_view',
      characterId: face.characterId, mediaKind: 'image', visualContractVersion: 1, visualAuditId: `audit-body-${face.characterId}` });
    state.artifacts.push(body, locked(body.visualAuditId, 'asset_visual_audit', { assetId: body.id,
      assetType: body.assetType, assetRevision: 1, assetSha256: body.sha256, decision: 'PASS',
      inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context',
      inspectorTaskId: `independent-body-${face.characterId}`, observedIdentityCount: 1, blockerCount: 0 }));
    return body;
  });
  state.verifiedStoryPlanPayload.assetPlan = [
    { assetType: 'character_front_face_closeup_v1', decision: 'required', artifactIds: faces.map(a => a.id) },
    { assetType: 'character_identity_single_view', decision: 'required', artifactIds: bodies.map(a => a.id) }
  ];
  segment.projectAssetIds = [...faces, ...bodies].map(a => a.id);
  segment.segmentAssetRequirements = ['character_front_face_closeup_v1', 'character_identity_single_view'];
  state.artifacts.find(a => a.id === state.verifiedCapabilityManifestId).requiredAssetsBySegment[segment.id]
    = ['character_front_face_closeup_v1', 'character_identity_single_view'];
  return { state, segment };
}

test('exact verified story face plus body plan selects disjoint authority without changing source types', () => {
  const { state, segment } = explicitFaceBodyProject();
  const original = structuredClone(state.artifacts);
  const manifest = compileAssetManifest(state, segment);
  assert.equal(manifest.items.length, 6);
  assert.equal(manifest.faceBodyIdentityCoverage.pairs.length, 3);
  for (const pair of manifest.faceBodyIdentityCoverage.pairs) {
    const face = manifest.items.find(i => i.id === pair.face.id), body = manifest.items.find(i => i.id === pair.body.id);
    assert.equal(face.type, 'character_identity_single_view');
    assert.equal(face.sourceAssetType, 'character_front_face_closeup_v1');
    assert.equal(body.sourceAssetType, 'character_identity_single_view');
    assert.equal(face.sourceArtifactType, 'project_asset');
    assert.ok(face.mustNotControl.includes('body proportions'));
    assert.ok(body.mustNotControl.includes('identity') && body.mustNotControl.includes('face') && body.mustNotControl.includes('hair'));
    assert.equal(face.sha256, state.artifacts.find(a => a.id === face.id).sha256);
    assert.equal(body.visualAuditId, `audit-${body.id}`);
  }
  assert.deepEqual(state.artifacts, original);
  assertLockedAssetInputs(manifest);
  const tampered = structuredClone(manifest);
  tampered.items.find(i => i.id === tampered.faceBodyIdentityCoverage.pairs[0].body.id).mustNotControl = ['scene'];
  assert.throws(() => assertLockedAssetInputs(tampered), /authority/);
  const responsibilities = declaredResponsibilities(manifest.items, null, null, manifest);
  for (const pair of manifest.faceBodyIdentityCoverage.pairs) {
    assert.deepEqual(responsibilities[pair.face.id].controls, ['identity', 'hair']);
    assert.deepEqual(responsibilities[pair.body.id].controls, ['body_shape', 'body_proportion', 'wardrobe']);
  }
  assert.throws(() => declaredResponsibilities(manifest.items), /responsibility conflict/);
  assert.throws(() => declaredResponsibilities(tampered.items, null, null, tampered), /authority/);
  const changedInputs = structuredClone(manifest.items);
  changedInputs[0].sha256 = 'f'.repeat(64);
  assert.throws(() => declaredResponsibilities(changedInputs, null, null, manifest), /exact approved/);
});

for (const [label, mutate] of [
  ['two full bodies', s => { const a = s.artifacts.find(a => a.id === 'identity-child'); a.assetType = 'character_identity_single_view'; }],
  ['missing audit', s => { s.artifacts = s.artifacts.filter(a => a.id !== 'audit-body-child'); }],
  ['wrong story ID selection', s => { s.verifiedStoryPlanPayload.assetPlan[0].artifactIds[0] = 'not-the-child-face'; }],
  ['story checksum not verified', s => { s.verifiedStoryPlanPayloadSha256 = 'f'.repeat(64); }],
  ['duplicate face plan ID', s => { s.verifiedStoryPlanPayload.assetPlan[0].artifactIds.push('identity-child'); }],
  ['face and body not separated in plan', s => { s.verifiedStoryPlanPayload.assetPlan.pop(); }]
]) test(`explicit face/body coverage rejects ${label}`, () => {
  const { state, segment } = explicitFaceBodyProject(); mutate(state);
  assert.throws(() => compileAssetManifest(state, segment));
});

test('selected face plus body without exact canonical selection remains ambiguous', () => {
  const { state, segment } = explicitFaceBodyProject();
  segment.projectAssetIds = [];
  assert.throws(() => compileAssetManifest(state, segment), /exactly one current/);
});

function identityMaterialProject() {
  const { state, segment } = multiCastSingleViewProject();
  const profile = 'character_identity_material_board_v1';
  for (const a of state.artifacts) if (a.assetType === 'character_identity_single_view') { a.assetType = profile; if (a.type === 'project_asset') a.mediaKind = 'image'; }
  segment.segmentAssetRequirements = [profile];
  segment.projectAssetIds = ['identity-child', 'identity-grandma', 'identity-daughter'];
  return { state, segment };
}

test('identity-material references retain exact type and reject broadened runtime authority', () => {
  const { state, segment } = identityMaterialProject();
  const manifest = compileAssetManifest(state, segment);
  assert.equal(manifest.items.length, 3);
  assert(manifest.items.every(item => item.type === 'character_identity_material_board_v1'));
  assertLockedAssetInputs(manifest);
  assert.deepEqual(declaredResponsibilities(manifest.items)['identity-child'].controls, ['identity','facial_appearance','hair','visible_wardrobe','surface_texture']);
  for (const role of ['pose','body proportions','body state','scene','camera','lighting','reference-board layout']) {
    assert(manifest.items[0].mustNotControl.includes(role));
    const changed = structuredClone(manifest);
    changed.items[0].mustNotControl = changed.items[0].mustNotControl.filter(r => r !== role);
    assert.throws(() => assertLockedAssetInputs(changed), /appearance-only authority/);
  }
  const changed = structuredClone(manifest);
  changed.items[0].responsibility += ' plus body proportions';
  assert.throws(() => assertLockedAssetInputs(changed), /appearance-only authority/);
  for (const required of ['character_board', 'character_identity_single_view']) {
    const x = identityMaterialProject(); x.segment.segmentAssetRequirements = [required];
    assert.throws(() => compileAssetManifest(x.state, x.segment), /exactly one current/);
  }
});

for (const [label, mutate, error] of [
  ['FAIL', a => { a.decision = 'FAIL'; }, /stale or does not match/],
  ['stale SHA', a => { a.assetSha256 = 'f'.repeat(64); }, /stale or does not match/],
  ['stale revision', a => { a.assetRevision = 2; }, /stale or does not match/],
  ['wrong category', a => { a.assetType = 'character_board'; }, /stale or does not match/],
  ['non-independent context', a => { a.inspectorContextMode = 'shared'; }, /stale or does not match/]
]) test(`identity-material manifest rejects ${label} audit`, () => {
  const { state, segment } = identityMaterialProject(); mutate(state.artifacts.find(a => a.id === 'audit-child'));
  assert.throws(() => compileAssetManifest(state, segment), error);
});

function mixedIdentityOwnerProject() {
  const { state, segment } = identityMaterialProject();
  state.artifacts = state.artifacts.filter(a => !['identity-daughter', 'audit-daughter'].includes(a.id));
  for (const a of state.artifacts) {
    if (a.characterId === 'child') a.characterId = 'emily';
    if (a.characterId === 'grandma') a.characterId = 'grace';
    if (a.id === 'identity-grandma' || a.id === 'audit-grandma') a.assetType = 'character_board';
  }
  segment.projectAssetIds = ['identity-child', 'identity-grandma'];
  segment.segmentAssetRequirements = ['character_identity_material_board_v1', 'character_board'];
  state.verifiedStoryPlanPayload.characters = [{characterId:'emily'}, {characterId:'grace'}];
  state.verifiedStoryPlanPayload.shotPlanning.shots[0].visibleCharacterIds = ['emily', 'grace'];
  state.verifiedStoryPlanPayload.assetPlan = [
    {assetType:'character_identity_material_board_v1',decision:'required',characterIds:['emily']},
    {assetType:'character_board',decision:'required',characterIds:['grace']}
  ];
  return { state, segment };
}
test('same segment binds Emily narrow identity and Grace original board independently', () => {
  const { state, segment } = mixedIdentityOwnerProject();
  const manifest = compileAssetManifest(state, segment);
  assert.deepEqual(manifest.items.map(i=>[i.characterId,i.type]).sort(), [
    ['emily','character_identity_material_board_v1'], ['grace','character_board']]);
  assertLockedAssetInputs(manifest);
});
test('scoped segment does not demand identity assets for an offscreen type owner', () => {
  const { state, segment } = mixedIdentityOwnerProject();
  segment.projectAssetIds = ['identity-child'];
  state.verifiedStoryPlanPayload.shotPlanning.shots[0].visibleCharacterIds = ['emily'];
  const manifest = compileAssetManifest(state, segment);
  assert.deepEqual(manifest.items.map(i=>i.characterId), ['emily']);
});
for (const [label, change, error] of [
  ['missing role asset', s=> { s.artifacts=s.artifacts.filter(a=>a.id!=='identity-grandma'); s.segments[0].projectAssetIds = ['identity-child']; }, /exactly one current/],
  ['wrong ownership', s=> { s.artifacts.find(a=>a.id==='identity-grandma').characterId='emily'; }, /ownership mismatch/],
  ['missing scope', s=> { delete s.verifiedStoryPlanPayload.assetPlan[1].characterIds; }, /missing characterIds/],
  ['overlap', s=> { s.verifiedStoryPlanPayload.assetPlan[1].characterIds.push('emily'); }, /overlaps/],
  ['undeclared', s=> { s.verifiedStoryPlanPayload.assetPlan[1].characterIds=['other']; }, /undeclared/]
]) test(`mixed identity manifest rejects ${label}`, () => {
  const { state, segment } = mixedIdentityOwnerProject(); change(state);
  assert.throws(()=>compileAssetManifest(state,segment),error);
});

test('scoped single-take identities enforce implicit visible cast ownership per role', () => {
  const { state, segment } = mixedIdentityOwnerProject();
  state.verifiedStoryPlanPayload.shotPlanning = {mode:'single_take',continuousTakePlan:{}};
  const manifest = compileAssetManifest(state,segment);
  assert.deepEqual(manifest.items.map(i=>i.characterId).sort(),['emily','grace']);
  segment.projectAssetIds = [];
  state.artifacts = state.artifacts.filter(a=>a.id!=='identity-grandma');
  assert.throws(()=>compileAssetManifest(state,segment),/exactly one current.*grace/);
});

test('mixed identity manifest rejects removing every ownership scope', () => {
  const { state, segment }=mixedIdentityOwnerProject();
  for(const entry of state.verifiedStoryPlanPayload.assetPlan) delete entry.characterIds;
  assert.throws(()=>compileAssetManifest(state,segment),/missing characterIds/);
});
test('new identity type alone without scope covers every visible role and rejects missing role image', () => {
  const { state, segment }=identityMaterialProject();
  state.verifiedStoryPlanPayload.characters=['child','grandma','daughter'].map(characterId=>({characterId}));
  state.verifiedStoryPlanPayload.assetPlan=[{assetType:'character_identity_material_board_v1',decision:'required'}];
  const manifest=compileAssetManifest(state,segment);
  assert.deepEqual(manifest.items.map(i=>i.characterId).sort(),['child','daughter','grandma']);
  assert(manifest.items.every(i=>i.type==='character_identity_material_board_v1'));
  segment.projectAssetIds=['identity-child','identity-daughter'];
  state.artifacts=state.artifacts.filter(a=>a.id!=='identity-grandma');
  assert.throws(()=>compileAssetManifest(state,segment),/exactly one current.*grandma/);
});

function scopedSelectedSingleViewProject() {
  const { state, segment } = mixedIdentityOwnerProject();
  for (const a of state.artifacts) if (['identity-grandma', 'audit-grandma'].includes(a.id)) a.assetType = 'character_identity_single_view';
  const story = locked('scoped-story', 'story_plan', { sha256: 'b'.repeat(64) });
  state.artifacts.push(story);
  state.workflowVersion = 2;
  state.verifiedStoryPlanId = story.id;
  state.verifiedStoryPlanPayload.id = story.id;
  state.verifiedStoryPlanPayloadSha256 = story.sha256;
  state.verifiedSegmentationId = 'scoped-segmentation';
  state.verifiedSegmentationSha256 = 'c'.repeat(64);
  return { state, segment };
}

test('exact scoped board owner reuses selected audited single view without changing type or authority', () => {
  const { state, segment } = scopedSelectedSingleViewProject();
  const before = structuredClone(state);
  const manifest = compileAssetManifest(state, segment);
  const grace = manifest.items.find(i => i.characterId === 'grace');
  assert.equal(grace.id, 'identity-grandma');
  assert.equal(grace.type, 'character_identity_single_view');
  assert.equal(manifest.items.find(i => i.characterId === 'emily').type, 'character_identity_material_board_v1');
  assertLockedAssetInputs(manifest);
  assert.deepEqual(declaredResponsibilities([grace]), declaredResponsibilities(compileAssetManifest({ ...state,
    verifiedStoryPlanPayload: { ...state.verifiedStoryPlanPayload, assetPlan: state.verifiedStoryPlanPayload.assetPlan.map(e => e.assetType === 'character_board'
      ? { ...e, assetType: 'character_identity_single_view' } : e) }
  }, { ...segment, segmentAssetRequirements: ['character_identity_material_board_v1', 'character_identity_single_view'] }).items.filter(i => i.characterId === 'grace')));
  assert.deepEqual(state, before);
});

for (const [label, mutate] of [
  ['unselected identity', (s,g) => { g.projectAssetIds = ['identity-child']; }],
  ['unverified story', s => { s.verifiedStoryPlanPayloadSha256 = 'd'.repeat(64); }],
  ['unverified segmentation', s => { delete s.verifiedSegmentationSha256; }],
  ['wrong role', s => { s.artifacts.find(a => a.id === 'identity-grandma').characterId = 'emily'; }],
  ['failed audit', s => { s.artifacts.find(a => a.id === 'audit-grandma').decision = 'FAIL'; }],
  ['narrow owner', s => { s.verifiedStoryPlanPayload.assetPlan[1].assetType = 'character_front_face_closeup_v1'; }],
  ['material owner', s => { s.artifacts.find(a => a.id === 'identity-child').assetType = 'character_identity_single_view'; }]
]) test(`scoped single-view compatibility rejects ${label}`, () => {
  const { state, segment } = scopedSelectedSingleViewProject();
  mutate(state, segment);
  assert.throws(() => compileAssetManifest(state, segment));
});

test('precise capability board requirement retains exact selected scoped single-view inputs', () => {
  const { state, segment } = scopedSelectedSingleViewProject();
  const capability = locked('scope-capability', 'capability_manifest', {
    routePrecision: 'explicit_v2', storyPlanSchemaVersion: 2,
    storyPlanId: state.verifiedStoryPlanId, storyPlanSha256: state.verifiedStoryPlanPayloadSha256,
    projectRequiredAssets: [], requiredAssetsBySegment: { [segment.id]: ['character_board', 'character_identity_material_board_v1'] }
  });
  state.artifacts.push(capability);
  state.directorRoutingVersion = 1;
  state.verifiedCapabilityManifestId = capability.id;
  const manifest = compileAssetManifest(state, segment);
  assert.deepEqual(manifest.items.map(i => [i.characterId, i.type]).sort(), [
    ['emily', 'character_identity_material_board_v1'], ['grace', 'character_identity_single_view']
  ]);
  assertLockedAssetInputs(manifest);
});

test('explicit audited scoped identity may remain selected while only the other role is visible', () => {
  const { state, segment } = scopedSelectedSingleViewProject();
  state.verifiedStoryPlanPayload.shotPlanning.shots[0].visibleCharacterIds = ['emily'];
  const manifest = compileAssetManifest(state, segment);
  assert.deepEqual(manifest.items.map(i => i.characterId).sort(), ['emily', 'grace']);
  assert.equal(manifest.items.find(i => i.characterId === 'grace').type, 'character_identity_single_view');
  assertLockedAssetInputs(manifest);
});

test('extra scoped identity cannot introduce an unknown role', () => {
  const { state, segment } = scopedSelectedSingleViewProject();
  state.verifiedStoryPlanPayload.shotPlanning.shots[0].visibleCharacterIds = ['emily'];
  state.artifacts.find(a => a.id === 'identity-grandma').characterId = 'unknown';
  assert.throws(() => compileAssetManifest(state, segment));
});

function narrowProfileFixture() {
  const story = locked('narrow-story', 'story_plan', { sha256: 'b'.repeat(64) });
  const segment = { ...firstSegment, projectAssetIds: ['character-001', 'body-front', 'body-back'], segmentAssetRequirements: [] };
  const state = project({ workflowVersion: 2, verifiedStoryPlanId: story.id,
    verifiedStoryPlanPayloadSha256: story.sha256,
    verifiedStoryPlanPayload: { id: story.id, assetPlan: [{ assetType: 'character_board', decision: 'required' }],
      shotPlanning: { mode: 'shotlist', shots: [{ segmentId: segment.id, characterIds: ['character-a'] }] }, characters: [{ characterId: 'character-a' }] }, segments: [segment] });
  state.artifacts.find(a => a.id === 'character-001').assetType = 'character_front_face_closeup_v1';
  state.artifacts.find(a => a.id === 'visual-audit-character-001').assetType = 'character_front_face_closeup_v1';
  state.artifacts.push(story);
  for (const [id, assetType] of [['body-front', 'character_front_wardrobe_no_head_v1'], ['body-back', 'character_full_body_back_v1']]) {
    state.artifacts.push(locked(id, 'project_asset', { assetType, characterId: 'character-a', mediaKind: 'image', visualContractVersion: 1, visualAuditId: `audit-${id}` }));
    state.artifacts.push(locked(`audit-${id}`, 'asset_visual_audit', { assetId: id, assetType, assetRevision: 1,
      assetSha256: 'a'.repeat(64), decision: 'PASS', inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'isolated-profile-review', observedIdentityCount: 1, blockerCount: 0 }));
  }
  return { state, segment };
}

test('narrow front and back profiles retain exact native types and disjoint body/wardrobe authority', () => {
  const { state, segment } = narrowProfileFixture();
  const manifest = compileAssetManifest(state, segment);
  assertLockedAssetInputs(manifest);
  const front = manifest.items.find(i => i.id === 'body-front'), back = manifest.items.find(i => i.id === 'body-back');
  assert.equal(front.type, 'character_front_wardrobe_no_head_v1');
  assert.match(front.responsibility, /body proportions, chest and abdominal contour/);
  assert.ok(front.mustNotControl.includes('hair'));
  assert.equal(back.type, 'character_full_body_back_v1');
  assert.ok(back.mustNotControl.includes('body proportions'));
  assert.equal(manifest.items.filter(i => i.type === 'character_identity_single_view').length, 1);
  for (const mutate of [m => { m.items.find(i => i.id === 'body-front').responsibility = 'identity'; },
    m => { m.items.find(i => i.id === 'character-001').responsibility = 'identity and body proportions'; },
    m => { m.items.find(i => i.id === 'character-001').mustNotControl = []; },
    m => { m.items.find(i => i.id === 'body-back').mustNotControl = []; },
    m => { m.items.find(i => i.id === 'body-front').visualAuditId = null; },
    m => { m.items = m.items.filter(i => i.id !== 'character-001'); },
    m => { m.items.push(structuredClone(m.items.find(i => i.id === 'body-front'))); }]) {
    const changed = structuredClone(manifest); mutate(changed);
    assert.throws(() => assertLockedAssetInputs(changed), /narrow character profile/);
  }
});

test('narrow body profiles reject stale, failed or wrong-character pixel authority', () => {
  for (const mutate of [s => { s.artifacts.find(a => a.id === 'audit-body-front').assetSha256 = 'c'.repeat(64); },
    s => { s.artifacts.find(a => a.id === 'audit-body-back').decision = 'FAIL'; },
    s => { s.artifacts.find(a => a.id === 'body-front').characterId = 'other'; }]) {
    const { state, segment } = narrowProfileFixture(); mutate(state);
    assert.throws(() => compileAssetManifest(state, segment));
  }
});
