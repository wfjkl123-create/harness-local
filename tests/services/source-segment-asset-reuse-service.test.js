import '../helpers/clean-temp.js';
import { compileSeedancePackage } from '../../src/services/seedance-package-service.js';
import { applyAssetResponsibilityBindings } from '../../src/services/asset-responsibility-binding-service.js';
import { materializeApprovedAssetManifest } from '../../src/services/asset-manifest-materialization-service.js';
import { verifyAssetManifestEvidence } from '../../src/services/asset-manifest-evidence-service.js';
import { compileAssetManifest } from '../../src/services/asset-service.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { verifySourceSegmentAssetReuse, isVerifiedSourceSegmentAssetReuse, carryVerifiedSourceSegmentAssetReuse } from '../../src/services/source-segment-asset-reuse-service.js';

async function fixture(t, change = () => {}) {
  const root = await mkdtemp(join(tmpdir(), 'source-reuse-'));t.after(() => rm(root,{recursive:true,force:true}));await mkdir(join(root,'reviews'));
  const artifacts=[];
  async function locked(id,type,payload,extra={},actor='human') {
    const bytes=JSON.stringify(payload);const a={id,type,path:`${id}.json`,revision:1,status:'locked',sha256:createHash('sha256').update(bytes).digest('hex'),lockedByReviewId:`r-${id}`,...extra};
    artifacts.push(a);await writeFile(join(root,a.path),bytes);await writeFile(join(root,'reviews',`r-${id}.json`),JSON.stringify({artifactId:id,artifactSha256:a.sha256,actor,decision:'approved',autoLocked:actor==='system'}));return a;
  }
  await locked('video','reference_video',{});
  const source={id:'source',creativeBriefId:'brief',creativeDecision:{referenceWorkflow:{referenceIntent:'source_modification',sourceRole:'authority'}},directorPlan:{transformMode:'local_edit'},sourceFactContract:{sourceVideoIds:['video'],sourceRange:{startSec:0,endSec:2}},videoSegments:[{segmentId:'old-1',startSec:0,endSec:.5},{segmentId:'old-2',startSec:.5,endSec:1.2},{segmentId:'old-3',startSec:1.2,endSec:2}],shotPlanning:{shots:[{shotId:'s1',segmentId:'old-1',startSec:0,endSec:.5,purpose:'same'},{shotId:'s2',segmentId:'old-2',startSec:.5,endSec:1.2,purpose:'same2'},{shotId:'s3',segmentId:'old-3',startSec:1.2,endSec:2,purpose:'same3'}]}};
  const old=await locked('source','story_plan',source);
  const entries=[];
  for (const [i,type] of ['character_product_state','character_product_state','character_product_state','depth_video_reference','depth_video_reference','depth_video_reference'].entries()) {
    const j=i%3;const segmentId=`old-${j+1}`;const a=await locked(`asset${i}`,'segment_asset',{}, {assetType:type,mediaKind:type==='depth_video_reference'?'video':'image',segmentId});
    await locked(`audit${i}`,'asset_visual_audit',{}, {assetId:a.id,assetType:type,assetRevision:1,assetSha256:a.sha256,decision:'PASS',inspectionMode:'multimodal_pixels',inspectorContextMode:'clean_zero_context',inspectorTaskId:'independent',observedIdentityCount:1,blockerCount:0},'system');
    entries.push({targetSegmentId:'segment-001',sourceSegmentId:segmentId,artifactId:a.id,artifactRevision:1,artifactSha256:a.sha256,sourceGate3ReviewId:a.lockedByReviewId,sourceStartSec:source.videoSegments[j].startSec,sourceEndSec:source.videoSegments[j].endSec,shotIds:[`s${j+1}`],purpose:'unchanged_source_shot_reference'});
  }
  const story={...structuredClone(source),id:'target',videoSegments:[{segmentId:'segment-001',startSec:0,endSec:2}],shotPlanning:{shots:source.shotPlanning.shots.map(s=>({...s,segmentId:'segment-001'}))},sourceSegmentAssetReuse:{version:1,sourceStoryPlanId:old.id,sourceStoryPlanSha256:old.sha256,entries}};
  change({story,source,artifacts});const target=await locked('target','story_plan',story,{revision:2});const project={artifacts};return {root,project,story,target};
}
test('exact human locked source assets reused without changing source registrations; proofs cannot be forged/cloned',async t=>{
 const f=await fixture(t);const before=JSON.stringify(f.project.artifacts);await verifySourceSegmentAssetReuse(f.root,f.project,f.target,f.story);
 for (const a of f.project.artifacts.filter(a=>a.type==='segment_asset')) {assert.equal(isVerifiedSourceSegmentAssetReuse(f.project,a,'segment-001'),true);assert.equal(isVerifiedSourceSegmentAssetReuse({...f.project},a,'segment-001'),false);assert.equal(isVerifiedSourceSegmentAssetReuse(f.project,{...a,sha256:'0'.repeat(64)},'segment-001'),false);assert.equal(isVerifiedSourceSegmentAssetReuse(f.project,a,'other'),false);}
 assert.equal(JSON.stringify(f.project.artifacts),before);
});
for (const [name,change] of [
 ['wrong asset SHA',({story})=>story.sourceSegmentAssetReuse.entries[0].artifactSha256='0'.repeat(64)],
 ['range outside target',({story})=>story.videoSegments[0].endSec=.4],
 ['wrong source range',({story})=>story.sourceSegmentAssetReuse.entries[0].sourceEndSec=.7],
 ['cross source scope',({story})=>story.sourceFactContract.sourceRange.endSec=3],
 ['changed shot meaning',({story})=>story.shotPlanning.shots[0].purpose='different'],
 ['incomplete shot coverage',({story})=>story.sourceSegmentAssetReuse.entries[0].shotIds=[]],
 ['wrong Gate3 review',({story})=>story.sourceSegmentAssetReuse.entries[0].sourceGate3ReviewId='wrong'],
 ['invalidated asset',({artifacts})=>artifacts.find(a=>a.type==='segment_asset').invalidatedByScopeRevisionId='scope'],
 ['draft asset',({artifacts})=>artifacts.find(a=>a.type==='segment_asset').status='draft'],
 ['invalidated audit',({artifacts})=>artifacts.find(a=>a.type==='asset_visual_audit').invalidatedByScopeRevisionId='scope']
]) test(`reject ${name}`,async t=>{const f=await fixture(t,change);await assert.rejects(verifySourceSegmentAssetReuse(f.root,f.project,f.target,f.story));});
test('draft or SYSTEM-reviewed target story cannot grant reuse',async t=>{
 const f=await fixture(t);f.target.status='draft';await assert.rejects(verifySourceSegmentAssetReuse(f.root,f.project,f.target,f.story));f.target.status='locked';await writeFile(join(f.root,'reviews',`r-target.json`),JSON.stringify({artifactId:f.target.id,artifactSha256:f.target.sha256,actor:'system',decision:'approved',machineReviewed:true}));await assert.rejects(verifySourceSegmentAssetReuse(f.root,f.project,f.target,f.story),/human review/);
});
test('SYSTEM reviewed Gate3 cannot grant reuse',async t=>{const f=await fixture(t);const a=f.project.artifacts.find(a=>a.type==='segment_asset');await writeFile(join(f.root,'reviews',`${a.lockedByReviewId}.json`),JSON.stringify({artifactId:a.id,artifactSha256:a.sha256,actor:'system',decision:'approved',machineReviewed:true}));await assert.rejects(verifySourceSegmentAssetReuse(f.root,f.project,f.target,f.story),/human review/);});

test('compiler selects exact reviewed cross-segment assets and preserves original scope IDs', async t => {
  const f=await fixture(t);
  const segment={id:'segment-001',status:'locked',lockedByReviewId:'seg-review',previousSegmentId:null,nextSegmentId:null,projectAssetIds:['asset0','asset1','asset2','asset3','asset4','asset5'],segmentAssetRequirements:['character_product_state','depth_video_reference']};
  const capability={id:'cap',type:'capability_manifest',revision:1,status:'locked',path:'cap.json',sha256:'a'.repeat(64),lockedByReviewId:'cap-review',routePrecision:'explicit_v2',storyPlanSchemaVersion:2,storyPlanId:f.target.id,storyPlanSha256:f.target.sha256,projectRequiredAssets:[],segmentIds:[segment.id],requiredAssetsBySegment:{[segment.id]:['character_product_state','depth_video_reference']}};
  Object.assign(f.project,{workflowVersion:2,segments:[segment],directorRoutingVersion:1,verifiedStoryPlanId:f.target.id,verifiedStoryPlanPayload:f.story,verifiedStoryPlanPayloadSha256:f.target.sha256,verifiedCapabilityManifestId:capability.id});f.project.artifacts.push(capability);
  assert.throws(()=>compileAssetManifest(f.project,segment),/unexpected segment asset|locked project/);
  await verifySourceSegmentAssetReuse(f.root,f.project,f.target,f.story);
  const manifest=compileAssetManifest(f.project,segment);
  assert.deepEqual(manifest.items.map(a=>a.id),['asset0','asset1','asset2','asset3','asset4','asset5']);
  assert.deepEqual(manifest.items.map(a=>a.segmentId),['old-1','old-2','old-3','old-1','old-2','old-3']);
});

test('real materialization bridge revalidates source reuse and keeps original asset scope', async t => {
  const f=await fixture(t);
  const segment={id:'segment-001',status:'locked',lockedByReviewId:'seg-review',previousSegmentId:null,nextSegmentId:null,projectAssetIds:['asset0','asset1','asset2','asset3','asset4','asset5'],segmentAssetRequirements:['character_product_state','depth_video_reference']};
  const cap={id:'cap',type:'capability_manifest',revision:1,status:'locked',path:'cap.json',sha256:'a'.repeat(64),lockedByReviewId:'cap-review',routePrecision:'explicit_v2',storyPlanSchemaVersion:2,storyPlanId:f.target.id,storyPlanSha256:f.target.sha256,projectRequiredAssets:[],segmentIds:[segment.id],requiredAssetsBySegment:{[segment.id]:['character_product_state','depth_video_reference']}};
  Object.assign(f.project,{workflowVersion:2,segments:[segment],directorRoutingVersion:1,verifiedStoryPlanId:f.target.id,verifiedStoryPlanPayload:f.story,verifiedStoryPlanPayloadSha256:f.target.sha256,verifiedCapabilityManifestId:cap.id});f.project.artifacts.push(cap);
  await verifySourceSegmentAssetReuse(f.root,f.project,f.target,f.story);
  const compiled=compileAssetManifest(f.project,segment);
  await writeFile(join(f.root,'project-state.json'),JSON.stringify(f.project));
  const result=await materializeApprovedAssetManifest(f.root,segment.id,{compileManifest:async()=>compiled});
  assert.equal(result.review.actor,'system');assert.equal(result.manifest.items.length,6);
  assert.deepEqual(result.manifest.items.map(a=>a.segmentId),['old-1','old-2','old-3','old-1','old-2','old-3']);
  await verifyAssetManifestEvidence(f.root,f.project,result.manifest,'assets/segment-001-asset-manifest.json');
  assert.equal(JSON.parse(await (await import('node:fs/promises')).readFile(join(f.root,'project-state.json'),'utf8')).artifacts.find(a=>a.id==='asset0').segmentId,'old-1');
});

async function depthRoleFixture(t) {
 const f=await fixture(t);
 const contract={id:'contract',type:'segment_contract',segmentId:'segment-001',revision:1,status:'locked',path:'contract.json',lockedByReviewId:'r-contract'};
 const bytes=JSON.stringify({});contract.sha256=createHash('sha256').update(bytes).digest('hex');await writeFile(join(f.root,contract.path),bytes);await writeFile(join(f.root,'reviews/r-contract.json'),JSON.stringify({artifactId:contract.id,artifactSha256:contract.sha256,actor:'human',decision:'approved'}));f.project.artifacts.push(contract);
 const depths=f.project.artifacts.filter(a=>a.type==='segment_asset' && a.assetType==='depth_video_reference');
 const manifest={segmentId:'segment-001',items:depths.map(a=>({id:a.id,type:a.assetType,status:'locked',sha256:a.sha256,lockedByReviewId:a.lockedByReviewId,segmentId:a.segmentId,mediaKind:'video',scope:'segment'}))};
 const input={kind:'asset_responsibility_bindings_v1',segmentId:'segment-001',authorityBindings:[f.target,contract].map(a=>({id:a.id,sha256:a.sha256,lockedByReviewId:a.lockedByReviewId})),bindings:depths.map(a=>({id:a.id,sha256:a.sha256,lockedByReviewId:a.lockedByReviewId,role:'depth_body_motion_only'}))};
 return {...f,manifest,input};
}
test('repeated body-motion depth role allowed only for complete exact three-shot source reuse',async t=>{
 const f=await depthRoleFixture(t);const out=await applyAssetResponsibilityBindings(f.root,f.project,f.manifest,f.input);assert.equal(out.items.length,3);for(const a of out.items){assert.equal(a.responsibilityRole,'depth_body_motion_only');assert.ok(a.mustNotControl.includes('camera path'));}
});
for(const [label,change] of [['missing coverage',f=>f.input.bindings.pop()],['duplicate depth',f=>f.input.bindings[1]={...f.input.bindings[0]}],['no reuse declaration',f=>delete f.story.sourceSegmentAssetReuse],['wrong target',f=>f.manifest.segmentId='other']])test(`repeated depth role rejects ${label}`,async t=>{
 const f=await depthRoleFixture(t);change(f);
 if(label === 'no reuse declaration') {const bytes=JSON.stringify(f.story);await writeFile(join(f.root,f.target.path),bytes);f.target.sha256=createHash('sha256').update(bytes).digest('hex');await writeFile(join(f.root,'reviews/r-target.json'),JSON.stringify({actor:'human',decision:'approved',artifactId:f.target.id,artifactSha256:f.target.sha256}));f.input.authorityBindings[0].sha256=f.target.sha256;}
 await assert.rejects(applyAssetResponsibilityBindings(f.root,f.project,f.manifest,f.input));
});

test('package compiler accepts carried real-file proof but rejects plain cloned context or changed media metadata',async t=>{
 const f=await fixture(t);const a=f.project.artifacts.find(a=>a.id==='asset0');
 const narration={id:'narration',type:'shot_narration',segmentId:'segment-001',revision:1,status:'locked',path:'narration.json',lockedByReviewId:'narration-review'};
 const bytes=JSON.stringify({id:'narration',segmentId:'segment-001'});await writeFile(join(f.root,narration.path),bytes);narration.sha256=createHash('sha256').update(bytes).digest('hex');f.project.artifacts.push(narration);
 const prompt={id:'prompt',type:'seedance_prompt',segmentId:'segment-001',revision:1,status:'locked',path:'prompt.txt',lockedByReviewId:'prompt-review',narrationSourceId:narration.id,narrationSha256:narration.sha256};await writeFile(join(f.root,prompt.path),'Stable source framing and gentle motion.');prompt.sha256=createHash('sha256').update('Stable source framing and gentle motion.').digest('hex');f.project.artifacts.push(prompt);
 const segment={id:'segment-001',duration:2,status:'locked',lockedByReviewId:'seg-review',projectAssetIds:[],segmentAssetRequirements:['character_product_state']};
 const item={id:a.id,type:a.assetType,scope:'segment',segmentId:a.segmentId,revision:a.revision,status:'locked',path:a.path,sha256:a.sha256,lockedByReviewId:a.lockedByReviewId,mediaKind:'image',responsibility:'approved garment state',mustNotControl:['new motion']};
 const context={...f.project,root:f.root,prompt,segments:[segment],assetManifest:{id:'manifest',status:'locked',lockedByReviewId:'manifest-review',segmentId:segment.id,items:[item]}};
 await verifySourceSegmentAssetReuse(f.root,f.project,f.target,f.story);
 await assert.rejects(compileSeedancePackage(context,segment.id),/does not belong/);
 carryVerifiedSourceSegmentAssetReuse(f.project,context);
 const result=await compileSeedancePackage(context,segment.id,{promptText:'Stable source framing and gentle motion.'});assert.equal(result.imageInputs[0].id,a.id);
 const clone={...context};await assert.rejects(compileSeedancePackage(clone,segment.id),/does not belong/);
 item.sha256='0'.repeat(64);await assert.rejects(compileSeedancePackage(context,segment.id),/does not belong/);
 const changed={...f.project,artifacts:f.project.artifacts.map(a=>({...a,status:'draft'}))};assert.throws(()=>carryVerifiedSourceSegmentAssetReuse(f.project,changed),/changed state/);
});

async function contractManifestFixture(t) {
 const f=await fixture(t);const segmentation={id:'current-seg',sha256:'e'.repeat(64)};
 const items=f.project.artifacts.filter(a=>a.type==='segment_asset').map(a=>({id:a.id,type:a.assetType,scope:'segment',segmentId:a.segmentId,revision:a.revision,path:a.path,sha256:a.sha256,lockedByReviewId:a.lockedByReviewId,segmentationId:'old-seg',segmentationSha256:'f'.repeat(64)}));
 const candidate={status:'locked',segmentId:'segment-001',sourceArtifactIds:{segmentation:segmentation.id},items};return {...f,segmentation,candidate};
}
test('current contract manifest retains all exact reused assets despite original segmentation stamps',async t=>{
 const {verifyContractAssetManifestSegmentation}=await import('../../src/services/segment-contract-service.js');const f=await contractManifestFixture(t);assert.equal(await verifyContractAssetManifestSegmentation(f.root,f.project,f.candidate,f.segmentation,'segment-001'),true);assert.equal(f.candidate.items.length,6);
});
for(const [label,change] of [['wrong reused item SHA',f=>f.candidate.items[0].sha256='0'.repeat(64)],['ungranted stale audio',f=>f.candidate.items.push({id:'other-audio',scope:'segment',segmentationId:'old-seg'})],['draft Story',f=>f.target.status='draft']])test(`current locked manifest fails rather than silently omitting inputs: ${label}`,async t=>{
 const {verifyContractAssetManifestSegmentation}=await import('../../src/services/segment-contract-service.js');const f=await contractManifestFixture(t);change(f);await assert.rejects(verifyContractAssetManifestSegmentation(f.root,f.project,f.candidate,f.segmentation,'segment-001'));
});
test('truly historical whole-manifest segmentation remains distinguishable from current locked input',async t=>{
 const {verifyContractAssetManifestSegmentation}=await import('../../src/services/segment-contract-service.js');const f=await contractManifestFixture(t);f.candidate.sourceArtifactIds.segmentation='historical-seg';assert.equal(await verifyContractAssetManifestSegmentation(f.root,f.project,f.candidate,f.segmentation,'segment-001'),false);
});
