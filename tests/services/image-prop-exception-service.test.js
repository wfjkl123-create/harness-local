import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {sha256File} from '../../src/storage/checksum.js';
import {initializeProject} from '../../src/services/project-service.js';
import {resolveImagePropException,assertRemainingImage06Allowed} from '../../src/services/image-prop-exception-service.js';
import {assertGenerationFailureGate} from '../../src/services/generation-failure-service.js';
async function fixture(t){
 const root=await mkdtemp(join(tmpdir(),'image-prop-exception-'));t.after(()=>rm(root,{recursive:true,force:true}));await initializeProject(root,{projectId:'test-prop'});
 const put=async(p,v)=>{await mkdir(dirname(join(root,p)),{recursive:true});await writeFile(join(root,p),JSON.stringify(v,null,2)+'\n');};
 const bind=async p=>({path:p,sha256:await sha256File(join(root,p))});
 const latest={id:'failure-3',outputSha256:'a'.repeat(64),controlRouteFingerprint:'b'.repeat(64),failureType:'third_party_asset_audit_fail',rootCauseKey:'STATE_FULL_REPAINT_DRIFT',segmentId:'static-index-005',failedOutputCount:3,recordedAt:'2026-10-03T11:40:42Z'};
 await put('runs/generation-failure-ledger.json',{projectId:'test-prop',status:'TERMINATED_FAILURE_LIMIT_EXCEEDED',events:[{id:'failure-1'},{id:'failure-2'},latest]});
 const auth={kind:'image_prop_exception_authorization',actor:'human',decision:'approved',projectId:'test-prop',failureEventId:latest.id,failedOutputSha256:latest.outputSha256,failedControlRouteFingerprint:latest.controlRouteFingerprint,acceptedDeviation:'scene05_left_shoulder_bag_only',previousMaxFailedGeneratedOutputs:3,maxFailedGeneratedOutputs:4,continuationImageIndices:[6],maxTotalPaidImageSubmissions:7,videoAuthorized:false,finalAssetsAccepted:false,scene05RetryAuthorized:false,userQuote:'批准继续',approvedAt:'2026-10-08T01:10:05Z'};await put('auth.json',auth);
 await put('reviews/remake-v2-generation-policy.json',{kind:'project_generation_policy',actor:'human',decision:'approved',projectId:'test-prop',qualityFailurePolicy:{maxFailedGeneratedOutputs:4,automaticPaidRetryAllowed:false},approvalEvidence:'auth.json',maxTotalPaidImageSubmissions:7,currentImageSubmissions:6});
 for(const i of ['02','03','04','05'])await put(`revision-v5-scene${i}-submitted-once.json`,{kind:'image',noAutomaticRetry:true});
 await put('revision-v5-scene03-local-repair-submitted-once.json',{noAutoRetry:true,approvedAllowanceUsed:1});await put('revision-v5-scene01-run.json',{status:2,taskId:'first'});
 const media=[];for(const i of [1,2,3]){await put(`media${i}.json`,{isolated:i});media.push(await bind(`media${i}.json`));}
 const prompt='execution-prompts-v5-six-scenes/color-06-execution-prompt.txt',plan='runs/image-prompt-plans/rear-v5-six-scene-images-r2.json';await put(prompt,{prompt:'scene06'});await put(plan,{requests:[{},{},{},{},{},{inputBindings:media}]});
 const promptBind=await bind(prompt),reviews=[];for(const role of ['fidelity','director','boundary']){const p=`reviews/rear-v5-clean-execution-${role}-review.json`;await put(p,{decision:'PASS',promptSha256:promptBind.sha256});reviews.push(await bind(p));}
 const input={id:'exception-05',failureEventId:latest.id,failedOutputSha256:latest.outputSha256,failedControlRouteFingerprint:latest.controlRouteFingerprint,acceptedDeviation:auth.acceptedDeviation,continuationImageIndices:[6],authorization:await bind('auth.json'),reviewedInputs:[await bind(plan),promptBind,...reviews,...media]};return {root,input,put,bind,auth,latest};
}
test('human exception keeps FAIL and generic terminal; permits only unsubmitted06 idempotently',async t=>{
 const {root,input,latest}=await fixture(t);const r=await resolveImagePropException(root,input);assert.equal(r.machineFailureOverridden,false);assert.equal(r.finalAssetsAccepted,false);assert.deepEqual(await resolveImagePropException(root,input),r);
 const l=JSON.parse(await readFile(join(root,'runs/generation-failure-ledger.json')));const {imagePropException,...old}=l.events.at(-1);assert.deepEqual(old,latest);assert.equal(l.events.length,3);assert.equal(l.status,'TERMINATED_FAILURE_LIMIT_EXCEEDED');await assert.rejects(assertGenerationFailureGate(root,{}),/failure limit/);assert.equal((await assertRemainingImage06Allowed(root,6)).allowed,true);await assert.rejects(assertRemainingImage06Allowed(root,5),/only original/);
});
test('stale failure and wrong scope do not produce receipt',async t=>{const {root,input}=await fixture(t);await assert.rejects(resolveImagePropException(root,{...input,failureEventId:'old'}),/latest/);await assert.rejects(resolveImagePropException(root,{...input,continuationImageIndices:[5,6]}),/scope/);});
test('changed authorization and reviewed media reject immediately before generation',async t=>{const {root,input,put}=await fixture(t);await resolveImagePropException(root,input);await put('media1.json',{changed:true});await assert.rejects(assertRemainingImage06Allowed(root),/digest changed/);});
test('video, final acceptance and retry authorization rejected even with newly bound evidence',async t=>{for(const field of ['videoAuthorized','finalAssetsAccepted','scene05RetryAuthorized']){const {root,input,put,bind,auth}=await fixture(t);await put('auth.json',{...auth,[field]:true});await assert.rejects(resolveImagePropException(root,{...input,authorization:await bind('auth.json')}),/exact human/);}});
test('paid06 marker and changed authorization block reuse',async t=>{const {root,input,put}=await fixture(t);await resolveImagePropException(root,input);await put('revision-v5-scene06-submitted-once.json',{submitted:true});await assert.rejects(assertRemainingImage06Allowed(root),/retries forbidden/);const other=await fixture(t);await resolveImagePropException(other.root,other.input);await other.put('auth.json',{...other.auth,userQuote:'changed'});await assert.rejects(assertRemainingImage06Allowed(other.root),/digest changed/);});
test('new fourth failure closes exception and cap change cannot silently revive it',async t=>{const {root,input,put}=await fixture(t);await resolveImagePropException(root,input);const l=JSON.parse(await readFile(join(root,'runs/generation-failure-ledger.json')));l.events.push({id:'failure-4',failedOutputCount:4});await put('runs/generation-failure-ledger.json',l);await assert.rejects(assertRemainingImage06Allowed(root),/receipt required/);});

test('existing receipt remains byte-identical when guard reconstructs a different top-level property order',async t=>{
 const {root,input}=await fixture(t);
 const differentlyOrdered={failureEventId:input.failureEventId,failedOutputSha256:input.failedOutputSha256,failedControlRouteFingerprint:input.failedControlRouteFingerprint,acceptedDeviation:input.acceptedDeviation,continuationImageIndices:input.continuationImageIndices,id:input.id,authorization:input.authorization,reviewedInputs:input.reviewedInputs};
 const receipt=await resolveImagePropException(root,differentlyOrdered),path=join(root,`runs/image-prop-exceptions/${input.id}.json`),before=await readFile(path);
 assert.deepEqual(await resolveImagePropException(root,input),receipt);
 assert.equal((await assertRemainingImage06Allowed(root,6)).allowed,true);
 assert.deepEqual(await readFile(path),before);
 await assert.rejects(resolveImagePropException(root,{...input,id:'changed'}),/already excepted/);
});
