import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REQUIRED_VISUAL_CHECKS,
  assertAssetVisualAudit,
  assertCharacterBoardDescriptor,
  requireMatchingAssetVisualAudit
} from '../../src/domain/asset-visual-audit.js';

function audit(overrides = {}) {
  return {
    id: 'visual-audit-character-a-v1', kind: 'asset_visual_audit',
    assetId: 'character-a-board-v1', assetType: 'character_board', assetRevision: 1,
    assetSha256: 'a'.repeat(64), decision: 'PASS', inspectionMode: 'multimodal_pixels',
    inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'fresh-agent-001',
    observedIdentityCount: 1,
    checks: REQUIRED_VISUAL_CHECKS.character_board.map(id => ({ id, result: 'PASS', evidence: `pixels inspected for ${id}` })),
    blockerCount: 0, reviewedAt: '2026-07-26T12:00:00Z', ...overrides
  };
}

test('accepts checksum-bound one-person four-view visual PASS evidence', () => {
  assert.equal(assertAssetVisualAudit(audit()).decision, 'PASS');
});

test('rejects cast composites and missing required four-view observations', () => {
  assert.throws(() => assertAssetVisualAudit(audit({ observedIdentityCount: 3 })), /exactly one/);
  assert.throws(() => assertAssetVisualAudit(audit({ checks: audit().checks.slice(1) })), /missing/);
  const failedProfile = audit();
  failedProfile.checks.find(({ id }) => id === 'profile_face_closeup').result = 'FAIL';
  assert.throws(() => assertAssetVisualAudit(failedProfile), /profile_face_closeup/);
});

test('requires a single character identity and versioned visual contract', () => {
  const descriptor = { type: 'project_asset', assetType: 'character_board', characterId: 'character-a', visualContractVersion: 1 };
  assert.equal(assertCharacterBoardDescriptor(descriptor), descriptor);
  assert.throws(() => assertCharacterBoardDescriptor({ ...descriptor, characterId: '' }), /characterId/);
  assert.throws(() => assertCharacterBoardDescriptor({ ...descriptor, characterIds: ['a', 'b', 'c'] }), /exactly one/);

  const sourceVisible = { ...descriptor, assetType: 'character_identity_source_visible_v1' };
  assert.equal(assertCharacterBoardDescriptor(sourceVisible), sourceVisible);
  assert.throws(() => assertCharacterBoardDescriptor({ ...sourceVisible, visualContractVersion: undefined }), /visualContractVersion/);
  assert.throws(() => assertCharacterBoardDescriptor({ ...sourceVisible, characterIds: ['a', 'b'] }), /exactly one/);
});

test('accepts one source-visible front identity through the knees without requiring scene isolation', () => {
  const profile = 'character_identity_source_visible_v1';
  assert.deepEqual(REQUIRED_VISUAL_CHECKS[profile], [
    'single_identity',
    'front_source_visible_head_through_at_least_knees_complete',
    'face_hair_white_mesh_top_plaid_skirt_legible',
    'not_multi_person_panel_or_cast_composite',
    'no_product_text_watermark_ui',
    'source_scene_context_allowed_but_not_authoritative',
    'role_suitability_identity_wardrobe_source_visible_body_proportions_only'
  ]);
  const sourceVisible = audit({
    assetId: 'character-lead-source-visible-v1',
    assetType: profile,
    checks: REQUIRED_VISUAL_CHECKS[profile].map(id => ({
      id,
      result: 'PASS',
      evidence: `source pixels inspected for ${id}`
    }))
  });
  assert.equal(assertAssetVisualAudit(sourceVisible).decision, 'PASS');
  assert.throws(() => assertAssetVisualAudit({ ...sourceVisible, observedIdentityCount: 2 }), /exactly one/);
  assert.throws(() => assertAssetVisualAudit({ ...sourceVisible, checks: sourceVisible.checks.slice(1) }), /missing/);
});

test('accepts a hands-only local board without inventing face or full-body observations', () => {
  const profile = 'character_hands_local_board_v1';
  const localAudit = audit({
    assetId: 'hands-local-board-v2',
    assetType: profile,
    assetRevision: 2,
    checks: REQUIRED_VISUAL_CHECKS[profile].map(id => ({
      id,
      result: 'PASS',
      evidence: `local hand pixels inspected for ${id}`
    }))
  });
  assert.equal(assertAssetVisualAudit(localAudit).decision, 'PASS');
  assert.throws(() => assertAssetVisualAudit({ ...localAudit, checks: localAudit.checks.slice(1) }), /missing/);
  const descriptor = {
    type: 'project_asset', assetType: profile, characterId: 'hands-only-presenter', visualContractVersion: 1
  };
  assert.equal(assertCharacterBoardDescriptor(descriptor), descriptor);
  assert.throws(() => assertCharacterBoardDescriptor({ ...descriptor, characterIds: ['a', 'b'] }), /exactly one/);
});

test('requires locked PASS visual evidence bound to the exact asset revision and SHA', () => {
  const asset = {
    id: 'character-a-board-v1', type: 'project_asset', assetType: 'character_board', revision: 1,
    status: 'locked', path: 'character.png', sha256: 'a'.repeat(64), characterId: 'character-a',
    visualContractVersion: 1, visualAuditId: 'visual-audit-character-a-v1'
  };
  const evidence = { ...audit(), type: 'asset_visual_audit', status: 'locked' };
  assert.equal(requireMatchingAssetVisualAudit({ artifacts: [asset, evidence] }, asset), evidence);
  assert.throws(() => requireMatchingAssetVisualAudit({ artifacts: [asset, { ...evidence, assetSha256: 'b'.repeat(64) }] }, asset), /stale/);
});

test('accepts a locked FAIL audit for a regular asset only through an exact human visual exception', () => {
  const asset = {
    id: 'segment-001-first-frame-v1', type: 'segment_asset', assetType: 'initial_blocking', revision: 1,
    status: 'locked', path: 'first.png', sha256: 'a'.repeat(64),
    visualAuditId: 'visual-audit-first-v1', humanVisualExceptionId: 'visual-exception-first-v1'
  };
  const evidence = {
    id: 'visual-audit-first-v1', type: 'asset_visual_audit', status: 'locked',
    assetId: asset.id, assetType: asset.assetType, assetRevision: 1, assetSha256: asset.sha256,
    decision: 'FAIL', inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context',
    inspectorTaskId: 'independent-review-first-v1', observedIdentityCount: 1, blockerCount: 1,
    checkIds: ['opening_state_match'], failedCheckIds: ['canonical_product_topology']
  };
  const exception = {
    id: 'visual-exception-first-v1', type: 'human_visual_exception', status: 'locked',
    assetId: asset.id, assetRevision: 1, assetSha256: asset.sha256,
    visualAuditId: evidence.id, acceptedFailedCheckIds: ['canonical_product_topology']
  };
  assert.deepEqual(requireMatchingAssetVisualAudit({ artifacts: [asset, evidence, exception] }, asset), { audit: evidence, exception });
  assert.throws(() => requireMatchingAssetVisualAudit({ artifacts: [asset, evidence, { ...exception, assetSha256: 'b'.repeat(64) }] }, asset), /stale/);
  assert.throws(() => requireMatchingAssetVisualAudit({ artifacts: [asset, evidence, { ...exception, acceptedFailedCheckIds: ['unrelated'] }] }, asset), /not failed/);
});

test('uses profile-specific checks for atomic character views', () => {
  const atomic = audit({
    assetId: 'character-a-front-v1',
    assetType: 'character_front_face_closeup_v1',
    checks: REQUIRED_VISUAL_CHECKS.character_front_face_closeup_v1.map(id => ({ id, result: 'PASS', evidence: `pixels inspected for ${id}` }))
  });
  assert.equal(assertAssetVisualAudit(atomic).decision, 'PASS');
  assert.throws(() => assertAssetVisualAudit({ ...atomic, checks: atomic.checks.slice(1) }), /missing/);
});

test('a stylized clay front-face audit proves clay material instead of live-action skin texture', () => {
  const clay = audit({
    assetId: 'clay-front-v1',
    assetType: 'character_front_face_closeup_v1',
    characterMedium: 'stylized_clay',
    checks: REQUIRED_VISUAL_CHECKS.character_front_face_closeup_v1.map(id => ({
      id: id === 'natural_skin_texture' ? 'matte_clay_surface_no_human_skin' : id,
      result: 'PASS',
      evidence: 'pixel evidence'
    }))
  });
  assert.equal(assertAssetVisualAudit(clay).characterMedium, 'stylized_clay');
  assert.throws(() => assertAssetVisualAudit({
    ...clay,
    checks: REQUIRED_VISUAL_CHECKS.character_front_face_closeup_v1.map(id => ({ id, result: 'PASS', evidence: 'pixel evidence' }))
  }), /matte_clay_surface_no_human_skin/);
});

test('accepts a garment-only wardrobe board without inventing a character face audit', () => {
  const wardrobe = audit({
    assetId: 'bride-wardrobe-board-v2',
    assetType: 'wardrobe_board',
    observedIdentityCount: 0,
    checks: REQUIRED_VISUAL_CHECKS.wardrobe_board.map(id => ({ id, result: 'PASS', evidence: `garment pixels inspected for ${id}` }))
  });
  assert.equal(assertAssetVisualAudit(wardrobe).decision, 'PASS');
  assert.throws(() => assertAssetVisualAudit({ ...wardrobe, checks: wardrobe.checks.slice(1) }), /missing/);
});

test('accepts a source-observed multi-prop set without pretending it is one prop in four views', () => {
  const propSet = audit({
    assetId: 'negative-prop-set-v1',
    assetType: 'story_prop_set_v1',
    observedIdentityCount: 1,
    checks: REQUIRED_VISUAL_CHECKS.story_prop_set_v1.map(id => ({
      id, result: 'PASS', evidence: `source pixels inspected for ${id}`
    }))
  });
  assert.equal(assertAssetVisualAudit(propSet).decision, 'PASS');
  assert.throws(() => assertAssetVisualAudit({ ...propSet, checks: propSet.checks.slice(1) }), /missing/);
});

function preservedSourceFixture() {
  const source = { id: 'source', type: 'reference_video', revision: 1, status: 'locked', sha256: 'b'.repeat(64) };
  const story = { id: 'story', type: 'story_plan', revision: 1, status: 'locked', sha256: 'c'.repeat(64) };
  const capability = { id: 'cap', type: 'capability_manifest', revision: 1, status: 'locked', sha256: 'd'.repeat(64), storyPlanId: story.id, storyPlanSha256: story.sha256, segmentIds: ['segment-002'] };
  const provenance = { kind: 'source_preservation', referenceVideoId: source.id, referenceVideoSha256: source.sha256,
    storyPlanId: story.id, storyPlanSha256: story.sha256, capabilityManifestId: capability.id,
    capabilityManifestSha256: capability.sha256, segmentId: 'segment-002', characterIds: ['woman', 'background-man'] };
  const evidence = audit({ assetType: 'character_product_state', mediaKind: 'video', segmentId: 'segment-002', sourcePreservation: provenance,
    observedIdentityCount: 2, checks: [{ id: 'asset_role_fidelity', result: 'PASS', evidence: 'Both source people retained in inspected frames.' }] });
  const asset = { id: evidence.assetId, type: 'segment_asset', assetType: evidence.assetType, mediaKind: 'video',
    segmentId: evidence.segmentId, revision: 1, sha256: evidence.assetSha256, visualAuditId: evidence.id, sourcePreservation: provenance };
  const state = { verifiedCapabilityManifestId: capability.id, artifacts: [source, story, capability, asset] };
  const capabilityManifest = { id: capability.id, shots: [{ segmentId: 'segment-002', characterIds: provenance.characterIds }] };
  return { evidence, asset, state, capabilityManifest };
}

test('source-preserved two-person video passes exact current provenance and pixel audit', () => {
  const { evidence, asset, state, capabilityManifest } = preservedSourceFixture();
  assert.equal(assertAssetVisualAudit(evidence, { state, capabilityManifest }), evidence);
  const locked = { ...evidence, type: 'asset_visual_audit', status: 'locked' };
  state.artifacts.push(locked);
  assert.equal(requireMatchingAssetVisualAudit(state, asset), locked);
  locked.observedIdentityCount = 1;
  assert.throws(() => requireMatchingAssetVisualAudit(state, asset), /stale/);
});

test('source exception rejects wrong count, missing binding, stale SHA, wrong segment cast, and image composites', () => {
  for (const mutate of [
    f => { f.evidence.observedIdentityCount = 1; },
    f => { delete f.evidence.sourcePreservation.referenceVideoId; },
    f => { f.evidence.sourcePreservation.referenceVideoSha256 = 'e'.repeat(64); },
    f => { f.evidence.mediaKind = 'image'; },
    f => { f.evidence.sourcePreservation.characterIds = ['woman', 'stranger']; },
    f => { f.state.artifacts[1].invalidatedByScopeRevisionId = 'new-direction'; },
    f => { f.evidence.checks[0].result = 'FAIL'; },
    f => { f.evidence.inspectionMode = 'metadata'; }
  ]) {
    const f = preservedSourceFixture(); mutate(f);
    assert.throws(() => assertAssetVisualAudit(f.evidence, f));
  }
  const f = preservedSourceFixture();
  assert.throws(() => assertAssetVisualAudit(f.evidence), /verified capability/);
  delete f.evidence.sourcePreservation;
  assert.throws(() => assertAssetVisualAudit(f.evidence), /exactly one/);
});

test('locked source audit cannot be reused after source provenance or current story changes', () => {
  for (const mutate of [
    f => { f.asset.sourcePreservation = { ...f.asset.sourcePreservation, characterIds: ['woman'] }; },
    f => { f.state.artifacts[0].sha256 = 'e'.repeat(64); },
    f => { f.state.artifacts.push({ ...f.state.artifacts[1], id: 'story-v2', revision: 2, sha256: 'e'.repeat(64) }); }
  ]) {
    const f = preservedSourceFixture();
    f.state.artifacts.push({ ...f.evidence, type: 'asset_visual_audit', status: 'locked' });
    mutate(f);
    assert.throws(() => requireMatchingAssetVisualAudit(f.state, f.asset));
  }
});

test('first-frame pixel profile requires one clean source-matched host without full-body audit substitution', () => {
  const frameAudit = audit({ assetType: 'first_frame_state', checks: REQUIRED_VISUAL_CHECKS.first_frame_state.map(id => ({ id, result: 'PASS', evidence: `pixels checked: ${id}` })) });
  assert.equal(assertAssetVisualAudit(frameAudit).decision, 'PASS');
  assert.throws(() => assertAssetVisualAudit({ ...frameAudit, observedIdentityCount: 2 }), /exactly one/);
  assert.throws(() => assertAssetVisualAudit({ ...frameAudit, checks: frameAudit.checks.filter(c => c.id !== 'camera_framing_match') }), /camera_framing_match/);
  assert.throws(() => assertAssetVisualAudit({ ...frameAudit, checks: audit().checks }), /single_host_clean_frame/);
  assert.throws(() => assertCharacterBoardDescriptor({ type: 'project_asset', assetType: 'first_frame_state', mediaKind: 'image', characterId: 'a,b', visualContractVersion: 1 }), /exactly one/);
});

test('eight-region identity-material board requires every appearance-only check and exact identity', () => {
  const profile = 'character_identity_material_board_v1';
  const value = audit({ assetType: profile, checks: REQUIRED_VISUAL_CHECKS[profile].map(id => ({ id, result: 'PASS', evidence: `independent pixels: ${id}` })) });
  assert.equal(assertAssetVisualAudit(value), value);
  assertCharacterBoardDescriptor({ type: 'project_asset', assetType: profile, characterId: 'emily', mediaKind: 'image', visualContractVersion: 1 });
  for (const check of value.checks) {
    assert.throws(() => assertAssetVisualAudit({ ...value, checks: value.checks.filter(c => c.id !== check.id) }), /missing/);
    assert.throws(() => assertAssetVisualAudit({ ...value, checks: value.checks.map(c => c.id === check.id ? { ...c, result: 'NA' } : c) }), /to PASS/);
  }
  assert.throws(() => assertAssetVisualAudit({ ...value, observedIdentityCount: 2 }), /exactly one/);
  assert.throws(() => assertAssetVisualAudit({ ...value, assetType: 'character_board' }), /front_face_closeup/);
  assert.throws(() => assertCharacterBoardDescriptor({ type: 'project_asset', assetType: profile, characterId: 'a', mediaKind: 'image', characterIds: ['a','b'], visualContractVersion: 1 }), /exactly one/);
});
