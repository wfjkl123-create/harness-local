import { assertSharedExecutionSettings } from './shared-execution-requirements-service.js';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join, resolve, relative, isAbsolute, sep } from 'node:path';
import { runProcess } from '../adapters/process-runner.js';
import { readJson } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { recoverJsonTransactions, commitJsonTransaction } from '../storage/transaction-journal.js';
import { assertExecutionControlContract, executionControlFingerprint } from '../domain/execution-control-contract.js';
import { requireExecutionControlEvidence } from './execution-control-evidence-service.js';
import { assertGenerationFailureGate, recordGenerationRemediation } from './generation-failure-service.js';
import { additionalAttemptClaimWrites } from './libtv-additional-attempt-service.js';
import { redact } from '../config/env.js';
import { prepareExecutionLedgerAppend } from './execution-ledger-service.js';

const sha = value => createHash('sha256').update(value).digest('hex');
const hash = value => sha(JSON.stringify(value));
const safeId = value => { if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value ?? '')) throw new Error('unsafe experiment identifier'); return value; };
function inside(root,p){ const r=relative(resolve(root),resolve(root,p));if(isAbsolute(p)||r==='..'||r.startsWith(`..${sep}`))throw new Error('experiment path escapes project');return resolve(root,p); }
async function file(root,p){return readFile(inside(root,p));}
export function reviewedExperimentRawRequest(node,bindings){return {nodeKey:node.nodeKey,params:node.data.params,inputs:bindings};}
function assertNode(node,raw,expected){
  if(node.nodeKey!==expected)throw new Error('invalid experiment node');
  const started=value=>value&&typeof value==='object'&&Object.entries(value).some(([key,child])=>
    (['taskId','task_id'].includes(key)&&child!==null&&child!==undefined&&child!=='')
    ||(['loading','isGenerating'].includes(key)&&[true,1,'1','true'].includes(child))
    ||(['status','taskStatus','task_status','recognizeStatus','recognize_status'].includes(key)
      &&[1,'1','QUEUED','QUEUE','PENDING','RUNNING','PROCESSING','GENERATING','RECOGNIZING','SUBMITTED'].includes(typeof child==='string'?child.toUpperCase():child))
    ||started(child));
  const nonempty=value=>value!==null&&value!==undefined&&(Array.isArray(value)?value.length>0:typeof value==='object'?Object.keys(value).length>0:value!=='');
  if(started(node)||[node.data?.url,node.data?.results,node.results,node.data?.outputs,node.outputs].some(nonempty))throw new Error('reviewed node already has task, output or queued/busy state');
  const p=raw.params;
  if(p.model!=='Wan 3.0'||p.modeType!=='mixed2video'||p.count!==1||p.settings?.duration!==4||p.settings.ratio!=='9:16'||p.settings.resolution!=='480P'||!['on','off'].includes(p.settings.enableSound)||p.advancedSettings?.extendPrompt!==0||p.imageList?.length!==5||p.videoList?.length||p.audioList?.length||p.multi_shots!==undefined||p.settings.multi_shots!==undefined||node.data.taskInfo||node.taskInfo||(node.data.url??[]).length||node.data.loading||node.data.isGenerating)throw new Error('reviewed Wan experiment has unsupported settings or existing task/output');
}
async function inspect(root,input,{runner=runProcess}={}){
  const contract=await readJson(inside(root,input.contractPath));
  const auth=await readJson(inside(root,input.authorizationPath));
  const bindings=await readJson(inside(root,input.bindingsPath));
  if(auth.actor!=='human'||auth.nodeKey!==contract.nodeKey||auth.rawRequestFingerprint!==contract.fingerprint||auth.maxNewSubmissions!==1||auth.acceptedPotentialAdditionalCharge!==true||auth.automaticRetryAllowed!==false||!auth.userMessage?.includes('我已审阅，批准提交此节点')||!auth.userMessage.includes('接受一次六色生成实验')||sha(await file(root,auth.reviewFile))!==auth.reviewSha256)throw new Error('exact informed experiment authorization missing or changed');
  if(!/^[a-f0-9]{32}$/.test(input.projectUuid)||!/^[a-f0-9-]{36}$/.test(contract.nodeKey))throw new Error('invalid canvas identity');
  const state=await readJson(join(root,'project-state.json'));
  if(contract.imageInputs?.length!==5||bindings.length!==5)throw new Error('five exact locked images required');
  for(const [index,image] of contract.imageInputs.entries()){
    const artifact=state.artifacts.find(a=>a.id===image.id&&a.status==='locked'&&!a.invalidatedByScopeRevisionId);
    if(!artifact||artifact.sha256!==image.sha256||artifact.path!==image.path||bindings[index].id!==image.id||bindings[index].sha256!==image.sha256||sha(await file(root,image.path))!==image.sha256)throw new Error('locked image identity or bytes drift');
  }
  if(sha(await file(root,input.promptPath))!==contract.promptSha256)throw new Error('prompt bytes drift');
  const out=await runner('libtv',['node',contract.nodeKey,'-p',input.projectUuid],{cwd:root,env:{NODE_USE_ENV_PROXY:'1'}});
  if(out.code!==0)throw new Error('official node readback failed; no paid submission');
  const node=JSON.parse(out.stdout),raw=reviewedExperimentRawRequest(node,bindings);
  assertNode(node,raw,contract.nodeKey);
  const shared = assertSharedExecutionSettings({resolution:raw.params.settings.resolution,enableSound:raw.params.settings.enableSound}, {projectId:state.projectId,scopeId:input.segmentId,executionRequirementOverrides:input.executionRequirementOverrides,requireExplicit:true});
  if(hash(raw)!==contract.fingerprint)throw new Error('reviewed raw fingerprint drift');
  await file(root,input.schemaPath);
  if(input.reviews?.length!==3||new Set(input.reviews.map(r=>r.path)).size!==3)throw new Error('three independent experiment reviews required');
  const executorFileSha256=sha(await readFile(new URL(import.meta.url)));
  const reviewers=new Set();let boundaryBound=false;for(const ref of input.reviews){const bytes=await file(root,ref.path),r=JSON.parse(bytes);const reviewer=r.agentTaskId??r.reviewer;
    if(sha(bytes)!==ref.sha256||(r.decision??r.result)!=='PASS'||r.rawRequestFingerprint!==contract.fingerprint||!reviewer||(r.blockerCount??r.materialInputErrors?.length??0)!==0)throw new Error('independent final experiment review missing or FAIL');
    if(r.executorFileSha256){if(r.executorFileSha256!==executorFileSha256)throw new Error('final boundary executor SHA drift');boundaryBound=true;}
    reviewers.add(reviewer);}
  if(reviewers.size!==3)throw new Error('three distinct independent agents required');
  if(!boundaryBound)throw new Error('final boundary review must bind exact executor bytes');
  const control=assertExecutionControlContract({version:1,plannedShotCount:6,generatedUnitShotCount:6,executionUnitStrategy:'user_authorized_reference_multi_shot',requiresIndependentShotControl:false,platformCapability:{surface:'LibTV Wan 3.0 reviewed canvas experiment',profileId:'wan-3-libtv-v1',parameter:'multi_shots',exposed:false,enabled:false,evidence:input.schemaPath},userAuthorization:{artifactPath:input.authorizationPath,sha256:sha(await file(root,input.authorizationPath)),segmentId:input.segmentId,controlRoute:'reference_images_plus_prompt_timecodes'}});
  const fp={kind:'reviewed_canvas_experiment_fingerprint',rawRequestFingerprint:contract.fingerprint,executorFileSha256,generationContract:{provider:'libtv',model:'Wan 3.0',projectUuid:input.projectUuid,nodeName:node.data.name,modeType:'mixed2video',request:{duration:4,ratio:'9:16',resolution:'480P',count:1,enableSound:shared.generatedAudio,extendPrompt:0}},executionControlContract:control,authorizationSha256:control.userAuthorization.sha256,reviews:input.reviews,inputs:contract.imageInputs,promptSha256:contract.promptSha256};if(Object.keys(shared.executionRequirementOverrides).length)fp.executionRequirements=shared;fp.sha256=hash(fp);
  await requireExecutionControlEvidence(root,fp);
  return {fingerprint:fp,node,raw,auth};
}
export async function prepareReviewedCanvasExperiment(root,input,options={}){
  const current=await inspect(root,input,options);
  const ledger=await readJson(join(root,'runs/generation-failure-ledger.json')).catch(e=>e.code==='ENOENT'?null:Promise.reject(e));
  if(ledger?.status==='AWAITING_HUMAN_REVIEW_AFTER_REWORK'){
    const latest=ledger.events.at(-1);
    await recordGenerationRemediation(root,{rootCauseKey:latest.rootCauseKey,failedControlRouteFingerprint:latest.controlRouteFingerprint,replacementControlRouteFingerprint:executionControlFingerprint(current.fingerprint.executionControlContract),note:`Current direct human authorization ${input.authorizationPath}; Wan model plus five-image/no-video six-color experiment differs from prior route. No cut or fidelity guarantee.`},{id:`remediation-${input.id}`});
  }
  await assertGenerationFailureGate(root,current.fingerprint);
  const now=new Date().toISOString(),id=safeId(input.id),approvalId=`approval-${id}`;
  const prep={id,kind:'libtv_canvas_preparation',scope:'explicit_reviewed_canvas_experiment_only',status:'READY_FOR_USER_CANVAS_GENERATION',segmentId:input.segmentId,projectUuid:input.projectUuid,nodeKey:current.node.nodeKey,nodeName:current.node.data.name,fingerprint:current.fingerprint,paidGenerationTriggered:false,outputs:[],taskId:null,verification:{checkedAt:now,diffs:[],snapshot:current.node.data.params},rawRequest:current.raw,sourceInput:input,businessAccepted:false,createdAt:now};
  const approval={id:approvalId,kind:'paid_generation_approval',actor:'human',decision:'approved',executor:'libtv',segmentId:input.segmentId,maxPaidAttempts:1,fingerprint:current.fingerprint,preparedNodeKey:prep.nodeKey,canvasPreparationRunId:id,note:current.auth.userMessage,userAuthorizationPath:input.authorizationPath,createdAt:now,scope:'current reviewed canvas experiment only'};
  await withProjectLock(root,async()=>{await recoverJsonTransactions(root);for(const p of [join(root,'runs',`${id}.json`),join(root,'reviews',`${approvalId}.json`)])await readJson(p).then(()=>{throw new Error('experiment preparation or approval already exists');},e=>{if(e.code!=='ENOENT')throw e;});await commitJsonTransaction(root,`prepare-${id}`,[{path:join(root,'runs',`${id}.json`),value:prep},{path:join(root,'reviews',`${approvalId}.json`),value:approval}]);});
  return {preparation:prep,approval};
}
export async function executeReviewedCanvasExperiment(root,{preparationRunId,additionalAttemptGrantId},options={}){
  const prep=await readJson(join(root,'runs',`${safeId(preparationRunId)}.json`));
  if(prep.scope!=='explicit_reviewed_canvas_experiment_only'||prep.status!=='READY_FOR_USER_CANVAS_GENERATION')throw new Error('not a ready reviewed experiment');
  const current=await inspect(root,prep.sourceInput,options);
  if(current.fingerprint.sha256!==prep.fingerprint.sha256)throw new Error('prepared experiment fingerprint drift');
  await assertGenerationFailureGate(root,current.fingerprint);
  const runner=options.runner??runProcess,id=`libtv-video-${randomUUID()}`,now=new Date().toISOString();
  let run;
  await withProjectLock(root,async()=>{
    await recoverJsonTransactions(root);
    await assertGenerationFailureGate(root,current.fingerprint);
    const approval=await readJson(join(root,'reviews',`approval-${safeId(preparationRunId)}.json`));
    if(approval.consumedByRunId||approval.kind!=='paid_generation_approval'||approval.actor!=='human'||approval.decision!=='approved'
      ||approval.executor!=='libtv'||approval.maxPaidAttempts!==1||approval.segmentId!==prep.segmentId
      ||approval.preparedNodeKey!==prep.nodeKey||approval.canvasPreparationRunId!==prep.id
      ||approval.userAuthorizationPath!==prep.sourceInput.authorizationPath||approval.note!==current.auth.userMessage
      ||approval.fingerprint.sha256!==current.fingerprint.sha256)throw new Error('experiment approval consumed or changed');
    const owner=await readJson(join(root,'runs/libtv-video-owner.json'));
    if(owner.runId!==current.auth.acceptedOldUncertainRunId)throw new Error('informed consent does not cover the current uncertain owner');
    const extra=await additionalAttemptClaimWrites(root,{owner,input:{additionalAttemptGrantId,preparedNodeKey:prep.nodeKey,canvasPreparationRunId:prep.id},current,approval,runId:id,now});
    run={id,kind:'libtv_video',scope:'explicit_reviewed_canvas_experiment_only',status:'SUBMITTING',segmentId:prep.segmentId,projectUuid:prep.projectUuid,nodeKey:prep.nodeKey,nodeName:prep.nodeName,preparedNodeKey:prep.nodeKey,canvasPreparationRunId:prep.id,paidApprovalId:approval.id,additionalAttemptGrantId,fingerprint:current.fingerprint,taskId:null,outputs:[],businessAccepted:false,commands:[['node',prep.nodeKey,'-p',prep.projectUuid,'--run']],createdAt:now,updatedAt:now};
    const ledger=await prepareExecutionLedgerAppend(root,{type:'generation.claimed',occurredAt:now,actor:{kind:'system',id:null},segmentId:prep.segmentId,
      correlationId:id,causationId:approval.id,idempotencyKey:`generation.claimed:${approval.id}`,
      references:[{kind:'generation_run',id,path:`runs/${id}.json`},{kind:'paid_generation_approval',id:approval.id,path:`reviews/${approval.id}.json`}],
      facts:{runId:id,approvalId:approval.id,fingerprintSha256:current.fingerprint.sha256,executor:'libtv',projectUuid:prep.projectUuid,nodeName:prep.nodeName}});
    await commitJsonTransaction(root,`claim-${id}`,[...extra,...ledger.writes,{path:join(root,'reviews',`${approval.id}.json`),value:{...approval,consumedByRunId:id,consumedAt:now}},{path:join(root,'runs',`${id}.json`),value:run},{path:join(root,'runs/libtv-video-owner.json'),value:{runId:id,status:'ACTIVE',ownerToken:randomUUID(),updatedAt:now}}]);
  });
  let out;
  try{out=await runner('libtv',run.commands[0],{cwd:root,env:{NODE_USE_ENV_PROXY:'1'}});}catch(error){out={code:-1,stdout:'',stderr:String(error?.message??'CLI runner failed')};}
  let result=null;try{result=JSON.parse(out.stdout);}catch{}
  // An exit code alone does not prove successful generation. Retain uncertainty
  // until an official node/result readback can reconcile the exact task.
  const success=out.code===0&&result;
  const safeText=value=>redact(String(value??'')).split(/\r?\n/).map(line=>/\b(?:authorization|cookie|token|password|secret|api[_-]?key)\b|\bBearer\s|\bsk-[A-Za-z0-9_-]+/i.test(line)?'[REDACTED credential-bearing line]':line).join('\n').slice(0,8192);
  let safeResult=null;try{safeResult=result?JSON.parse(safeText(JSON.stringify(result))):null;}catch{}
  run={...run,status:success?'SUBMISSION_RETURNED_NEEDS_RESULT_READBACK':'UNCERTAIN',cliExitCode:out.code,
    cliResult:safeResult,
    cliDiagnostics:{stdout:safeText(out.stdout),stderr:safeText(out.stderr)},paidGenerationTriggered:true,updatedAt:new Date().toISOString()};
  await withProjectLock(root,async()=>{const owner=await readJson(join(root,'runs/libtv-video-owner.json'));if(owner.runId!==id)throw new Error('experiment owner drift');await commitJsonTransaction(root,`outcome-${id}`,[{path:join(root,'runs',`${id}.json`),value:run},{path:join(root,'runs/libtv-video-owner.json'),value:{...owner,status:'UNCERTAIN',updatedAt:run.updatedAt}}]);});
  return run;
}
