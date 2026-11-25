import test from 'node:test';
import assert from 'node:assert/strict';
import { buildImagePromptPlan } from '../../src/services/image-profile-router-service.js';
import { characterBoardInput, verifiedModelProfile, visualStyleContract } from '../helpers/image-prompt-fixture.js';

function fixture() {
  const manifest = { id: 'cap', storyPlanId: 'story', storyPlanSha256: 'a'.repeat(64), shots: [{ shotId: 'S1', characterIds: ['character-a'], sceneId: 'scene-a' }], projectRequiredAssets: [], requiredAssetsBySegment: {} };
  const board = { ...characterBoardInput(), coveragePlan: { kind: 'character_shot_coverage_v1', characterId: 'character-a', requiredProfileIds: ['character_front_face_closeup_v1'] } };
  const requirement = { id: 'need-face', shotIds: ['S1'], subjectId: 'character-a', profileId: 'character_front_face_closeup_v1', viewOrState: 'front face', responsibility: 'identity', reason: 'S1 close-up shows eyes and face', disposition: 'generate', atomicAssetId: `${board.assetId}-front-face-v1` };
  const input = { id: 'minimal-assets', projectId: 'project-001', capabilityManifestId: 'cap', planScope: 'project_only', visualStyleContract: visualStyleContract(), characterBoards: [board], promptIrs: [], shotAssetNeeds: { kind: 'shot_asset_needs_v1', storyPlanId: 'story', storyPlanSha256: manifest.storyPlanSha256, requirements: [requirement] } };
  return { manifest, input, requirement };
}
function build(f, extra = {}) { return buildImagePromptPlan(f.input, verifiedModelProfile(), { capabilityManifest: f.manifest, ...extra }); }

test('minimum character coverage prepares only the shot-needed face and binds reasons to plan fingerprint', () => {
  const f = fixture(), plan = build(f);
  assert.equal(plan.requests.length, 1);
  assert.equal(plan.requests[0].profileId, 'character_front_face_closeup_v1');
  assert.deepEqual(plan.shotAssetNeeds, f.input.shotAssetNeeds);
  f.requirement.reason = 'Changed shot need';
  assert.notEqual(build(f).planFingerprint, plan.planFingerprint);
});
for (const [name, mutate, match] of [
  ['unknown shot', f => f.requirement.shotIds = ['invented'], /actual unique routed shot/],
  ['stale story SHA', f => f.input.shotAssetNeeds.storyPlanSha256 = 'b'.repeat(64), /verified capability story/],
  ['unneeded board views', f => delete f.input.characterBoards[0].coveragePlan, /every generated image/],
  ['missing rationale', f => f.requirement.reason = '', /reason must be non-empty/],
  ['photography role', f => f.requirement.responsibility = 'photography', /photography belongs to the shot/],
  ['duplicate need ID', f => f.input.shotAssetNeeds.requirements.push({ ...f.requirement }), /duplicate shot asset need/],
  ['conflicting view reuse', f => f.input.shotAssetNeeds.requirements.push({ ...f.requirement, id: 'duplicate-view', disposition: 'reuse', atomicAssetId: undefined, assetId: 'accepted', sha256: 'c'.repeat(64) }), /duplicates a view\/state/],
  ['absent actor', f => f.manifest.shots[0].characterIds = ['actor-b'], /absent from routed shot/],
  ['null requirement', f => f.input.shotAssetNeeds.requirements[0] = null, /requirement must be an object/],
  ['wrong generated profile', f => f.requirement.profileId = 'character_full_body_back_v1', /does not match/]
]) test(`shot assets reject ${name}`, () => { const f = fixture(); mutate(f); assert.throws(() => build(f), match); });

test('reuse-only coverage needs no new images and still preserves required-asset governance', () => {
  const f = fixture();
  f.input.characterBoards = [];
  Object.assign(f.requirement, { disposition: 'reuse', assetId: 'accepted', sha256: 'c'.repeat(64) });
  delete f.requirement.atomicAssetId;
  const reusableAssets = [{ id: 'accepted', characterId: 'character-a', assetType: 'character_front_face_closeup_v1', status: 'locked', sha256: f.requirement.sha256 }];
  const plan = build(f, { reusableAssets });
  assert.equal(plan.requests.length, 0);
  assert.equal(plan.dispatch.taskCount, 0);
  f.manifest.projectRequiredAssets = ['scene_multiview'];
  assert.throws(() => build(f, { reusableAssets }), /missing director-required project assets/);
});

test('reused front view and generated missing side view may share the profile', () => {
  const f = fixture();
  f.input.shotAssetNeeds.requirements.push({ ...f.requirement, id: 'accepted-other-angle', viewOrState: 'side face', disposition: 'reuse', atomicAssetId: undefined, assetId: 'accepted', sha256: 'c'.repeat(64) });
  const reusableAssets = [{ id: 'accepted', characterId: 'character-a', profileId: f.requirement.profileId, status: 'locked', sha256: 'c'.repeat(64) }];
  assert.equal(build(f, { reusableAssets }).requests.length, 1);
  reusableAssets[0].sha256 = 'd'.repeat(64);
  assert.throws(() => build(f, { reusableAssets }), /current locked exact-SHA/);
});

for (const [name, owner, pattern] of [
  ['wrong actor', { characterId: 'actor-b' }, /subject ownership mismatch/],
  ['missing owner', {}, /missing recorded subject ownership/],
  ['ambiguous owner', { characterId: 'character-a', subjectId: 'actor-b' }, /ownership is ambiguous/]
]) test(`exact-SHA reuse rejects ${name}`, () => {
  const f = fixture(); f.input.characterBoards = [];
  Object.assign(f.requirement, { disposition: 'reuse', assetId: 'accepted', sha256: 'c'.repeat(64) }); delete f.requirement.atomicAssetId;
  assert.throws(() => build(f, { reusableAssets: [{ id: 'accepted', profileId: f.requirement.profileId, status: 'locked', sha256: f.requirement.sha256, ...owner }] }), pattern);
});

for (const [responsibility, ownerField, subjectId, shotField, declared] of [
  ['story_state', 'productId', 'product-a', 'productIds', ['product-a']],
  ['story_state', 'propId', 'prop-a', 'propIds', ['prop-a']],
  ['scene_geometry', 'sceneId', 'scene-a', 'sceneId', 'scene-a']
]) test(`${responsibility} uses recorded ${ownerField} and checks declared shot ownership`, () => {
  const f = fixture(); f.input.characterBoards = [];
  Object.assign(f.requirement, { disposition: 'reuse', subjectId, responsibility, assetId: 'accepted', sha256: 'c'.repeat(64) }); delete f.requirement.atomicAssetId;
  f.manifest.shots[0][shotField] = declared;
  const reusableAssets = [{ id: 'accepted', profileId: f.requirement.profileId, status: 'locked', sha256: f.requirement.sha256, subjectContract: { [ownerField]: subjectId } }];
  assert.equal(build(f, { reusableAssets }).requests.length, 0);
  f.manifest.shots[0][shotField] = Array.isArray(declared) ? ['different'] : 'different';
  assert.throws(() => build(f, { reusableAssets }), /absent from routed shot/);
});
