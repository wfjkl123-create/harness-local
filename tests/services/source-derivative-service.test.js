import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile, symlink, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createSourceDerivative, verifySourceDerivative, sourceDerivativeManifestItem, registerExistingSourceAudioDerivative } from '../../src/services/source-derivative-service.js';
import { currentArtifactsOf } from '../../src/domain/current-artifact.js';
import { compileProjectAssetManifest } from '../../src/commands/assets.js';
import { materializeApprovedAssetManifest } from '../../src/services/asset-manifest-materialization-service.js';
import { verifyAssetManifestEvidence } from '../../src/services/asset-manifest-evidence-service.js';
import { readJson, writeJsonAtomic as write } from '../../src/storage/json-store.js';
import { sha256File } from '../../src/storage/checksum.js';
import { buildSourceFactAnalysis } from '../../src/domain/source-fact-analysis.js';
import { resolveReferenceWorkflow } from '../../src/domain/reference-workflow.js';
import { NO_SYMLINK } from '../helpers/platform.js';
const exec=promisify(execFile);
async function fixture(t) {
 const root=await mkdtemp(join(tmpdir(),'source-derivative-test-'));t.after(()=>rm(root,{recursive:true,force:true}));await mkdir(join(root,'refs'),{recursive:true});
 await exec('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=size=64x64:rate=25:duration=1','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=1','-c:v','libx264','-qp','0','-c:a','aac','-shortest',join(root,'refs/source.mp4')]);
 const state={projectId:'derivative-test',workflowVersion:2,phase:'assets',activeSegmentId:null,blockedReason:null,artifacts:[],updatedAt:new Date().toISOString(),directionRevision:{id:'direction-revision-1',revision:1,status:'confirmed',routeFingerprint:'test',reason:'test fixture',updatedAt:new Date().toISOString(),invalidatedArtifactIds:[]}};
 async function add(id,type,path,body,extra={}) {if(body!==null)await write(join(root,path),body);const a={id,type,revision:1,status:'locked',path,sha256:await sha256File(join(root,path)),lockedByReviewId:`review-${id}`,...extra};state.artifacts.push(a);await write(join(root,'reviews',`${a.lockedByReviewId}.json`),{id:a.lockedByReviewId,actor:'human',decision:'approved',artifactId:id,artifactSha256:a.sha256});return a;}
 await add('source','reference_video','refs/source.mp4',null);
 await add('story','story_plan','refs/story.json',{creativeDecision:{referenceWorkflow:{referenceIntent:'source_modification'}},sourceFactContract:{sourceVideoIds:['source'],sourceRange:{startSec:0,endSec:1}},shotPlanning:{shots:[{segmentId:'segment-001',startSec:0.2,endSec:0.6}]}});
 await add('segmentation','segmentation','refs/segmentation.json',{segments:[{id:'segment-001',previousSegmentId:null,nextSegmentId:null,lockedByReviewId:'review-segmentation',duration:0.4,projectAssetIds:['image0','image1','image2'],segmentAssetRequirements:[],continuityStrategy:'canonical_open',status:'locked',startState:{at:0.2},endState:{at:0.6},sourceFrameRange:{startFrameInclusive:5,endFrameExclusive:15}}]});
 const images=[];for(let i=0;i<3;i++){await writeFile(join(root,`refs/image${i}.png`),`test image ${i}`);images.push(await add(`image${i}`,'project_asset',`refs/image${i}.png`,null,{assetType:'product_reference'}));}
 await write(join(root,'project-state.json'),state);return {root,state,images};
}
const input=(kind,id=kind)=>({id,mediaKind:kind,sourceArtifactId:'source',segmentId:'segment-001',trim:{start:0.2,end:0.6,startFrame:5,endFrame:15,fps:25}});
test('true video and PCM audio derive, verify, and bridge with three human-approved images without fake approvals',async t=>{
 const {root,images}=await fixture(t);const video=await createSourceDerivative(root,input('video'));const audio=await createSourceDerivative(root,input('audio'));assert.equal(video.type,'reference_video');assert.equal(audio.type,'segment_asset');assert.equal(audio.mediaKind,'audio');const state=await readJson(join(root,'project-state.json'));
 for(const a of [video,audio]){await verifySourceDerivative(root,state,a);const r=await readJson(join(root,'reviews',`${a.lockedByReviewId}.json`));assert.equal(r.actor,'system');assert.equal(r.sourceDerivativeEvidence.inheritedHumanReviewId,'review-story');}
 // Exercise actual compiler collection, including the three approved image inputs.
 const compiled=await compileProjectAssetManifest(root,'segment-001');assert.equal(compiled.items.length,5);assert.equal(compiled.items.find(i=>i.id===video.id).scope,'reference');
 assert.equal(compiled.items.find(i=>i.id===video.id).type,'reference_video');
 assert.equal(video.assetType,'source_motion_reference');
 assert.equal(compiled.items.find(i=>i.id===audio.id).type,'timing_audio_reference');
 const result=await materializeApprovedAssetManifest(root,'segment-001');
 await verifyAssetManifestEvidence(root,state,result.manifest,'assets/segment-001-asset-manifest.json');assert.equal(result.review.actor,'system');assert.equal(result.manifest.items.length,5);
 // Even a legitimate source derivative must not make an unrelated machine-approved image eligible.
 const bad=state.artifacts.find(a=>a.id==='image0');await write(join(root,'reviews',`${bad.lockedByReviewId}.json`),{actor:'system',machineReviewed:true,decision:'approved',artifactId:bad.id,artifactSha256:bad.sha256});await assert.rejects(()=>verifyAssetManifestEvidence(root,state,result.manifest,'assets/segment-001-asset-manifest.json'),/checksum binding/);
});
test('rejects stale ancestry, wrong direction, trim, media types and mutated child bytes',async t=>{
 const {root}=await fixture(t);const a=await createSourceDerivative(root,input('video'));const s=await readJson(join(root,'project-state.json'));
 for(const [change,pattern] of [[x=>x.sourceDerivation.source.sha256='f'.repeat(64),/stale/],[x=>x.sourceDerivation.directionRevisionId='old',/direction/],[x=>x.sourceDerivation.trim.endFrame=16,/trim/],[x=>x.mediaKind='audio',/true reference_video/]]){const x=structuredClone(a);change(x);await assert.rejects(()=>verifySourceDerivative(root,s,x),pattern);}
 const ancestor=s.artifacts.find(x=>x.id==='source');ancestor.invalidatedByScopeRevisionId='old';await assert.rejects(()=>verifySourceDerivative(root,s,a),/stale/);delete ancestor.invalidatedByScopeRevisionId;
 await writeFile(join(root,a.path),'tampered');await assert.rejects(()=>verifySourceDerivative(root,s,a),/checksum changed/);
});
test('rejects unapproved story and out-of-range create before output registration',async t=>{
 const {root}=await fixture(t);const bad=input('video');bad.trim.end=0.64;bad.trim.endFrame=16;await assert.rejects(()=>createSourceDerivative(root,bad),/trim/);
 const sr=await readJson(join(root,'reviews/review-story.json'));sr.actor='system';sr.machineReviewed=true;await write(join(root,'reviews/review-story.json'),sr);await assert.rejects(()=>createSourceDerivative(root,input('video')),/human-approved story/);
});
test('rejects wrong frames, wrong decoded content, and wrong audio metadata even with refreshed checksum',async t=>{
 const {root}=await fixture(t);const a=await createSourceDerivative(root,input('video'));const state=await readJson(join(root,'project-state.json'));
 const refresh=async x=>{x.sha256=await sha256File(join(root,x.path));const r=await readJson(join(root,'reviews',`${x.lockedByReviewId}.json`));r.artifactSha256=x.sha256;await write(join(root,'reviews',`${x.lockedByReviewId}.json`),r);};
 await exec('ffmpeg',['-v','error','-y','-f','lavfi','-i','color=red:size=64x64:rate=25:duration=0.36','-c:v','libx264','-qp','0',join(root,a.path)]);await refresh(a);await assert.rejects(()=>verifySourceDerivative(root,state,a),/metadata mismatch/);
 await exec('ffmpeg',['-v','error','-y','-f','lavfi','-i','color=red:size=64x64:rate=25:duration=0.4','-c:v','libx264','-qp','0',join(root,a.path)]);await refresh(a);await assert.rejects(()=>verifySourceDerivative(root,state,a),/decoded content/);
 const audio=await createSourceDerivative(root,input('audio'));await exec('ffmpeg',['-v','error','-y','-f','lavfi','-i','sine=frequency=440:sample_rate=44100:duration=0.4',join(root,audio.path)]);await refresh(audio);await assert.rejects(()=>verifySourceDerivative(root,state,audio),/metadata mismatch/);
});

test('rejects source approval checksum drift and out-of-root derivative directory',{ skip: NO_SYMLINK },async t=>{
 const {root}=await fixture(t);const r=await readJson(join(root,'reviews/review-source.json'));const original=r.artifactSha256;r.artifactSha256='f'.repeat(64);await write(join(root,'reviews/review-source.json'),r);
 await assert.rejects(()=>createSourceDerivative(root,input('video')),/review checksum/);r.artifactSha256=original;await write(join(root,'reviews/review-source.json'),r);
 const external=await mkdtemp(join(tmpdir(),'source-derivative-outside-'));t.after(()=>rm(external,{recursive:true,force:true}));await mkdir(join(root,'assets'),{recursive:true});await symlink(external,join(root,'assets/source-derivatives'));
 await assert.rejects(()=>createSourceDerivative(root,input('video')),/stay inside project root/);await assert.rejects(()=>access(join(external,'video.mp4')),{code:'ENOENT'});
});

test('whole-scene PCM requires contiguous complete human-approved parent shots and rejects gaps',async t=>{
 const {root}=await fixture(t);const state=await readJson(join(root,'project-state.json'));
 const story=state.artifacts.find(a=>a.id==='story');const body=await readJson(join(root,story.path));
 body.shotPlanning.shots=[{segmentId:'segment-001',startSec:0.2,endSec:0.4},{segmentId:'segment-001',startSec:0.4,endSec:0.6}];
 const refresh=async()=>{await write(join(root,story.path),body);story.sha256=await sha256File(join(root,story.path));const r=await readJson(join(root,'reviews',`${story.lockedByReviewId}.json`));r.artifactSha256=story.sha256;await write(join(root,'reviews',`${story.lockedByReviewId}.json`),r);};await refresh();
 const decoded=(await exec('ffmpeg',['-v','error','-i',join(root,'refs/source.mp4'),'-map','0:a:0','-ac','2','-ar','44100','-f','s16le','pipe:1'],{encoding:'buffer'})).stdout;
 await writeFile(join(root,'refs/slice.raw'),decoded.subarray(8820*4,26460*4));await exec('ffmpeg',['-v','error','-f','s16le','-ar','44100','-ac','2','-i',join(root,'refs/slice.raw'),join(root,'refs/scene.wav')]);
 const bind=a=>({id:a.id,revision:a.revision,sha256:a.sha256,reviewId:a.lockedByReviewId});
 const a={id:'scene-audio',type:'segment_asset',assetType:'timing_audio_reference',mediaKind:'audio',segmentId:'segment-001',revision:1,status:'draft',path:'refs/scene.wav',sha256:await sha256File(join(root,'refs/scene.wav')),sourceDerivation:{kind:'deterministic_source_derivative_v1',sceneWindow:true,parentSegmentId:'segment-001',source:bind(state.artifacts.find(a=>a.id==='source')),story:bind(story),segmentation:bind(state.artifacts.find(a=>a.id==='segmentation')),directionRevisionId:'direction-revision-1',trim:{start:0.2,end:0.6,startFrame:5,endFrame:15,fps:25}}};
 const evidence=await verifySourceDerivative(root,state,a,{requireLocked:false});assert.equal(evidence.trim.endFrame,15);
 body.shotPlanning.shots[1].startSec=0.44;await refresh();a.sourceDerivation.story=bind(story);await assert.rejects(()=>verifySourceDerivative(root,state,a,{requireLocked:false}),/contiguous complete/);
 a.mediaKind='video';a.type='reference_video';a.assetType='source_motion_reference';await assert.rejects(()=>verifySourceDerivative(root,state,a,{requireLocked:false}),/only an audio composition/);
});

async function localMuxFixture(t) {
 const {root}=await fixture(t);const state=await readJson(join(root,'project-state.json'));const story=state.artifacts.find(a=>a.id==='story');const body=await readJson(join(root,story.path));
 body.assetPlan=[{assetType:'source_audio_candidate',decision:'required'}];await write(join(root,story.path),body);story.sha256=await sha256File(join(root,story.path));await write(join(root,'reviews/review-story.json'),{actor:'human',decision:'approved',artifactId:story.id,artifactSha256:story.sha256});
 const decoded=(await exec('ffmpeg',['-v','error','-i',join(root,'refs/source.mp4'),'-map','0:a:0','-ac','2','-ar','44100','-f','s16le','pipe:1'],{encoding:'buffer'})).stdout;
 await writeFile(join(root,'refs/candidate.raw'),decoded.subarray(8820*4,26460*4));await exec('ffmpeg',['-v','error','-f','s16le','-ar','44100','-ac','2','-i',join(root,'refs/candidate.raw'),join(root,'refs/candidate.wav')]);
 const bind=a=>({id:a.id,revision:a.revision,sha256:a.sha256,reviewId:a.lockedByReviewId});
 const artifact={id:'local-mux-candidate',type:'segment_asset',assetType:'source_audio_candidate',mediaKind:'audio',segmentId:'segment-001',revision:1,status:'draft',path:'refs/candidate.wav',sha256:await sha256File(join(root,'refs/candidate.wav')),generationInputAllowed:false,audioUsage:'local_final_remux',sourceDerivation:{kind:'deterministic_source_derivative_v1',sceneWindow:true,parentSegmentId:'segment-001',source:bind(state.artifacts.find(a=>a.id==='source')),story:bind(story),segmentation:bind(state.artifacts.find(a=>a.id==='segmentation')),directionRevisionId:'direction-revision-1',trim:{start:.2,end:.6,startFrame:5,endFrame:15,fps:25}}};
 return {root,state,artifact,story,body};
}
// A source_audio_candidate existed only to restore source audio after
// generation (local_final_remux). The user forbade that on 2026-11-11, so every
// entry point rejects it with the user-forbidden reason, including old locked
// candidates, and nothing is registered.
const FORBIDDEN = /该策略已被用户禁止/;
test('local final remux source audio candidates are forbidden at every entry point', async t => {
 const {root,state,artifact}=await localMuxFixture(t);
 await assert.rejects(verifySourceDerivative(root,state,artifact,{requireLocked:false}),FORBIDDEN);
 assert.throws(()=>sourceDerivativeManifestItem(artifact),FORBIDDEN);
 const timingTyped={...artifact,assetType:'timing_audio_reference'};
 await assert.rejects(verifySourceDerivative(root,state,timingTyped,{requireLocked:false}),FORBIDDEN,'local_final_remux usage is forbidden on any type');
 await assert.rejects(registerExistingSourceAudioDerivative(root,{id:'import-candidate',executionUnitId:'segment-001',assetType:'source_audio_candidate',sceneWindow:true,generationInputAllowed:false,audioUsage:'local_final_remux'}),FORBIDDEN);
 assert.ok(!(await readJson(join(root,'project-state.json'))).artifacts.some(a=>a.id==='import-candidate'));
});
test('an old locked story or segmentation that requires a local mux candidate fails loudly at manifest compilation',async t=>{
 const {root,state,artifact}=await localMuxFixture(t);
 artifact.status='locked';artifact.lockedByReviewId='review-local-candidate';state.artifacts.push(artifact);
 await write(join(root,'reviews/review-local-candidate.json'),{actor:'system',decision:'approved',machineReviewed:true,delegatedBySourceDerivative:'deterministic_source_derivative_v1',artifactId:artifact.id,artifactSha256:artifact.sha256,sourceDerivativeEvidence:{audioUsage:'local_final_remux',generationInputAllowed:false}});
 await write(join(root,'project-state.json'),state);
 await assert.rejects(compileProjectAssetManifest(root,'segment-001'),FORBIDDEN);
});

test('mapped timing PCM separates non-frame source samples from longer target, rejects forged mapping and video',async t=>{
 const {root,state}=await fixture(t);const story=state.artifacts.find(a=>a.id==='story');const body=await readJson(join(root,story.path));
 const mapping={segmentId:'segment-001',sourceVideoId:'source',sourceRange:{startSec:.21,endSec:.61},targetRange:{startSec:.2,endSec:.8},sampleRate:44100};
 const seg=state.artifacts.find(a=>a.id==='segmentation');const canonical=await readJson(join(root,seg.path));canonical.segments[0].endState.at=.8;canonical.segments[0].duration=.6;await write(join(root,seg.path),canonical);seg.sha256=await sha256File(join(root,seg.path));await write(join(root,'reviews/review-segmentation.json'),{actor:'human',decision:'approved',artifactId:seg.id,artifactSha256:seg.sha256});
 body.shotPlanning.shots[0].endSec=.8;
 body.sourceFactContract.timingAudioMappings=[mapping];body.videoSegments=[{segmentId:'segment-001',startSec:.2,endSec:.8}];
 await write(join(root,story.path),body);story.sha256=await sha256File(join(root,story.path));await write(join(root,'reviews/review-story.json'),{actor:'human',decision:'approved',artifactId:story.id,artifactSha256:story.sha256});
 const decoded=(await exec('ffmpeg',['-v','error','-i',join(root,'refs/source.mp4'),'-map','0:a:0','-ac','2','-ar','44100','-f','s16le','pipe:1'],{encoding:'buffer'})).stdout;
 await writeFile(join(root,'refs/mapped.raw'),decoded.subarray(9261*4,26901*4));await exec('ffmpeg',['-v','error','-f','s16le','-ar','44100','-ac','2','-i',join(root,'refs/mapped.raw'),join(root,'refs/mapped.wav')]);
 const bind=a=>({id:a.id,revision:a.revision,sha256:a.sha256,reviewId:a.lockedByReviewId});
 const a={id:'mapped',type:'segment_asset',assetType:'timing_audio_reference',mediaKind:'audio',segmentId:'segment-001',revision:1,status:'draft',path:'refs/mapped.wav',sha256:await sha256File(join(root,'refs/mapped.wav')),sourceDerivation:{kind:'deterministic_source_derivative_v1',sceneWindow:true,parentSegmentId:'segment-001',source:bind(state.artifacts.find(a=>a.id==='source')),story:bind(story),segmentation:bind(state.artifacts.find(a=>a.id==='segmentation')),directionRevisionId:'direction-revision-1',timingAudioMapping:mapping,trim:{start:.21,end:.61,sampleRate:44100,startSample:9261,endSample:26901}}};
 await verifySourceDerivative(root,state,a,{requireLocked:false});
 a.sourceDerivation.timingAudioMapping={...mapping,sourceRange:{startSec:.2,endSec:.6}};await assert.rejects(()=>verifySourceDerivative(root,state,a,{requireLocked:false}),/current locked story mapping/);
 a.sourceDerivation.timingAudioMapping=mapping;a.mediaKind='video';a.type='reference_video';a.assetType='source_motion_reference';await assert.rejects(()=>verifySourceDerivative(root,state,a,{requireLocked:false}),/only an audio composition/);
});

async function audioRebindFixture(t) {
 const f=await localMuxFixture(t);const {root,state,artifact}=f;
 artifact.assetType='timing_audio_reference';delete artifact.generationInputAllowed;delete artifact.audioUsage;
 const old=structuredClone(artifact);old.id='audio-old';old.status='locked';old.lockedByReviewId='review-audio-old';
 const evidence=await verifySourceDerivative(root,state,old,{requireLocked:false});
 await write(join(root,'reviews/review-audio-old.json'),{actor:'system',decision:'approved',artifactId:old.id,artifactSha256:old.sha256,submittedArtifactSha256:old.sha256,machineReviewed:true,delegatedBySourceDerivative:'deterministic_source_derivative_v1',sourceDerivativeEvidence:evidence});state.artifacts.push(old);
 const prior=state.artifacts.find(a=>a.id==='story');const story={...prior,id:'story-current',revision:2,path:'refs/story-current.json',lockedByReviewId:'review-story-current',supersedesArtifactId:prior.id};
 await write(join(root,story.path),{...f.body,offscreenMetadata:'new approved structural metadata'});story.sha256=await sha256File(join(root,story.path));await write(join(root,'reviews/review-story-current.json'),{actor:'human',decision:'approved',artifactId:story.id,artifactSha256:story.sha256});state.artifacts.push(story);
 const manifest={schemaVersion:1,id:'cap-current',kind:'capability_manifest',routeVersion:'director-route-v1',routePrecision:'explicit_v2',storyPlanSchemaVersion:2,projectId:state.projectId,storyPlanId:story.id,storyPlanSha256:story.sha256,projectType:'other',executability:{status:'PASS',findings:[],generationGuidance:[{segmentId:'segment-001',generationDurationSec:.4,finalEditDurationSec:.4}]},directorialVoice:'test approved route',projectRequiredAssets:[],shots:[{shotId:'shot-1',segmentId:'segment-001',sceneId:'scene-1',characterIds:[],legacyInference:false,capabilities:[{id:'director-intent-v1',reason:'test canonical audio import'}],requiredSkillIds:['seedance2-prompt'],requiredAssets:[]}],requiredAssetsBySegment:{'segment-001':[]},createdAt:new Date().toISOString()};
 await write(join(root,'refs/cap-current.json'),manifest);const cap={id:manifest.id,type:'capability_manifest',revision:1,status:'locked',path:'refs/cap-current.json',sha256:await sha256File(join(root,'refs/cap-current.json')),lockedByReviewId:'review-cap-current',storyPlanId:story.id,storyPlanSha256:story.sha256,routePrecision:'explicit_v2',storyPlanSchemaVersion:2};state.artifacts.push(cap);state.verifiedCapabilityManifestId=cap.id;await write(join(root,'reviews/review-cap-current.json'),{actor:'system',decision:'approved',machineReviewed:true,artifactId:cap.id,artifactSha256:cap.sha256});await write(join(root,'project-state.json'),state);
 return {...f,old,story,input:{id:'audio-new',executionUnitId:'segment-001',parentSegmentId:'segment-001',sceneWindow:true,sourceVideoId:'source',path:old.path,sha256:old.sha256,supersedesArtifactId:old.id}};
}

test('existing exact PCM can rebind to the current approved story while retaining its predecessor evidence',async t=>{
 const {root,input,old,story}=await audioRebindFixture(t);
 const artifact=await registerExistingSourceAudioDerivative(root,input);const state=await readJson(join(root,'project-state.json'));
 assert.equal(artifact.supersedesArtifactId,old.id);assert.equal(artifact.revision,2);assert.equal(artifact.sha256,old.sha256);assert.equal(artifact.sourceDerivation.story.id,story.id);
 assert.equal(state.artifacts.find(a=>a.id===old.id).sourceDerivation.story.id,'story');assert.ok(!currentArtifactsOf(state.artifacts).some(a=>a.id===old.id));
 await verifySourceDerivative(root,state,artifact);await assert.rejects(()=>verifySourceDerivative(root,state,old),/stale source derivative story_plan binding/);
});

test('source audio rebinding rejects changed predecessor scope/profile/source/trim/bytes and forged review evidence',async t=>{
 const {root,input}=await audioRebindFixture(t);const baseline=await readJson(join(root,'project-state.json'));const baseReview=await readJson(join(root,'reviews/review-audio-old.json'));
 for(const label of ['missing','different segment','different profile','different kind','different SHA','different source','different trim','different source range','different policy','review not deterministic','review evidence drift','old draft','wrong review asset','wrong review SHA','rejected review','review not machine checked','wrong delegated kind','already superseded']){
  const state=structuredClone(baseline),request={...input};const old=state.artifacts.find(a=>a.id==='audio-old');const review=structuredClone(baseReview);
  if(label==='missing')request.supersedesArtifactId='missing';
  if(label==='different segment')old.segmentId='segment-002';
  if(label==='different profile')old.assetType='source_audio_candidate';
  if(label==='different kind')old.mediaKind='video';
  if(label==='different SHA')old.sha256='f'.repeat(64);
  if(label==='different source')old.sourceDerivation.source.id='other-source';
  if(label==='different trim')old.sourceDerivation.trim.end=.8;
  if(label==='different source range')old.sourceDerivation.timingAudioMapping={sourceRange:{startSec:.1,endSec:.5}};
  if(label==='different policy')old.generationInputAllowed=false;
  if(label==='review not deterministic')review.actor='human';
  if(label==='review evidence drift')review.sourceDerivativeEvidence.trim.end=.8;
  if(label==='old draft')old.status='draft';
  if(label==='wrong review asset')review.artifactId='other-audio';
  if(label==='wrong review SHA')review.artifactSha256='f'.repeat(64);
  if(label==='rejected review')review.decision='rejected';
  if(label==='review not machine checked')review.machineReviewed=false;
  if(label==='wrong delegated kind')review.delegatedBySourceDerivative='other-kind';
  if(label==='already superseded')state.artifacts.push({...old,id:'other-successor',supersedesArtifactId:old.id});
  await write(join(root,'project-state.json'),state);await write(join(root,'reviews/review-audio-old.json'),review);
  await assert.rejects(()=>registerExistingSourceAudioDerivative(root,request),/preserve exact predecessor|preserve original source|exact deterministic review|checksum/,label);
  assert.ok(!(await readJson(join(root,'project-state.json'))).artifacts.some(a=>a.id===request.id),label+' must not register');
 }
});

test('official timing PCM compilation and materialization replace the unbound timing requirement only after source verification',async t=>{
 const {root,state}=await fixture(t);const seg=state.artifacts.find(a=>a.id==='segmentation');const canonical=await readJson(join(root,seg.path));
 canonical.segments[0].segmentAssetRequirements=['timing_audio_reference'];await write(join(root,seg.path),canonical);seg.sha256=await sha256File(join(root,seg.path));await write(join(root,'reviews/review-segmentation.json'),{actor:'human',decision:'approved',artifactId:seg.id,artifactSha256:seg.sha256});await write(join(root,'project-state.json'),state);
 const audio=await createSourceDerivative(root,input('audio','verified-timing'));const current=await readJson(join(root,'project-state.json'));
 const compiled=await compileProjectAssetManifest(root,'segment-001');assert.equal(compiled.items.filter(a=>a.type==='timing_audio_reference').length,1);assert.equal(compiled.items.find(a=>a.type==='timing_audio_reference').id,audio.id);assert.ok(!compiled.items.some(a=>a.id==='segment-001-timing_audio_reference'));assert.ok(compiled.items.every(a=>a.status==='locked'));
 const result=await materializeApprovedAssetManifest(root,'segment-001');await verifyAssetManifestEvidence(root,current,result.manifest,'assets/segment-001-asset-manifest.json');assert.equal(result.manifest.items.find(a=>a.id===audio.id).sha256,audio.sha256);
 await writeFile(join(root,audio.path),'changed actual PCM');await assert.rejects(()=>compileProjectAssetManifest(root,'segment-001'),/checksum changed/);
});

async function delegatedFixture(t, { sceneImport = false, factsDuration = 1 } = {}) {
 const f = sceneImport ? await audioRebindFixture(t) : await fixture(t);
 const { root } = f;
 const state = await readJson(join(root,'project-state.json'));
 const story = currentArtifactsOf(state.artifacts).find(a=>a.type==='story_plan');
 const plan = await readJson(join(root,story.path));
 delete plan.sourceFactContract;
 plan.projectId=state.projectId;
 plan.sourceFactDelegation={workflowProfileId:'simple_remake',reason:'System organizes the exact approved source evidence'};
 plan.creativeDecision.referenceWorkflow=resolveReferenceWorkflow({referenceIntent:'source_modification',sourceVideoIds:['source']});
 await write(join(root,story.path),plan);story.sha256=await sha256File(join(root,story.path));
 await write(join(root,'reviews',`${story.lockedByReviewId}.json`),{actor:'human',decision:'approved',artifactId:story.id,artifactSha256:story.sha256});
 state.workflowProfile={id:'simple_remake',selectedBy:'user',reason:'test delegated remake',updatedAt:new Date().toISOString()};
 state.ingressPolicyVersion='ingress-route-v1';
 state.routeDecision={policyVersion:'ingress-route-v1',harnessRequired:true,reason:'video_input_and_creation_intent',inputTypes:['video'],referenceRoleStatus:'authority',sourceVideoIds:['source'],assetInputIds:[],executionClass:'creative_production'};
 const source=state.artifacts.find(a=>a.id==='source');
 const facts=buildSourceFactAnalysis({projectId:state.projectId,referenceVideo:{artifactId:source.id,artifactRevision:source.revision,artifactSha256:source.sha256},durationSec:factsDuration,
  samplingStrategy:{version:'adaptive-source-sampling-v1',normal:{mode:'uniform_low_frequency',targetFps:1},strongAction:{mode:'dense_action_sampling',targetFps:4}},
  timeline:[{rowId:'row-1',startSec:0,endSec:factsDuration,samplingClass:'normal',samplingReason:'Complete fixture source',targetFps:1,sampleTimesSec:factsDuration>1?[0,1]:[0],observedFacts:[{statement:'Fixture source is visible',modality:'visual',evidenceTimesSec:[0]}],interpretation:[],uncertainties:[]}]},
 {revision:1,createdAt:new Date().toISOString()});
 const factsArtifact={id:facts.id,type:'source_fact_analysis',status:'locked',revision:facts.revision,path:'refs/facts.json',sourceVideoId:source.id,sourceVideoRevision:source.revision,sourceVideoSha256:source.sha256,contentFingerprintSha256:facts.contentFingerprintSha256,lockedByReviewId:'review-facts'};
 await write(join(root,factsArtifact.path),facts);factsArtifact.sha256=await sha256File(join(root,factsArtifact.path));state.artifacts.push(factsArtifact);
 await write(join(root,'reviews/review-facts.json'),{actor:'system',autoLocked:true,decision:'approved',artifactId:factsArtifact.id,artifactSha256:factsArtifact.sha256});
 if(sceneImport){
  const cap=state.artifacts.find(a=>a.id===state.verifiedCapabilityManifestId);const manifest=await readJson(join(root,cap.path));
  manifest.storyPlanSha256=story.sha256;cap.storyPlanSha256=story.sha256;await write(join(root,cap.path),manifest);cap.sha256=await sha256File(join(root,cap.path));
  await write(join(root,'reviews',`${cap.lockedByReviewId}.json`),{actor:'system',machineReviewed:true,decision:'approved',artifactId:cap.id,artifactSha256:cap.sha256});
  delete f.input.supersedesArtifactId;
 }
 await write(join(root,'project-state.json'),state);
 return {...f,state,story,plan,factsArtifact,facts};
}

test('explicit simple_remake delegation derives and revalidates exact PCM with current locked source facts',async t=>{
 const {root,factsArtifact}=await delegatedFixture(t);
 const a=await createSourceDerivative(root,input('audio','delegated-audio'));const state=await readJson(join(root,'project-state.json'));
 const evidence=await verifySourceDerivative(root,state,a);
 assert.equal(a.status,'locked');assert.equal(evidence.sourceFactAnalysis.id,factsArtifact.id);
 const review=await readJson(join(root,'reviews',`${a.lockedByReviewId}.json`));
 assert.equal(review.sourceDerivativeEvidence.inheritedHumanReviewId,'review-story');
 assert.equal(review.sourceDerivativeEvidence.sourceFactAnalysis.sha256,factsArtifact.sha256);
 const plan=await readJson(join(root,'refs/story.json'));assert.equal(plan.sourceFactContract,undefined);
});

test('official scene-window import accepts delegated source facts and still checks actual original PCM samples',async t=>{
 const {root,input:request}=await delegatedFixture(t,{sceneImport:true});
 const artifact=await registerExistingSourceAudioDerivative(root,request);const state=await readJson(join(root,'project-state.json'));
 assert.equal(artifact.status,'locked');assert.equal(artifact.sourceDerivation.sceneWindow,true);
 await verifySourceDerivative(root,state,artifact);
 await exec('ffmpeg',['-v','error','-y','-f','lavfi','-i','sine=frequency=880:sample_rate=44100:duration=0.4','-ac','2','-c:a','pcm_s16le',join(root,artifact.path)]);
 artifact.sha256=await sha256File(join(root,artifact.path));
 await assert.rejects(()=>verifySourceDerivative(root,state,artifact,{requireLocked:false}),/exact original source PCM/);
});

async function canonicalFrameLayoutFixture(t, mutate = () => {}) {
 const f=await delegatedFixture(t,{sceneImport:true});
 const {root,state}=f;const segmentation=state.artifacts.find(a=>a.type==='segmentation');
 const canonical=await readJson(join(root,segmentation.path));const segment=canonical.segments[0];
 delete segment.sourceFrameRange;
 segment.startState={sourceStartSec:.2,sourceStartFrame:5};
 segment.endState={sourceEndSec:.6,sourceEndFrameExclusive:15};
 mutate(segment);
 await write(join(root,segmentation.path),canonical);segmentation.sha256=await sha256File(join(root,segmentation.path));
 await write(join(root,'reviews',`${segmentation.lockedByReviewId}.json`),{actor:'human',decision:'approved',artifactId:segmentation.id,artifactSha256:segmentation.sha256});
 await write(join(root,'project-state.json'),state);return f;
}

test('official scene import uses explicit canonical state frames without modifying locked segmentation',async t=>{
 const {root,input:request,state}=await canonicalFrameLayoutFixture(t);
 const segmentation=state.artifacts.find(a=>a.type==='segmentation');const before=await sha256File(join(root,segmentation.path));
 const a=await registerExistingSourceAudioDerivative(root,request);
 assert.deepEqual(a.sourceDerivation.trim,{start:.2,end:.6,startFrame:5,endFrame:15,fps:25});
 await verifySourceDerivative(root,await readJson(join(root,'project-state.json')),a);
 assert.equal(await sha256File(join(root,segmentation.path)),before);
});

for(const [label,mutate] of [
 ['conflicting top range',s=>s.sourceFrameRange={startFrameInclusive:6,endFrameExclusive:15}],
 ['missing end frame',s=>delete s.endState.sourceEndFrameExclusive],
 ['missing all frames',s=>{delete s.startState.sourceStartFrame;delete s.endState.sourceEndFrameExclusive;}],
 ['fractional frame',s=>s.startState.sourceStartFrame=5.5],
 ['negative frame',s=>s.startState.sourceStartFrame=-1],
 ['reversed frames',s=>s.endState.sourceEndFrameExclusive=4],
 ['wrong source clock',s=>s.startState.sourceStartSec=.24],
 ['wrong fps alignment',s=>s.endState.sourceEndFrameExclusive=16]
])test(`canonical scene audio import rejects ${label}`,async t=>{
 const {root,input:request}=await canonicalFrameLayoutFixture(t,mutate);
 await assert.rejects(()=>registerExistingSourceAudioDerivative(root,request),/canonical source frame range/);
 assert.ok(!(await readJson(join(root,'project-state.json'))).artifacts.some(a=>a.id===request.id));
});

for(const label of ['missing facts','unlocked facts','invalidated facts','ambiguous facts','wrong source ID','wrong source SHA','wrong source revision','wrong project','tampered facts','invalid fingerprint with refreshed SHA','rejected facts review','non-human story','rejected segmentation','non-simple profile','missing delegation','non-authority route','different story source','out-of-range facts','trim outside facts'])test(`delegated source derivatives reject ${label}`,async t=>{
 const {root,state,story,plan,factsArtifact,facts}=await delegatedFixture(t,{factsDuration:label==='out-of-range facts'?2:label==='trim outside facts'?.3:1});
 if(label==='missing facts')state.artifacts=state.artifacts.filter(a=>a.id!==factsArtifact.id);
 if(label==='unlocked facts')factsArtifact.status='draft';
 if(label==='invalidated facts'){factsArtifact.invalidatedByScopeRevisionId='old-direction';factsArtifact.invalidationReason='Fixture source facts superseded by direction change';}
 if(label==='ambiguous facts')state.artifacts.push({...factsArtifact,id:'another-current-facts'});
 if(label==='wrong source ID')factsArtifact.sourceVideoId='another-source';
 if(label==='wrong source SHA')factsArtifact.sourceVideoSha256='f'.repeat(64);
 if(label==='wrong source revision')factsArtifact.sourceVideoRevision=2;
 if(label==='wrong project')plan.projectId='another-project';
 if(label==='tampered facts')await writeFile(join(root,factsArtifact.path),'tampered');
 if(label==='invalid fingerprint with refreshed SHA'){facts.contentFingerprintSha256='f'.repeat(64);await write(join(root,factsArtifact.path),facts);factsArtifact.sha256=await sha256File(join(root,factsArtifact.path));const r=await readJson(join(root,'reviews/review-facts.json'));r.artifactSha256=factsArtifact.sha256;await write(join(root,'reviews/review-facts.json'),r);}
 if(label==='rejected facts review'){const r=await readJson(join(root,'reviews/review-facts.json'));r.decision='rejected';await write(join(root,'reviews/review-facts.json'),r);}
 if(label==='non-human story'){const r=await readJson(join(root,'reviews',`${story.lockedByReviewId}.json`));r.actor='system';r.machineReviewed=true;await write(join(root,'reviews',`${story.lockedByReviewId}.json`),r);}
 if(label==='rejected segmentation'){const r=await readJson(join(root,'reviews/review-segmentation.json'));r.decision='rejected';await write(join(root,'reviews/review-segmentation.json'),r);}
 if(label==='non-simple profile')state.workflowProfile.id='narrative';
 if(label==='missing delegation')delete plan.sourceFactDelegation;
 if(label==='non-authority route')state.routeDecision.referenceRoleStatus='inspiration';
 if(label==='different story source')plan.creativeDecision.referenceWorkflow.sourceVideoIds=['another-source'];
 if(['missing delegation','different story source','wrong project'].includes(label)){await write(join(root,story.path),plan);story.sha256=await sha256File(join(root,story.path));await write(join(root,'reviews',`${story.lockedByReviewId}.json`),{actor:'human',decision:'approved',artifactId:story.id,artifactSha256:story.sha256});}
 await write(join(root,'project-state.json'),state);
 await assert.rejects(()=>createSourceDerivative(root,input('audio','must-not-register')),/delegat|checksum|source range|approved source range|contentFingerprint|human-approved story/i);
 assert.ok(!(await readJson(join(root,'project-state.json'))).artifacts.some(a=>a.id==='must-not-register'));
});
