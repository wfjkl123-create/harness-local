import test from 'node:test';
import assert from 'node:assert/strict';
import { applyGenerationInputPolicy, excludeOffscreenStillInputs } from '../../src/services/generation-input-policy-service.js';
const audio = { id: 'original-audio', type: 'dialogue_audio_reference', sha256: 'a'.repeat(64), required: true };
const timing = { id: 'speech-clock', type: 'dialogue_audio_reference', required: true };
const plan = strategy => ({ strategy, generateAudio: true, enableSound: true,
  approvedSourceAudio: { artifactId: audio.id, sha256: audio.sha256 } });
for (const strategy of ['external_remux', 'preserve_source_audio_exact']) test(`${strategy} is forbidden and never routes source audio to a local final mux`, () => {
  assert.throws(() => applyGenerationInputPolicy([audio, timing], { audioExecutionPlan: plan(strategy) }), /该策略已被用户禁止/);
});
test('reference guided audio remains actualcontrol', () => {
  assert.equal(applyGenerationInputPolicy([audio], { audioExecutionPlan: plan('reference_guided') })[0], audio);
});
test('explicit no-upload artifact works even withoutaudio plan and withoutmanifestflag', () => {
  const result = applyGenerationInputPolicy([audio], { artifacts: [{ id: audio.id, generationInputAllowed: false }] });
  assert.equal(result[0].excludeFromGeneration, true);
  assert.equal(result[0].required, false);
});
test('contradictory reference-guided no-upload fails closed', () => {
  assert.throws(() => applyGenerationInputPolicy([audio], { artifacts: [{ id: audio.id, generationInputAllowed: false }], audioExecutionPlan: plan('reference_guided') }), /reference_guided/);
});
test('canonical prompttoken cannot reference excludedlocal audio', () => {
  assert.throws(() => applyGenerationInputPolicy([audio], { artifacts: [{ id: audio.id, generationInputAllowed: false }], promptText: `Use @素材[${audio.id}] as timing` }), /model prompt cannot reference/);
});

const stillManifest = () => ({items:[{id:'young',type:'character_reference_three_panel',status:'locked'},{id:'product',type:'product_reference',status:'locked'},{id:'scene',type:'scene_multiview',status:'locked'}]});
const originalScope = {referenceRoleStatus:'inspiration',promptText:'妈妈独自出现在近景，外婆画外。'};
test('offscreen still exclusion is local, preserves manifest and survives input policy', () => {
 const manifest=stillManifest(), before=structuredClone(manifest);
 const result=excludeOffscreenStillInputs(manifest,['young','product'],originalScope);
 assert.deepEqual(manifest,before);
 assert.equal(result.items[0].excludeFromGeneration,true);
 assert.equal(result.items[1].excludeFromGeneration,true);
 assert.equal(result.items[2].excludeFromGeneration,undefined);
 assert.match(applyGenerationInputPolicy(result.items)[0].excludeFromGenerationReason,/current-segment offscreen/);
 assert.equal(applyGenerationInputPolicy(manifest.items)[0].excludeFromGeneration,undefined);
});
test('offscreen exclusions reject unknown IDs and still-referenced media', () => {
 assert.throws(()=>excludeOffscreenStillInputs(stillManifest(),['missing'],originalScope),/unknown/);
 assert.throws(()=>excludeOffscreenStillInputs(stillManifest(),['young'],{...originalScope,promptText:'@素材[young]'}),/still references/);
});
test('offscreen exclusions cannot drop source controls or required authority', () => {
 assert.throws(()=>excludeOffscreenStillInputs({items:[{id:'source',type:'source_video_reference',mediaKind:'video'}]},['source'],originalScope),/authority/);
 assert.throws(()=>excludeOffscreenStillInputs(stillManifest(),['young'],{...originalScope,referenceRoleStatus:'authority'}),/restricted/);
 assert.throws(()=>excludeOffscreenStillInputs(stillManifest(),['young'],{...originalScope,requiredBindings:{identity:{id:'young'}}}),/required authority/);
});
