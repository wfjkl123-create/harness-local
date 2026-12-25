import '../helpers/clean-temp.js';
import { createHash } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runImagePromptPlan } from '../../src/commands/image-prompt-plan.js';
import { compileDirectorEvents } from '../../src/domain/director-asset-planning.js';
import { storyPlanSegmentationFingerprint } from '../../src/domain/story-plan.js';
import { buildImagePromptPlan } from '../../src/services/image-profile-router-service.js';
import { buildAssetGenerationPlan } from '../../src/commands/generate-assets.js';
import { executeParallelImageTaskPlan } from '../../src/services/image-task-dispatcher-service.js';
import { validCharacterIr, verifiedModelProfile, visualStyleContract } from '../helpers/image-prompt-fixture.js';

function seriesInput() {
  return { id: 'series-v1', projectId: 'project-001', characterBoards: [],
    visualStyleContract: visualStyleContract(),
    promptIrs: [validCharacterIr({ atomicAssetId: 'master' }), validCharacterIr({ id: 'ir-variant', atomicAssetId: 'variant' })],
    seriesExpansion: [{ masterAssetId: 'master', derivedAssetIds: ['variant'] }] };
}

test('director event projection preserves causal and dialogue facts without inventing unstated triggers', () => {
  const plan = { characters: [{ characterId: 'a', objective: '让同伴看见变化' }], shotPlanning: { mode: 'shotlist', shots: [{
    shotId: 'S1', subjectAction: '抬起布料给同伴看', purpose: '变化被发现', startState: '布料在桌面', endState: '同伴伸手触摸',
    characterIds: ['a'], directorIntent: { signals: { hasDialogue: true } },
    interactionPlan: { trigger: '同伴问是否真的柔软', partnerCharacter: 'b', partnerReaction: '伸手触摸布料' }
  }] } };
  const [event] = compileDirectorEvents(plan);
  assert.equal(event.speakingTo, 'b');
  assert.equal(event.trigger, '同伴问是否真的柔软');
  assert.equal(event.characterIntent[0].objective, '让同伴看见变化');
  delete plan.shotPlanning.shots[0].interactionPlan;
  assert.equal(compileDirectorEvents(plan)[0].trigger, null);
  assert.ok(compileDirectorEvents(plan)[0].unresolved.includes('dialogue_target_and_reaction'));
  const fingerprint = storyPlanSegmentationFingerprint(plan);
  assert.equal(storyPlanSegmentationFingerprint({ ...plan, directorEvents: [{ invented: true }] }), fingerprint);
  plan.shotPlanning.shots[0].subjectAction = '同伴转身离开';
  assert.notEqual(storyPlanSegmentationFingerprint(plan), fingerprint);
});

test('real prompt plan dispatch prepares only master before review; independent single image stays direct', async () => {
  const plan = buildImagePromptPlan(seriesInput(), verifiedModelProfile());
  assert.deepEqual(plan.requests.map(r => r.atomicAssetId), ['master']);
  assert.equal(plan.deferredSeriesRequests[0].atomicAssetId, 'variant');
  assert.equal(plan.completionClaim, 'partial_series_preparation_not_asset_batch_complete');
  const called = [];
  await executeParallelImageTaskPlan(plan.dispatch, { worker: async t => called.push(t.request.atomicAssetId) });
  assert.deepEqual(called, ['master']);
  const single = buildImagePromptPlan({ ...seriesInput(), seriesExpansion: [], promptIrs: [validCharacterIr()] }, verifiedModelProfile());
  assert.equal(single.requests.length, 1);
  assert.equal(single.dispatch.waves.length, 1);
  const request = single.requests[0];
  assert.match(request.prompt, /VISIBLE ACCEPTANCE CHECKS/);
  assert.equal(request.assetPreparation.shotUse, seriesInput().promptIrs[0].purpose);
  assert.equal(request.assetPreparation.acceptanceScope, 'declared_shot_use_and_framing_only');
  assert.deepEqual(request.assetPreparation.acceptanceChecks, validCharacterIr().acceptanceChecks);
  assert.ok(!request.assetPreparation.acceptanceChecks.some(c => /shoes|hook|挂钩/.test(c)));
});

test('series expansion reuses reviewed master and rejects stale or missing actual media binding', () => {
  const input = seriesInput();
  const master = { id: 'master', path: 'assets/master.png', sha256: 'a'.repeat(64) };
  assert.throws(() => buildImagePromptPlan(input, verifiedModelProfile(), { verifiedMasterAssets: [master] }), /exact reviewed master/);
  input.promptIrs[1] = validCharacterIr({ id: 'ir-variant', atomicAssetId: 'variant', operation: 'edit',
    inputBindings: [{ artifactId: 'master', tag: 'Image1', path: master.path, sha256: master.sha256,
      primaryRole: 'identity only', subjectSelector: 'single adult woman', transfer: ['identity'], ignore: ['camera'] }],
    preserve: ['identity and wardrobe'] });
  const plan = buildImagePromptPlan(input, verifiedModelProfile(), { verifiedMasterAssets: [master] });
  assert.deepEqual(plan.requests.map(r => r.atomicAssetId), ['variant']);
  assert.deepEqual(plan.reusedMasterAssetIds, ['master']);
  assert.equal(plan.requests[0].assetPreparation.inputs[0].sha256, master.sha256);
  input.promptIrs[1].inputBindings[0].sha256 = 'b'.repeat(64);
  assert.throws(() => buildImagePromptPlan(input, verifiedModelProfile(), { verifiedMasterAssets: [master] }), /exact reviewed master/);
});

test('generation entry consumes local preserve instructions, selects exact inputs and blocks absent masters', async () => {
  const root = await mkdtemp(join(tmpdir(), 'image-edit-contract-'));
  await mkdir(join(root, 'prompts'));
  await writeFile(join(root, 'prompts', 'variant.txt'), 'Change only the fabric color to blue.');
  const source = id => ({ id, type: 'product_reference', scope: 'project', status: 'locked', path: `assets/${id}.png`,
    sha256: 'a'.repeat(64), responsibility: 'garment structure', mustNotControl: ['background'] });
  const target = { id: 'variant', type: 'storyboard', scope: 'segment', status: 'awaiting_review',
    responsibility: 'color only', shotUse: 'medium product view', inputAssetIds: ['master'],
    editScope: { change: 'blue fabric only' }, preserve: ['logo, seams, silhouette and background'], seriesMasterAssetId: 'master' };
  const manifest = { id: 'manifest', segmentId: 'segment-001', status: 'locked', lockedByReviewId: 'review-1', items: [source('master'), source('unrelated'), target] };
  const generationPlan = buildAssetGenerationPlan(manifest, { root });
  assert.equal(generationPlan.uploadCommands.length, 1);
  assert.ok(generationPlan.uploadCommands[0].includes('master-input'));
  const [asset] = generationPlan.assets;
  assert.deepEqual(asset.inputPaths, [join(root, 'assets/master.png')]);
  assert.ok(asset.commands.find(c => c.includes('--left')).includes('master-input'));
  assert.ok(!asset.commands.find(c => c.includes('--left')).includes('unrelated-input'));
  const create = asset.commands.find(c => c.includes('create'));
  assert.match(create[create.indexOf('--prompt') + 1], /PRESERVE\nlogo, seams, silhouette and background/);
  delete target.preserve;
  assert.throws(() => buildAssetGenerationPlan(manifest, { root }), /explicit change, preserve/);
  target.preserve = ['logo']; target.seriesMasterAssetId = 'absent';
  assert.throws(() => buildAssetGenerationPlan(manifest, { root }), /existing reviewed locked master/);
});


test('image-prompt-plan command persists only actionable master requests without invoking generation', async () => {
  const root = await mkdtemp(join(tmpdir(), 'series-prompt-entry-'));
  await mkdir(join(root, 'inputs'));
  await writeFile(join(root, 'inputs/plan.json'), JSON.stringify(seriesInput()));
  await writeFile(join(root, 'inputs/model.json'), JSON.stringify(verifiedModelProfile()));
  const result = await runImagePromptPlan(['--project', root, '--input', 'inputs/plan.json', '--model-profile', 'inputs/model.json']);
  assert.deepEqual(result.requests.map(r => r.atomicAssetId), ['master']);
  assert.equal(result.deferredSeriesRequests.length, 1);
  assert.ok(result.requests.every(r => r.status === 'PREPARED' && r.assetPreparation.completionClaim === 'prompt_prepared_not_image_accepted'));
});


test('director projection leaves historical segmentation fingerprints byte-compatible with the old algorithm', () => {
  const plan = { characters: [], shotPlanning: { mode: 'shotlist', shots: [] }, projectId: 'old-project' };
  const legacyFingerprint = value => {
    const old = structuredClone(value);
    for (const key of ['segmentationCandidate', 'kind', 'status', 'creativeBriefSha256', 'targetDurationSec', 'creativeDecision']) delete old[key];
    return createHash('sha256').update(JSON.stringify(old)).digest('hex');
  };
  const oldHash = legacyFingerprint(plan);
  assert.equal(storyPlanSegmentationFingerprint(plan), oldHash);
  assert.equal(storyPlanSegmentationFingerprint({ ...plan, directorEvents: [{ event: 'untrusted projection' }] }), oldHash);
  assert.notEqual(storyPlanSegmentationFingerprint({ ...plan, shotPlanning: { mode: 'shotlist', shots: [{ subjectAction: 'a new action' }] } }), oldHash);
});
