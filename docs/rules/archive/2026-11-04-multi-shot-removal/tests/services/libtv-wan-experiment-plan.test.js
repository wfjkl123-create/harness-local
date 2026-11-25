import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLibTvVideoPlan } from '../../src/services/libtv-video-generation-service.js';

function fixture() {
  const projectUuid='a'.repeat(32);
  const fingerprint={sha256:'b'.repeat(64),generationContract:{provider:'libtv',transport:'official_cli',projectUuid,
    nodeName:'wan-experiment',model:'Wan 3.0',modeType:'mixed2video',request:{duration:4,ratio:'9:16',resolution:'480P',extendPrompt:0,enableSound:true,count:1}},
    executionControlContract:{version:1,plannedShotCount:6,generatedUnitShotCount:6,
      executionUnitStrategy:'user_authorized_reference_multi_shot',requiresIndependentShotControl:false,
      platformCapability:{surface:'libtv',profileId:'wanx3.0',parameter:'multi_shots',exposed:false,enabled:false,evidence:'live schema absent'},
      userAuthorization:{artifactPath:'planning/current-human-consent.json',sha256:'c'.repeat(64),segmentId:'wan-experiment',controlRoute:'reference_images_plus_prompt_timecodes'}}};
  const input={prompt:'@图1 garment, @图2 person, @图3 scene, @图4 scene, @图5 six colors; one experiment',duration:4,ratio:'9:16',resolution:'480p',generateAudio:true,
    imageInputs:['/safe/p/1.png','/safe/p/2.png','/safe/p/3.png','/safe/p/4.png','/safe/p/5.png'],videoInputs:[],audioInputs:[]};
  return {fingerprint,input,options:{projectUuid,nodeName:'wan-experiment',model:'Wan 3.0',inspect:async()=>({fingerprint,input})}};
}
test('explicit Wan six-shot image experiment creates a 480P plan without pretending to expose multi_shots or running it',async()=>{
  const f=fixture();const plan=await buildLibTvVideoPlan('/safe/p','wan-experiment',f.options);
  assert.ok(plan.createCommand.includes('resolution=480P'));assert.ok(plan.createCommand.includes('extendPrompt=0'));
  assert.equal(plan.createCommand.includes('--run'),false);assert.equal(plan.createCommand.some(x=>x.includes('multi_shots=')),false);
  assert.equal(plan.mediaUploads.length,5);assert.equal(plan.fingerprint.executionControlContract.requiresIndependentShotControl,false);
});
test('Wan multi-shot without explicit consent or with video-route consent remains blocked',async()=>{
  for(const mutate of [c=>delete c.userAuthorization,c=>c.userAuthorization.controlRoute='reference_video_cuts_plus_prompt_timecodes',c=>c.requiresIndependentShotControl=true]){
    const f=fixture();mutate(f.fingerprint.executionControlContract);
    await assert.rejects(buildLibTvVideoPlan('/safe/p','wan-experiment',f.options),/authorization|userAuthorization|independent shot control/);
  }
});
test('experimental consent cannot enable unsupported Wan multi_shots or automatic expansion',async()=>{
  for(const mutate of [r=>r.multi_shots=true,r=>r.extendPrompt=1]){
    const f=fixture();mutate(f.fingerprint.generationContract.request);
    await assert.rejects(buildLibTvVideoPlan('/safe/p','wan-experiment',f.options),/unsupported or unbound/);
  }
});
