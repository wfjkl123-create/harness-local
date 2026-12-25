import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sha256File } from '../../src/storage/checksum.js';
import { resolveImageGenerationFailure, assertImageContinuationAllowed } from '../../src/services/image-generation-resolution-service.js';
import { initializeProject } from '../../src/services/project-service.js';
import { assertGenerationFailureGate } from '../../src/services/generation-failure-service.js';

async function fixture(t) {
 const root = await mkdtemp(join(tmpdir(), 'image-resolution-test-'));
 t.after(() => rm(root, {recursive:true,force:true}));
 await initializeProject(root, {projectId:'image-test'});
 await mkdir(join(root,'runs'),{recursive:true}); await mkdir(join(root,'reviews'),{recursive:true});
 const put = async (p,v) => writeFile(join(root,p),JSON.stringify(v,null,2)+'\n');
 const bind = async p => ({path:p,sha256:await sha256File(join(root,p))});
 const latest = {id:'failure-2',outputSha256:'a'.repeat(64), controlRouteFingerprint:'b'.repeat(64), failureType:'third_party_asset_audit_fail',failedOutputCount:2, rootCauseKey:'REFERENCE_ROLE_LEAKAGE',recordedAt:'2026-10-03T08:40:00.743Z'};
 await put('runs/generation-failure-ledger.json',{projectId:'image-test',status:'TERMINATED_FAILURE_LIMIT_EXCEEDED',events:[{id:'failure-1'},latest]});
 await put('authorization.json',{kind:'image_failure_resolution_authorization',actor:'human',decision:'approved',projectId:'image-test',failureEventId:latest.id,failedOutputSha256:latest.outputSha256, failedControlRouteFingerprint:latest.controlRouteFingerprint, method:'deterministic_local_mask_color',previousMaxFailedGeneratedOutputs:2,maxFailedGeneratedOutputs:3,videoAuthorized:false,finalAssetsAccepted:false,continuationImageIndices:[4,5,6],userQuote:'批准',approvedAt:'2026-10-03T09:00:00Z'});
 await put('reviews/remake-v2-generation-policy.json',{kind:'project_generation_policy',actor:'human',decision:'approved',projectId:'image-test',qualityFailurePolicy:{maxFailedGeneratedOutputs:3,automaticPaidRetryAllowed:false},approvalEvidence:'authorization.json'});
 await writeFile(join(root,'corrected.png'),Buffer.from('isolated image bytes'));
 const correctedImage=await bind('corrected.png');
 for (const id of ['a','b']) await put(`review-${id}.json`,{kind:'image_actual_pixel_review',decision:'PASS',actualPixelsViewed:true, correctedImageSha256:correctedImage.sha256,observedRegions:['waistband and full rear panel'],reviewerId:id});
 const input={id:'resolve-image-03',failureEventId:latest.id, failedOutputSha256:latest.outputSha256, failedControlRouteFingerprint:latest.controlRouteFingerprint,method:'deterministic_local_mask_color',continuationImageIndices:[4,5,6],authorization:await bind('authorization.json'),correctedImage,pixelReviews:[await bind('review-a.json'),await bind('review-b.json')],producerId:'producer'};
 return {root,input,put,bind,latest};
}
test('resolves only image continuation, preserves failed records and terminal generic gate, idempotent',async t=>{
 const {root,input,latest}=await fixture(t);
 const receipt=await resolveImageGenerationFailure(root,input);
 assert.equal(receipt.status,'VERIFIED_RESOLVED_IMAGE_ONLY'); assert.equal(receipt.failedOutputCount,2);
 const ledger=JSON.parse(await readFile(join(root,'runs/generation-failure-ledger.json')));
 assert.equal(ledger.events.length,2); const {imageResolution,...preserved}=ledger.events[1]; assert.deepEqual(preserved,latest);
 assert.equal(ledger.status,'TERMINATED_FAILURE_LIMIT_EXCEEDED');
 await assert.rejects(assertGenerationFailureGate(root,{}),/failure limit/);
 assert.deepEqual(await resolveImageGenerationFailure(root,input),receipt);
 assert.equal((await assertImageContinuationAllowed(root,4)).allowed,true);
 await assert.rejects(assertImageContinuationAllowed(root,3),/only original/);
 await writeFile(join(root,'review-a.json'),'changed review');
 await assert.rejects(assertImageContinuationAllowed(root,5),/digest changed/);
 // Restore the report bytes so altered immutable-input assertion is isolated.
 await writeFile(join(root,'review-a.json'),JSON.stringify({kind:'image_actual_pixel_review',decision:'PASS',actualPixelsViewed:true,correctedImageSha256:input.correctedImage.sha256,observedRegions:['waistband and full rear panel'],reviewerId:'a'},null,2)+'\n');
 await assert.rejects(resolveImageGenerationFailure(root,{...input,producerId:'changed'}),/immutable/);
});
test('rejects missing or altered exact media digests',async t=>{
 const {root,input}=await fixture(t);
 await assert.rejects(resolveImageGenerationFailure(root,{...input,correctedImage:{path:'missing.png',sha256:'c'.repeat(64)}}),/ENOENT/);
 await writeFile(join(root,'corrected.png'),'altered');
 await assert.rejects(resolveImageGenerationFailure(root,input),/digest changed/);
});
test('rejects generic PASS, nonindependent reviews, changed authorization, stale failure',async t=>{
 const {root,input,put,bind}=await fixture(t);
 await put('review-a.json',{kind:'image_actual_pixel_review',decision:'PASS'});
 await assert.rejects(resolveImageGenerationFailure(root,{...input,pixelReviews:[await bind('review-a.json'),input.pixelReviews[1]]}),/actual corrected pixels/);
 await assert.rejects(resolveImageGenerationFailure(root,{...input,pixelReviews:[input.pixelReviews[1],input.pixelReviews[1]]}),/distinct/);
 await assert.rejects(resolveImageGenerationFailure(root,{...input,failureEventId:'old'}),/latest/);
 await put('authorization.json',{actor:'human',decision:'approved'});
 await assert.rejects(resolveImageGenerationFailure(root,input),/digest changed/);
 await assert.rejects(resolveImageGenerationFailure(root,{...input,authorization:await bind('authorization.json')}),/exact human/);
});
test('rejects cap downgrade and authorization expanding video or remaining images',async t=>{
 const {root,input,put,bind}=await fixture(t);
 await assert.rejects(resolveImageGenerationFailure(root,{...input,continuationImageIndices:[3,4,5,6]}),/only remaining/);
 await put('reviews/remake-v2-generation-policy.json',{kind:'project_generation_policy',decision:'approved',actor:'human',projectId:'image-test',qualityFailurePolicy:{maxFailedGeneratedOutputs:2,automaticPaidRetryAllowed:false},approvalEvidence:'authorization.json'});
 await assert.rejects(resolveImageGenerationFailure(root,input),/cap3/);
 const auth=JSON.parse(await readFile(join(root,'authorization.json'))); auth.videoAuthorized=true;
 await put('authorization.json',auth);
 await assert.rejects(resolveImageGenerationFailure(root,{...input,authorization:await bind('authorization.json')}),/exact human/);
});
