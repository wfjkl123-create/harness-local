import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {initializeProject} from '../../src/services/project-service.js';
import {registerArtifact} from '../../src/services/intake-service.js';
import {autoLockArtifact} from '../../src/services/review-service.js';
import {readJson,writeJsonAtomic} from '../../src/storage/json-store.js';
import {compileAssetManifest} from '../../src/services/asset-service.js';
const hash=x=>createHash('sha256').update(x).digest('hex');
async function fixture(){
 const root=await mkdtemp(join(tmpdir(),'image-intermediate-isolated-'));await initializeProject(root,{projectId:'IMG-INTRA',reviewPolicyVersion:2});
 await writeFile(join(root,'brief','face.png'),'isolated image pixels');
 const parent={id:'parent-face',type:'project_asset',assetType:'product_reference',revision:1,status:'draft',mediaKind:'image',path:'brief/face.png',sha256:hash('isolated image pixels'),visualAuditId:'audit-parent'};
 const audit={id:'audit-parent',type:'asset_visual_audit',revision:1,status:'locked',path:'brief/audit.json',lockedByReviewId:'review-audit',assetId:parent.id,assetType:parent.assetType,assetRevision:1,assetSha256:parent.sha256,decision:'PASS',inspectionMode:'multimodal_pixels',inspectorContextMode:'clean_zero_context',inspectorTaskId:'independent-test',observedIdentityCount:0,blockerCount:0};
 const bytes=JSON.stringify(audit);await writeFile(join(root,audit.path),bytes);audit.sha256=hash(bytes);
 const story={id:'story-current',type:'story_plan',revision:1,status:'locked',path:'brief/story.json',lockedByReviewId:'review-story',sha256:hash('{}')};await writeFile(join(root,story.path),'{}');
 await writeJsonAtomic(join(root,'reviews','review-story.json'),{actor:'human',decision:'approved',artifactId:story.id,artifactSha256:story.sha256});
 await writeJsonAtomic(join(root,'reviews','review-audit.json'),{actor:'system',autoLocked:true,decision:'approved',artifactId:audit.id,artifactSha256:audit.sha256});
 const state=await readJson(join(root,'project-state.json'));state.artifacts.push(parent,audit,story);await writeJsonAtomic(join(root,'project-state.json'),state);
 const intermediate=await registerArtifact(root,{id:'intermediate-face',type:'image_generation_intermediate',revision:1,status:'draft',path:parent.path,sha256:parent.sha256,mediaKind:'image',assetType:parent.assetType,parentAssetId:parent.id,parentAssetRevision:1,sourceVisualAuditId:audit.id,storyPlanId:story.id,storyPlanSha256:story.sha256,purpose:'intra_asset_generation_only'});
 return {root,parent,audit,story,intermediate};
}
test('exact intra-batch image automatically locks without approving its draft parent',async()=>{
 const f=await fixture();const review=await autoLockArtifact(f.root,f.intermediate.id,'validated intra-batch reference');assert.equal(review.actor,'system');const s=await readJson(join(f.root,'project-state.json'));assert.equal(s.artifacts.find(a=>a.id===f.parent.id).status,'draft');assert.equal(s.artifacts.find(a=>a.id===f.intermediate.id).status,'locked');
 await assert.rejects(autoLockArtifact(f.root,f.parent.id,'must remain Gate 3'),/requires human review/);
});
for(const [label,mutate,error] of [
 ['stale parent SHA',s=>{s.artifacts.find(a=>a.id==='parent-face').sha256='f'.repeat(64);},/parent image binding/],
 ['wrong parent revision',s=>{s.artifacts.find(a=>a.id==='parent-face').revision=2;},/parent image binding/],
 ['different image path',s=>{s.artifacts.find(a=>a.id==='intermediate-face').path='brief/other.png';},/parent image binding/],
 ['wrong parent media',s=>{s.artifacts.find(a=>a.id==='parent-face').mediaKind='video';},/parent image binding/],
 ['audit for another asset',s=>{s.artifacts.find(a=>a.id==='audit-parent').assetId='other-parent';},/stale or does not match/],
 ['invalidated audit',s=>{Object.assign(s.artifacts.find(a=>a.id==='audit-parent'),{invalidatedByScopeRevisionId:'scope-2',invalidationReason:'changed'});},/PASS audit/],
 ['parent scope invalidation',s=>{Object.assign(s.artifacts.find(a=>a.id==='parent-face'),{invalidatedByScopeRevisionId:'scope-2',invalidationReason:'changed'});},/parent image binding/],
 ['stale audit SHA',s=>{s.artifacts.find(a=>a.id==='audit-parent').assetSha256='f'.repeat(64);},/stale or does not match/],
 ['failed audit',s=>{s.artifacts.find(a=>a.id==='audit-parent').decision='FAIL';},/PASS audit/],
 ['unlocked audit',s=>{s.artifacts.find(a=>a.id==='audit-parent').status='draft';},/locked asset_visual_audit PASS/],
 ['stale story SHA',s=>{s.artifacts.find(a=>a.id==='intermediate-face').storyPlanSha256='f'.repeat(64);},/current locked Story Plan/],
 ['invalidated story',s=>{Object.assign(s.artifacts.find(a=>a.id==='story-current'),{invalidatedByScopeRevisionId:'scope-2',invalidationReason:'changed'});},/current locked Story Plan/]
])test(`intermediate auto-lock refuses ${label}`,async()=>{const f=await fixture();const s=await readJson(join(f.root,'project-state.json'));mutate(s);await writeJsonAtomic(join(f.root,'project-state.json'),s);await assert.rejects(autoLockArtifact(f.root,f.intermediate.id,'attempt'),error);assert.equal((await readJson(join(f.root,'project-state.json'))).artifacts.find(a=>a.id===f.intermediate.id).status,'draft');});
test('system-reviewed story cannot authorize an intra-batch identity',async()=>{const f=await fixture();await writeJsonAtomic(join(f.root,'reviews','review-story.json'),{actor:'system',machineReviewed:true,decision:'approved',artifactId:f.story.id,artifactSha256:f.story.sha256});await assert.rejects(autoLockArtifact(f.root,f.intermediate.id,'attempt'),/human Gate 2/);});
test('changed image bytes fail before auto-lock',async()=>{const f=await fixture();await writeFile(join(f.root,f.parent.path),'different pixels');await assert.rejects(autoLockArtifact(f.root,f.intermediate.id,'attempt'),/checksum changed/);});
test('image intermediate cannot satisfy a video asset manifest project reference',async()=>{
 const f=await fixture();await autoLockArtifact(f.root,f.intermediate.id,'validated');const s=await readJson(join(f.root,'project-state.json'));const segment={id:'segment-001',status:'locked',lockedByReviewId:'segment-review',projectAssetIds:[f.intermediate.id],segmentAssetRequirements:[],previousSegmentId:null,nextSegmentId:null};s.segments=[segment];s.workflowVersion=1;s.artifacts.push({id:'script',type:'script',revision:1,status:'locked',lockedByReviewId:'script-review',path:'script.json'},{id:'shots',type:'shotlist',revision:1,status:'locked',lockedByReviewId:'shots-review',path:'shots.json'});assert.throws(()=>compileAssetManifest(s,segment),/unsupported type image_generation_intermediate/);
});
test('parent without audit pointer still requires exact locked matching pixel audit',async()=>{
 const f=await fixture();const s=await readJson(join(f.root,'project-state.json'));delete s.artifacts.find(a=>a.id===f.parent.id).visualAuditId;await writeJsonAtomic(join(f.root,'project-state.json'),s);
 await autoLockArtifact(f.root,f.intermediate.id,'exact matching audit with omitted optional pointer');
 assert.equal((await readJson(join(f.root,'project-state.json'))).artifacts.find(a=>a.id===f.parent.id).status,'draft');
});
test('declared conflicting parent audit pointer cannot inherit another PASS audit',async()=>{
 const f=await fixture();const s=await readJson(join(f.root,'project-state.json'));s.artifacts.find(a=>a.id===f.parent.id).visualAuditId='conflicting-audit';await writeJsonAtomic(join(f.root,'project-state.json'),s);
 await assert.rejects(autoLockArtifact(f.root,f.intermediate.id,'attempt'),/exact current parent PASS audit/);
});
test('absent pointer does not permit stale pixel SHA',async()=>{
 const f=await fixture();const s=await readJson(join(f.root,'project-state.json'));delete s.artifacts.find(a=>a.id===f.parent.id).visualAuditId;s.artifacts.find(a=>a.id===f.audit.id).assetSha256='f'.repeat(64);await writeJsonAtomic(join(f.root,'project-state.json'),s);
 await assert.rejects(autoLockArtifact(f.root,f.intermediate.id,'attempt'),/requires a locked asset_visual_audit PASS/);
});
