import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { validateScopeCanonicalReuse } from '../../src/services/scope-canonical-reuse-service.js';
import { persistVideoIntake } from '../../src/services/video-intake-service.js';
import { createCreativeBrief } from '../../src/services/creative-brief-service.js';
import { answerDirectorInterview } from '../../src/services/director-interview-service.js';
import { creativeBrief } from '../helpers/creative-brief-fixture.js';
import { initializeProject } from '../../src/services/project-service.js';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'scope-reuse-isolated-'));
  await initializeProject(root, {projectId:'SCOPE-REUSE',workflowVersion:2});
  await persistVideoIntake(root,{requestText:'生成一条15秒9:16原创广告视频',requestKind:'video_creation',explicitReferenceIntent:'idea_only',inputs:[]});
  await writeFile(join(root,'brief','identity.png'),'unchanged pixels');
  await writeFile(join(root,'brief','scope.json'),'approved scope');
  await writeFile(join(root,'brief','displayed.html'),'displayed scope');
  const asset={id:'identity',type:'project_asset',status:'locked',revision:1,path:'brief/identity.png',sha256:sha('unchanged pixels'),assetType:'character_identity_single_view',characterId:'actor',mediaKind:'image',visualContractVersion:1,visualAuditId:'audit',lockedByReviewId:'human-review'};
  const audit={id:'audit',type:'asset_visual_audit',status:'locked',revision:1,path:'brief/audit.json',assetId:'identity',assetType:asset.assetType,assetRevision:1,assetSha256:asset.sha256,decision:'PASS',inspectionMode:'multimodal_pixels',inspectorContextMode:'clean_zero_context',inspectorTaskId:'isolated-audit',observedIdentityCount:1,blockerCount:0,lockedByReviewId:'audit-review'};
  await writeFile(join(root,'brief','audit.json'),JSON.stringify(audit));audit.sha256=sha(JSON.stringify({...audit,sha256:undefined}));
  await writeJsonAtomic(join(root,'reviews','human-review.json'),{actor:'human',decision:'approved',artifactId:asset.id,artifactSha256:asset.sha256});
  await writeJsonAtomic(join(root,'reviews','audit-review.json'),{actor:'system',autoLocked:true,decision:'approved',artifactId:audit.id,artifactSha256:audit.sha256});
  const state=await readJson(join(root,'project-state.json'));state.artifacts.push(asset,audit,{id:'old-first-frame',type:'project_asset',status:'draft',revision:1,path:'brief/first.png',assetType:'camera_blocking',mediaKind:'image',sha256:'a'.repeat(64)});await writeJsonAtomic(join(root,'project-state.json'),state);
  const input={requestText:'生成一条15秒9:16原创广告视频，更换为侧面镜头',requestKind:'video_creation',explicitReferenceIntent:'idea_only',inputs:[],confirmScopeRevision:true,scopeReuse:{confirmedUserStatement:'Proceed with the displayed scope',scopeMeaning:'identity pixels unchanged; new camera requires a new frame',approvedScope:{path:'brief/scope.json',sha256:sha('approved scope')},displayedPagePath:'brief/displayed.html',displayedPageSha256:sha('displayed scope'),artifacts:[{id:asset.id,revision:1,sha256:asset.sha256,sourceReviewId:'human-review',assetType:asset.assetType,characterId:'actor',preservation:'unchanged_canonical_pixels'}]}};
  return{root,state,asset,input};
}
test('scope reuse retains exact human-reviewed canonical/audit while retiring a prior camera frame',async()=>{
 const f=await fixture();await persistVideoIntake(f.root,f.input);const state=await readJson(join(f.root,'project-state.json'));
 assert.equal(state.artifacts.find(a=>a.id==='identity').invalidatedByScopeRevisionId,undefined);
 assert.equal(state.artifacts.find(a=>a.id==='audit').invalidatedByScopeRevisionId,undefined);
 assert.equal(state.artifacts.find(a=>a.id==='old-first-frame').invalidatedByScopeRevisionId,state.directionRevision.id);
 assert.equal(state.artifacts.find(a=>a.id==='identity').lockedByReviewId,'human-review');
 assert.equal(state.directionRevision.canonicalReuse.records[0].sourceReviewId,'human-review');
});
test('wrong SHA and reuse of camera frame fail before changing state',async()=>{
 const f=await fixture();const before=await readFile(join(f.root,'project-state.json'),'utf8');
 f.input.scopeReuse.artifacts[0].sha256='c'.repeat(64);await assert.rejects(persistVideoIntake(f.root,f.input),/exact locked canonical/);
 assert.equal(await readFile(join(f.root,'project-state.json'),'utf8'),before);
 f.input.scopeReuse.artifacts[0]={id:'old-first-frame',revision:1,sha256:'a'.repeat(64),sourceReviewId:'human-review'};await assert.rejects(persistVideoIntake(f.root,f.input),/exact locked canonical/);
 assert.equal(await readFile(join(f.root,'project-state.json'),'utf8'),before);
});
test('reuse cannot revive stale assets or bypass confirmation',async()=>{
 const f=await fixture();f.state.artifacts.find(a=>a.id==='identity').invalidatedByScopeRevisionId='old-scope';await assert.rejects(validateScopeCanonicalReuse(f.root,f.state,f.input),/exact locked canonical/);
 f.input.confirmScopeRevision=false;await assert.rejects(validateScopeCanonicalReuse(f.root,f.state,f.input),/explicit scope confirmation/);
});

test('nonhuman approval and failed pixel audit cannot be carried forward',async()=>{
 const f=await fixture();await writeJsonAtomic(join(f.root,'reviews','human-review.json'),{actor:'system',machineReviewed:true,decision:'approved',artifactId:f.asset.id,artifactSha256:f.asset.sha256});
 await assert.rejects(validateScopeCanonicalReuse(f.root,f.state,f.input),/original human Gate 3/);
 await writeJsonAtomic(join(f.root,'reviews','human-review.json'),{actor:'human',decision:'approved',artifactId:f.asset.id,artifactSha256:f.asset.sha256});
 f.state.artifacts.find(a=>a.id==='audit').decision='FAIL';await assert.rejects(validateScopeCanonicalReuse(f.root,f.state,f.input),/stale or does not match/);
});
test('three exact identities, scene and product retain original review chains; story expires and direction increments',async()=>{
 const f=await fixture();const oldDirection=f.state.directionRevision.revision;
 const originalAsset=f.state.artifacts.find(a=>a.id==='identity');const originalAudit=f.state.artifacts.find(a=>a.id==='audit');
 const allAssets=[originalAsset];
 for(const [id,type,characterId] of [['identity2','character_identity_single_view','actor2'],['identity3','character_identity_single_view','actor3'],['scene','scene_multiview',null],['product','product_reference',null]]){
   const a={...originalAsset,id,assetType:type,visualAuditId:'audit-'+id,lockedByReviewId:'human-'+id,...(characterId?{characterId}:{})};
   const au={...originalAudit,id:a.visualAuditId,assetId:id,assetType:type,path:'brief/'+a.visualAuditId+'.json',lockedByReviewId:'review-'+a.visualAuditId};
   const text=JSON.stringify(au);au.sha256=sha(text);await writeFile(join(f.root,au.path),text);
   await writeJsonAtomic(join(f.root,'reviews',a.lockedByReviewId+'.json'),{actor:'human',decision:'approved',artifactId:id,artifactSha256:a.sha256});
   await writeJsonAtomic(join(f.root,'reviews',au.lockedByReviewId+'.json'),{actor:'system',autoLocked:true,decision:'approved',artifactId:au.id,artifactSha256:au.sha256});
   f.state.artifacts.push(a,au);allAssets.push(a);
 }
 f.state.artifacts.push({id:'old-story',type:'story_plan',revision:1,status:'draft',path:'brief/story.json',sha256:'d'.repeat(64)});await writeJsonAtomic(join(f.root,'project-state.json'),f.state);
 f.input.scopeReuse.artifacts=allAssets.map(a=>({id:a.id,revision:a.revision,sha256:a.sha256,sourceReviewId:a.lockedByReviewId,assetType:a.assetType,...(a.characterId?{characterId:a.characterId}:{}),preservation:'unchanged_canonical_pixels'}));
 await persistVideoIntake(f.root,f.input);const state=await readJson(join(f.root,'project-state.json'));
 assert.equal(state.directionRevision.revision,oldDirection+1);assert.equal(state.directionRevision.canonicalReuse.records.length,5);
 for(const a of allAssets){const current=state.artifacts.find(x=>x.id===a.id);assert.equal(current.invalidatedByScopeRevisionId,undefined);assert.equal(current.lockedByReviewId,a.lockedByReviewId);assert.equal(state.artifacts.find(x=>x.id===a.visualAuditId).invalidatedByScopeRevisionId,undefined);}
 assert.equal(state.artifacts.find(a=>a.id==='old-story').invalidatedByScopeRevisionId,state.directionRevision.id);
});

test('creative revision impact excludes only reverified canonical carryover and keeps changed frames affected',async()=>{
 const f=await fixture();
 async function completeInterview(){const state=await readJson(join(f.root,'project-state.json'));const interview=await readJson(join(f.root,'brief','director-interview-v1.json'));await answerDirectorInterview(f.root,{routeDecision:state.routeDecision,answers:Object.fromEntries(interview.questions.map(q=>[q.id,'Fixture confirms observable acceptance, audience, budget and constraints']))});}
 await completeInterview();await createCreativeBrief(f.root,creativeBrief({projectId:'SCOPE-REUSE'}));
 await persistVideoIntake(f.root,f.input);await completeInterview();
 const artifact=await createCreativeBrief(f.root,creativeBrief({projectId:'SCOPE-REUSE',id:'creative-brief-v2'}));const stored=await readJson(join(f.root,artifact.path));const impact=stored.creativeDecision.revisionImpact;
 assert.ok(impact.preservedCanonicalArtifactIds.includes('identity'));assert.ok(impact.preservedCanonicalArtifactIds.includes('audit'));
 assert.equal(impact.affectedArtifactIds.includes('identity'),false);assert.equal(impact.affectedArtifactIds.includes('audit'),false);
 assert.ok(impact.affectedArtifactIds.includes('old-first-frame'));assert.ok(impact.requiredRework[0].includes('original human Gate 3'));
});

test('superseded canonical or audit is rejected even without a scope invalidation marker',async()=>{
 const f=await fixture();const asset=f.state.artifacts.find(a=>a.id==='identity');
 f.state.artifacts.push({...asset,id:'new-identity',revision:2,status:'draft',supersedesArtifactId:asset.id});
 await assert.rejects(validateScopeCanonicalReuse(f.root,f.state,f.input),/exact locked canonical/);
 f.state.artifacts=f.state.artifacts.filter(a=>a.id!=='new-identity');const audit=f.state.artifacts.find(a=>a.id==='audit');
 f.state.artifacts.push({...audit,id:'new-audit',revision:2,status:'draft',supersedesArtifactId:audit.id});
 await assert.rejects(validateScopeCanonicalReuse(f.root,f.state,f.input),/current visual audit/);
});
test('changed displayed page is rejected before state mutation',async()=>{
 const f=await fixture();const before=await readFile(join(f.root,'project-state.json'),'utf8');await writeFile(join(f.root,'brief','displayed.html'),'changed page');
 await assert.rejects(persistVideoIntake(f.root,f.input),/displayed scope page checksum changed/);assert.equal(await readFile(join(f.root,'project-state.json'),'utf8'),before);
});

test('an exact sixth expression anchor requires matching selected identity and an approved pixel audit',async()=>{
 const f=await fixture();const a={...f.asset,id:'expression',assetType:'expression_board',identitySourceSha256:f.asset.sha256,visualAuditId:'expression-audit',lockedByReviewId:'expression-human'};
 const au={...f.state.artifacts.find(x=>x.id==='audit'),id:a.visualAuditId,assetId:a.id,assetType:a.assetType,path:'brief/expression-audit.json',lockedByReviewId:'expression-audit-review'};const text=JSON.stringify(au);au.sha256=sha(text);await writeFile(join(f.root,au.path),text);
 await writeJsonAtomic(join(f.root,'reviews',a.lockedByReviewId+'.json'),{actor:'human',decision:'approved',artifactId:a.id,artifactSha256:a.sha256});await writeJsonAtomic(join(f.root,'reviews',au.lockedByReviewId+'.json'),{actor:'system',autoLocked:true,decision:'approved',artifactId:au.id,artifactSha256:au.sha256});f.state.artifacts.push(a,au);
 const b={id:a.id,revision:1,sha256:a.sha256,sourceReviewId:a.lockedByReviewId,assetType:a.assetType,characterId:a.characterId,preservation:'unchanged_canonical_pixels',reuseRole:'performance_amplitude_anchor',identitySourceSha256:a.identitySourceSha256};f.input.scopeReuse.artifacts.push(b);
 const verified=await validateScopeCanonicalReuse(f.root,f.state,f.input);assert.ok(verified.preservedIds.includes(a.id));assert.equal(verified.records.find(r=>r.id===a.id).reuseRole,'performance_amplitude_anchor');
 f.input.scopeReuse.artifacts=f.input.scopeReuse.artifacts.filter(x=>x.id!==f.asset.id);await assert.rejects(validateScopeCanonicalReuse(f.root,f.state,f.input),/selected canonical identity/);
 f.input.scopeReuse.artifacts.unshift({id:f.asset.id,revision:1,sha256:f.asset.sha256,sourceReviewId:f.asset.lockedByReviewId,assetType:f.asset.assetType,characterId:f.asset.characterId,preservation:'unchanged_canonical_pixels'});au.decision='FAIL';await assert.rejects(validateScopeCanonicalReuse(f.root,f.state,f.input),/stale or does not match/);
});

async function frontProfileFixture() {
  const f = await fixture();
  f.asset.assetType = 'character_front_face_closeup_v1';
  const au = f.state.artifacts.find(a => a.id === 'audit');
  au.assetType = f.asset.assetType;
  const bytes = JSON.stringify({ ...au, sha256: undefined }); au.sha256 = sha(bytes);
  await writeFile(join(f.root, au.path), bytes);
  await writeJsonAtomic(join(f.root,'reviews','audit-review.json'),{actor:'system',autoLocked:true,decision:'approved',artifactId:au.id,artifactSha256:au.sha256});
  f.input.scopeReuse.artifacts[0].assetType = f.asset.assetType;
  return f;
}
test('unchanged atomic front-face pixels retain the original human approval and exact profile audit across scope', async () => {
  const f = await frontProfileFixture();
  const result = await validateScopeCanonicalReuse(f.root, f.state, f.input);
  assert.equal(result.records[0].assetType, 'character_front_face_closeup_v1');
  assert.equal(result.records[0].sourceReviewId, 'human-review');
  assert.ok(result.preservedIds.includes('audit'));
});
for (const [label, mutate, error] of [
  ['wrong character', f => { f.input.scopeReuse.artifacts[0].characterId = 'different'; }, /exact locked canonical/],
  ['changed SHA', f => { f.input.scopeReuse.artifacts[0].sha256 = 'f'.repeat(64); }, /exact locked canonical/],
  ['different review', f => { f.input.scopeReuse.artifacts[0].sourceReviewId = 'different'; }, /exact locked canonical/],
  ['candidate identity', f => { f.asset.candidateOnly = true; }, /exact locked canonical/],
  ['failed pixel audit', f => { f.state.artifacts.find(a => a.id === 'audit').decision = 'FAIL'; }, /stale or does not match/]
]) test(`atomic face scope reuse rejects ${label}`, async () => {
  const f = await frontProfileFixture(); mutate(f);
  await assert.rejects(validateScopeCanonicalReuse(f.root, f.state, f.input), error);
});
test('atomic face scope reuse refuses a system approval', async () => {
  const f = await frontProfileFixture();
  await writeJsonAtomic(join(f.root,'reviews','human-review.json'),{actor:'system',machineReviewed:true,decision:'approved',artifactId:f.asset.id,artifactSha256:f.asset.sha256});
  await assert.rejects(validateScopeCanonicalReuse(f.root,f.state,f.input), /original human Gate 3/);
});


test('unchanged single-host first-frame reuse preserves exact approval and rejects wrong character mapping', async () => {
 const f=await fixture();
 const asset=f.state.artifacts.find(a=>a.id==='identity'); asset.assetType='first_frame_state';
 const audit=f.state.artifacts.find(a=>a.id==='audit'); audit.assetType='first_frame_state';
 await writeFile(join(f.root,audit.path),JSON.stringify({...audit,sha256:undefined})); audit.sha256=sha(JSON.stringify({...audit,sha256:undefined}));
 await writeJsonAtomic(join(f.root,'reviews','audit-review.json'),{actor:'system',autoLocked:true,decision:'approved',artifactId:audit.id,artifactSha256:audit.sha256});
 f.input.scopeReuse.artifacts[0].assetType='first_frame_state';
 const result=await validateScopeCanonicalReuse(f.root,f.state,f.input);
 assert.equal(result.records[0].sourceReviewId,'human-review');
 assert.equal(result.records[0].sha256,asset.sha256);
 f.input.scopeReuse.artifacts[0].characterId='other';
 await assert.rejects(validateScopeCanonicalReuse(f.root,f.state,f.input),/current exact locked canonical asset/);
});
