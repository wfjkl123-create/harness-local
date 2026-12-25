import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {compileWan3StoryExecution,inspectWan3StoryDraft,inspectWan3StoryExecutionPackage,inspectWan3StoryAuditEvidence} from '../../src/services/wan3-story-execution-service.js';
const sha=s=>createHash('sha256').update(s).digest('hex');
async function fixture(t){
 const root=await mkdtemp(join(tmpdir(),'wan-story-')); t.after(()=>rm(root,{recursive:true,force:true}));
 await mkdir(join(root,'reviews'));await mkdir(join(root,'brief'));
 const artifacts=[];
 const put=async(path,value)=>{const bytes=typeof value==='string'?value:JSON.stringify(value);await writeFile(join(root,path),bytes);return {path,sha256:sha(bytes)};};
 const lock=async(id,type,path,value,extra={})=>{const ref=await put(path,value);const reviewId='review-'+id;const a={id,type,...ref,status:'locked',lockedByReviewId:reviewId,...extra};artifacts.push(a);await put('reviews/'+reviewId+'.json',{actor:'human',decision:'approved',artifactId:id,artifactSha256:ref.sha256});return a;};
 const image=await lock('hook2-front-no-mic-v3','first_frame_state','image.bin','fixture image');
 const audio=await lock('whitehair-voice-reference-v1','audio_reference','audio.bin','fixture audio');
 const prompt=await put('source.txt',await readFile(new URL('../fixtures/wan3-story/source.txt',import.meta.url),'utf8'));
 const mediaBinding=await put('binding.json',{images:[{assetId:image.id,path:image.path,sha256:image.sha256,status:'locked'}],videos:[],audios:[{assetId:audio.id,path:audio.path,sha256:audio.sha256,status:'locked',durationSec:3.72}]});
 await lock('story','story_plan','story.json',{generationUnits:[{id:'H2-A',cameraCount:1,durationSec:14,aspectRatio:'9:16',resolution:'480p'}]});
 await lock('old','execution_package','old.json',{segmentId:'H2-A',duration:14,ratio:'9:16',resolution:'480p',generateAudio:true,executionControlContract:{generatedUnitShotCount:1},compiledFrom:{prompt,mediaBinding},responsibilityMap:{[image.id]:{controls:['visual'],mustNotControl:['voice']},[audio.id]:{controls:['voice'],mustNotControl:['words']}}},{segmentId:'H2-A'});
 const capabilityEvidence=await put('capability.json',{modelKey:'wanx3.0',modality:'video',schema:{properties:{resolution:{enum:['480P']},modeType:{items:{frames2video:[1,2],mixed2video:[1,15]}},duration:{min:2,max:30}}}});
 const state={projectId:'test-wan',artifacts};await put('project-state.json',state);
 await put('brief/operation-spec.json',{inputConstraints:{heldSegmentIds:['H2-A']}});
 return {root,put,state,recipe:{segmentId:'H2-A',storyArtifactId:'story',sourcePackageArtifactId:'old',prompt,mediaBinding,capabilityEvidence}};
}
test('truthful locked generationUnit compiles first-only audio without legacy segments; remains held',async t=>{const f=await fixture(t);const p=await compileWan3StoryExecution(f.root,f.recipe);assert.equal(p.kind,'wan3_story_execution_package');assert.equal(p.frameControlContract.voiceReferenceEffectVerified,false);assert.equal(p.inputMode,'frames2video');assert.equal((await inspectWan3StoryDraft(f.root,p)).scopeHeld,true);await assert.rejects(inspectWan3StoryExecutionPackage(f.root,'H2-A',{libtvProjectUuid:'a'.repeat(32),nodeName:'H2-A'}),/segment_input_preparation_held/);});
test('changed prompt with recomputed candidate SHA cannot alter approved dialogue',async t=>{const f=await fixture(t);f.recipe.prompt=await f.put('changed.txt',(await readFile(join(f.root,'source.txt'),'utf8')).replace('越老','年轻'));await assert.rejects(compileWan3StoryExecution(f.root,f.recipe),/byte-identical/);});
test('missing generation unit cannot be inferred from old package',async t=>{const f=await fixture(t);f.recipe.segmentId='H3-A';await assert.rejects(compileWan3StoryExecution(f.root,f.recipe),/exact story generation unit/);});
test('tampered locked media is rejected',async t=>{const f=await fixture(t);await f.put('image.bin','changed image');await assert.rejects(compileWan3StoryExecution(f.root,f.recipe),/checksum changed/);});
test('fabricated lock without matching review is rejected',async t=>{const f=await fixture(t);await f.put('reviews/review-story.json',{actor:'human',decision:'approved',artifactId:'story',artifactSha256:'0'.repeat(64)});await assert.rejects(compileWan3StoryExecution(f.root,f.recipe),/review checksum/);});
test('editing compiled Wan frame contract is rejected on replay',async t=>{const f=await fixture(t);const p=await compileWan3StoryExecution(f.root,f.recipe);p.frameControlContract.voiceReferenceEffectVerified=true;await assert.rejects(inspectWan3StoryDraft(f.root,p),/deterministic compilation/);});

test('wrong model schema cannot certify Wan capability',async t=>{const f=await fixture(t);f.recipe.capabilityEvidence=await f.put('wrong.json',{modelKey:'other'});await assert.rejects(compileWan3StoryExecution(f.root,f.recipe),/exact Wan/);});

test('fractional duration cannot use Wan step-one control even when story and old package agree',async t=>{
 const f=await fixture(t);
 for(const id of ['story','old']){const a=f.state.artifacts.find(x=>x.id===id);const v=JSON.parse(await readFile(join(f.root,a.path),'utf8'));if(id==='story')v.generationUnits[0].durationSec=14.5;else v.duration=14.5;const ref=await f.put(a.path,v);a.sha256=ref.sha256;await f.put('reviews/review-'+id+'.json',{actor:'human',decision:'approved',artifactId:id,artifactSha256:ref.sha256});}
 await f.put('project-state.json',f.state);
 await assert.rejects(compileWan3StoryExecution(f.root,f.recipe),/unsupported Wan parameters/);
});
for(const target of ['story','hook2-front-no-mic-v3'])test(`superseded ${target} cannot remain active authority`,async t=>{const f=await fixture(t);f.state.artifacts.find(a=>a.id===target).supersededByArtifactId='new';await f.put('project-state.json',f.state);await assert.rejects(compileWan3StoryExecution(f.root,f.recipe),/invalid locked|media authority/);});
test('historical locked source package remains provenance after successor selection',async t=>{const f=await fixture(t);f.state.artifacts.find(a=>a.id==='old').supersededByArtifactId='new';await f.put('project-state.json',f.state);const p=await compileWan3StoryExecution(f.root,f.recipe);assert.equal(p.compiledFrom.sourcePackage.id,'old');});


test('explicit mixed references preserve approved source and SHA bindings without claiming frame control',async t=>{
 const f=await fixture(t);f.recipe.modeType='mixed2video';
 const p=await compileWan3StoryExecution(f.root,f.recipe);
 assert.equal(p.modeType,'mixed2video');assert.equal(p.inputMode,'mixed2video');
 assert.equal(p.frameControlContract,undefined);
 assert.equal(p.imageInputs.length,1);assert.equal(p.audioInputs.length,1);
 assert.equal(p.imageInputs[0].id,'hook2-front-no-mic-v3');
 assert.equal(p.audioInputs[0].id,'whitehair-voice-reference-v1');
 assert.equal((await inspectWan3StoryDraft(f.root,p)).scopeHeld,true);
 p.modeType='frames2video';await assert.rejects(inspectWan3StoryDraft(f.root,p),/deterministic compilation/);
});
test('mixed mode cannot be certified by frames-only capability evidence',async t=>{
 const f=await fixture(t);f.recipe.modeType='mixed2video';
 const c=JSON.parse(await readFile(join(f.root,'capability.json'),'utf8'));delete c.schema.properties.modeType.items.mixed2video;
 f.recipe.capabilityEvidence=await f.put('frames-only.json',c);
 await assert.rejects(compileWan3StoryExecution(f.root,f.recipe),/selected-mode/);
});
test('unknown requested mode never silently falls back to frames',async t=>{
 const f=await fixture(t);f.recipe.modeType='automatic';
 await assert.rejects(compileWan3StoryExecution(f.root,f.recipe),/unsupported explicit Wan story mode/);
});


test('mixed audit fingerprint survives JSON persistence without undefined frame contract',async t=>{
 const f=await fixture(t);f.recipe.modeType='mixed2video';f.recipe.executionPromptPath='execution.txt';
 const pkg=await compileWan3StoryExecution(f.root,f.recipe);await f.put('execution.txt',pkg.executionPrompt);
 const ref=await f.put('mixed.json',pkg);
 f.state.artifacts.push({id:'mixed',type:'execution_package',segmentId:'H2-A',...ref,status:'locked',lockedByReviewId:'review-mixed'});
 await f.put('reviews/review-mixed.json',{actor:'human',decision:'approved',artifactId:'mixed',artifactSha256:ref.sha256});
 await f.put('project-state.json',f.state);
 await f.put('brief/operation-spec.json',{schemaVersion:1,projectId:'test-wan',revision:1,mode:'production',purpose:'isolated persistence check',allowedChanges:[],invariants:[],parameters:{resolution:'480p'},references:[],source:{path:'source.txt',reason:'fixture'},executionScope:{executionPackageArtifactId:'mixed'}});
 const {fingerprint}=await inspectWan3StoryAuditEvidence(f.root,'H2-A',{libtvProjectUuid:'a'.repeat(32),nodeName:'H2-A'});
 assert.equal(Object.hasOwn(fingerprint,'frameControlContract'),false);
 assert.equal(Object.hasOwn(fingerprint.generationContract,'frameControlContract'),false);
 assert.deepEqual(fingerprint,JSON.parse(JSON.stringify(fingerprint)));
});

test('mixed continuation binds distinct locked canonical and handoff images plus voice, but frames refuses',async t=>{
 const f=await fixture(t);f.recipe.modeType='mixed2video';
 const ref=await f.put('handoff.bin','distinct accepted handoff');
 f.state.artifacts.push({id:'handoff',type:'first_frame_state',...ref,status:'locked',lockedByReviewId:'review-handoff'});
 await f.put('reviews/review-handoff.json',{actor:'human',decision:'approved',artifactId:'handoff',artifactSha256:ref.sha256});
 const prompt=await f.put('source-new.txt',(await readFile(join(f.root,'source.txt'),'utf8'))+'\n@素材[handoff]提供当前姿态和手势。');
 const b=JSON.parse(await readFile(join(f.root,'binding.json'),'utf8'));b.images.push({assetId:'handoff',...ref,status:'locked'});
 const mediaBinding=await f.put('binding-new.json',b);
 const a=f.state.artifacts.find(x=>x.id==='old');const old=JSON.parse(await readFile(join(f.root,a.path),'utf8'));
 old.compiledFrom={prompt,mediaBinding};old.responsibilityMap.handoff={controls:['pose'],mustNotControl:['identity']};
 a.sha256=(await f.put(a.path,old)).sha256;await f.put('reviews/review-old.json',{actor:'human',decision:'approved',artifactId:'old',artifactSha256:a.sha256});
 await f.put('project-state.json',f.state);Object.assign(f.recipe,{prompt,mediaBinding});
 const p=await compileWan3StoryExecution(f.root,f.recipe);assert.equal(p.imageInputs.length,2);assert.equal(p.audioInputs[0].id,'whitehair-voice-reference-v1');assert.equal(p.frameControlContract,undefined);
 f.recipe.modeType='frames2video';await assert.rejects(compileWan3StoryExecution(f.root,f.recipe),/one or two mixed images/);
 f.recipe.modeType='mixed2video';const c=JSON.parse(await readFile(join(f.root,'capability.json'),'utf8'));c.schema.properties.modeType.items.mixed2video=[1,2];f.recipe.capabilityEvidence=await f.put('limit-two.json',c);
 await assert.rejects(compileWan3StoryExecution(f.root,f.recipe),/selected-mode/);
});
