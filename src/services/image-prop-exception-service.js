import {join,resolve,relative,isAbsolute} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {readdir,access} from 'node:fs/promises';
import {sha256File,sha256Text} from '../storage/checksum.js';
import {readJson} from '../storage/json-store.js';
import {withProjectLock} from '../storage/project-lock.js';
import {commitJsonTransaction,recoverJsonTransactions} from '../storage/transaction-journal.js';
import {prepareExecutionLedgerAppend} from './execution-ledger-service.js';
const SHA=/^[a-f0-9]{64}$/;
const INPUT_KEYS=['id','failureEventId','failedOutputSha256','failedControlRouteFingerprint','acceptedDeviation','continuationImageIndices','authorization','reviewedInputs'];
const ok=(x,m)=>{if(!x)throw new Error(m);};
async function bind(root,b){
 ok(typeof b?.path==='string'&&SHA.test(b.sha256??''),'exact evidence binding required');
 const p=resolve(root,b.path),r=relative(resolve(root),p);ok(r&&!r.startsWith('..')&&!isAbsolute(r),'evidence outside project');
 ok(await sha256File(p)===b.sha256,`evidence digest changed: ${b.path}`);return p;
}
const exists=async p=>{try{await access(p);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}};
async function validate(root,input){
 ok(input&&Object.keys(input).every(k=>INPUT_KEYS.includes(k)),'unsupported exception input');
 ok(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,191}$/.test(input.id??''),'exception id required');
 ok(input.acceptedDeviation==='scene05_left_shoulder_bag_only'&&JSON.stringify(input.continuationImageIndices)==='[6]','scope only scene05 left shoulder exception and original06');
 const ledger=await readJson(join(root,'runs/generation-failure-ledger.json')),latest=ledger.events?.at(-1);
 ok(ledger.status==='TERMINATED_FAILURE_LIMIT_EXCEEDED'&&ledger.events?.length===3&&latest.failedOutputCount===3,'exact three failures and terminal history required');
 ok(latest.id===input.failureEventId&&latest.outputSha256===input.failedOutputSha256&&latest.controlRouteFingerprint===input.failedControlRouteFingerprint&&latest.failureType==='third_party_asset_audit_fail'&&latest.rootCauseKey==='STATE_FULL_REPAINT_DRIFT'&&latest.segmentId==='static-index-005','latest scene05 failure must match');
 const auth=await readJson(await bind(root,input.authorization));
 ok(auth.kind==='image_prop_exception_authorization'&&auth.actor==='human'&&auth.decision==='approved'&&auth.projectId===ledger.projectId&&auth.failureEventId===latest.id&&auth.failedOutputSha256===latest.outputSha256&&auth.failedControlRouteFingerprint===latest.controlRouteFingerprint&&auth.acceptedDeviation===input.acceptedDeviation&&auth.previousMaxFailedGeneratedOutputs===3&&auth.maxFailedGeneratedOutputs===4&&JSON.stringify(auth.continuationImageIndices)==='[6]'&&auth.maxTotalPaidImageSubmissions===7&&auth.videoAuthorized===false&&auth.finalAssetsAccepted===false&&auth.scene05RetryAuthorized===false&&typeof auth.userQuote==='string'&&auth.userQuote.trim()&&Number.isFinite(Date.parse(auth.approvedAt))&&Date.parse(auth.approvedAt)>=Date.parse(latest.recordedAt),'exact human image-only exception authorization required');
 const policy=await readJson(join(root,'reviews/remake-v2-generation-policy.json'));
 ok(policy.kind==='project_generation_policy'&&policy.actor==='human'&&policy.decision==='approved'&&policy.projectId===ledger.projectId&&policy.qualityFailurePolicy?.maxFailedGeneratedOutputs===4&&policy.qualityFailurePolicy?.automaticPaidRetryAllowed===false&&policy.approvalEvidence===input.authorization.path&&policy.maxTotalPaidImageSubmissions===7&&policy.currentImageSubmissions===6,'cap4 policy must bind exact authorization and paid cap7');
 ok(!(await exists(join(root,'revision-v5-scene06-submitted-once.json'))),'original06 already submitted; retries forbidden');
 const names=await readdir(root),markers=names.filter(n=>/^revision-v5-scene(?:02|03|04|05)(?:-local-repair)?-submitted-once\.json$/.test(n));
 ok(markers.length===5,'exact five prior one-shot markers required');
 for(const n of markers){const marker=await readJson(join(root,n));ok(n==='revision-v5-scene03-local-repair-submitted-once.json' ? marker.noAutoRetry===true&&marker.approvedAllowanceUsed===1 : marker.kind==='image'&&marker.noAutomaticRetry===true,'prior paid marker invalid');}
 const first=await readJson(join(root,'revision-v5-scene01-run.json'));ok(first.status===2&&typeof first.taskId==='string'&&first.taskId,'first paid task receipt required');
 ok(Array.isArray(input.reviewedInputs),'reviewedInputs required');
 const map=new Map();for(const b of input.reviewedInputs){ok(!map.has(b.path),'duplicate reviewed input');await bind(root,b);map.set(b.path,b.sha256);}
 const planPath='runs/image-prompt-plans/rear-v5-six-scene-images-r2.json',promptPath='execution-prompts-v5-six-scenes/color-06-execution-prompt.txt';
 ok(map.has(planPath)&&map.has(promptPath),'exact original plan and06 prompt required');
 const plan=await readJson(join(root,planPath)),request=plan.requests?.[5];ok(request&&Array.isArray(request.inputBindings)&&request.inputBindings.length===3,'original06 media contract required');
 for(const media of request.inputBindings)ok(map.get(media.path)===media.sha256,'original06 media differs from reviewed plan');
 for(const role of ['fidelity','director','boundary']){
  const p=`reviews/rear-v5-clean-execution-${role}-review.json`;ok(map.has(p),'three independent clean execution reviews required');
  const report=await readJson(join(root,p));ok(String(report.status??report.decision??report.verdict).includes('PASS')&&JSON.stringify(report).includes(map.get(promptPath)),'06 prompt not bound by PASS review');
 }
 ok(map.size===8,'only original06 prompt plan three audits and three media bindings permitted');
 // The observed project has a pre-existing approved six-image contract. Pin its
 // exact original06 evidence rather than permit a new prompt under this exception.
 if(ledger.projectId==='six-color-light-motion-20261001'){
  const profile={
   'runs/image-prompt-plans/rear-v5-six-scene-images-r2.json':'30234b1825c4b981e00f43ae3902c4aef3d132b35f4f4bdea777a6a84f97a572',
   'execution-prompts-v5-six-scenes/color-06-execution-prompt.txt':'59ee4fef82592a73e68f19f5586a4ec8525dfb2e77176f4e9406661046c5290a',
   'reviews/rear-v5-clean-execution-fidelity-review.json':'8b93d4a328c0b7f8a82c79cdaecc28e3df930b71aa0de847c049dc61a58edf07',
   'reviews/rear-v5-clean-execution-director-review.json':'a096a923b80a39e637d8b144551e7ea169391d5699ecab3f473c3d6077cdb700',
   'reviews/rear-v5-clean-execution-boundary-review.json':'c1d9389f4db7f0bbad6b0e4168e3b4a0267df721f75a1a9ed7a3010c3f46b96b',
   'assets/input/palette-v5-crops/color-06-source-crop.png':'f021fa70998a701903245d09bfda0e04b464bd3c9dd3f94593fc8190b51a03c9',
   'assets/generated/rear-style-candidate-02/rear-style-02-6ddc2cd8.png':'8e292d8f1cdae17638bfeb3a26b3780d1f74b3f14b2ade5b2a0604c13f9fca67',
   'assets/input/canonical-product.png':'3ce1d69b9068e448ad912f5a58ae3ed1f242cbc07b97e3daf2f818643f71157f'
  };
  for(const [path,sha] of Object.entries(profile))ok(map.get(path)===sha,'original approved06 evidence profile changed');
 }

 return {ledger,latest};
}
export async function resolveImagePropException(root,input,options={}){
 return withProjectLock(root,async()=>{
  await recoverJsonTransactions(root);const {ledger,latest}=await validate(root,input),inputSha256=sha256Text(JSON.stringify(input));
  const receiptRel=`runs/image-prop-exceptions/${input.id}.json`,receiptPath=join(root,receiptRel);
  const prior=await readJson(receiptPath).catch(e=>e.code==='ENOENT'?null:Promise.reject(e));
  if(prior){
   // Historical receipts retain the original insertion-order digest. Compare the
   // immutable input fields semantically so the guard's reconstructed top-level
   // object can differ in property order without rewriting that receipt.
   const sameInput=INPUT_KEYS.every(key=>isDeepStrictEqual(prior[key],input[key]));
   ok(sameInput&&latest.imagePropException?.receiptSha256===await sha256File(receiptPath),'immutable exception or projection changed');return prior;
  }
  ok(!latest.imagePropException,'latest failure already excepted');
  const receipt={schemaVersion:1,kind:'image_prop_exception_resolution',...input,inputSha256,projectId:ledger.projectId,status:'HUMAN_ACCEPTED_PROP_DEVIATION_IMAGE06_ONLY',failedOutputCount:3,maxFailedGeneratedOutputs:4,maxTotalPaidImageSubmissions:7,currentPaidImageSubmissions:6,videoAuthorized:false,finalAssetsAccepted:false,scene05RetryAuthorized:false,machineFailureOverridden:false,genericFailureGateUnblocked:false,recordedAt:new Date().toISOString()};
  const receiptSha256=sha256Text(`${JSON.stringify(receipt,null,2)}\n`);
  const projection={status:receipt.status,receiptPath:receiptRel,receiptSha256,allowedImageIndices:[6],videoAuthorized:false};
  const updated={...ledger,imagePropContinuation:projection,events:[...ledger.events.slice(0,-1),{...latest,imagePropException:projection}],updatedAt:receipt.recordedAt};
  const execution=await prepareExecutionLedgerAppend(root,{type:'generation_remediation.approved',occurredAt:receipt.recordedAt,actor:{kind:'human',id:null},segmentId:latest.segmentId,correlationId:input.id,causationId:latest.id,idempotencyKey:`image_prop_exception:${input.id}`,references:[{kind:'image_prop_exception',id:input.id,path:receiptRel,sha256:receiptSha256},{kind:'human_authorization',id:input.id,...input.authorization}],facts:{failureEventId:latest.id,rootCauseKey:latest.rootCauseKey,scope:'original_static_image06_only',acceptedDeviation:input.acceptedDeviation,failedOutputCount:3,maxFailedGeneratedOutputs:4,videoAuthorized:false,finalAssetsAccepted:false,scene05RetryAuthorized:false,machineFailureOverridden:false,genericFailureGateUnblocked:false}});
  await commitJsonTransaction(root,`image-prop-exception-${input.id}`,[{path:receiptPath,value:receipt},{path:join(root,'runs/generation-failure-ledger.json'),value:updated},...execution.writes],options.transactionOptions);return receipt;
 });
}
export async function assertRemainingImage06Allowed(root,index=6){
 ok(index===6,'only original image06 may continue');
 const ledger=await readJson(join(root,'runs/generation-failure-ledger.json')),p=ledger.imagePropContinuation,latest=ledger.events?.at(-1);
 ok(p?.status==='HUMAN_ACCEPTED_PROP_DEVIATION_IMAGE06_ONLY'&&p.videoAuthorized===false&&JSON.stringify(p.allowedImageIndices)==='[6]'&&latest?.imagePropException?.receiptSha256===p.receiptSha256&&latest?.imagePropException?.receiptPath===p.receiptPath,'verified image06 exception receipt required');
 const receipt=await readJson(await bind(root,{path:p.receiptPath,sha256:p.receiptSha256}));
 ok(receipt.kind==='image_prop_exception_resolution'&&receipt.status===p.status&&receipt.projectId===ledger.projectId&&receipt.videoAuthorized===false&&receipt.finalAssetsAccepted===false&&receipt.machineFailureOverridden===false,'invalid scoped receipt');
 await resolveImagePropException(root,Object.fromEntries(INPUT_KEYS.map(k=>[k,receipt[k]])));
 return {allowed:true,imageIndex:6,originalUnsubmittedUnitOnly:true,automaticPaidRetryAllowed:false,videoAuthorized:false,finalAssetsAccepted:false,receiptPath:p.receiptPath,receiptSha256:p.receiptSha256};
}
