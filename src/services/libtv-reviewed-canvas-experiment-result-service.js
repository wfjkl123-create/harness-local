import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join, resolve, relative, isAbsolute, sep } from 'node:path';
import { runProcess } from '../adapters/process-runner.js';
import { readJson } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';
import { prepareExecutionLedgerAppend } from './execution-ledger-service.js';

const sha=value=>createHash('sha256').update(value).digest('hex');
const hash=value=>sha(JSON.stringify(value));
const safeId=value=>{if(!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value??''))throw new Error('invalid experiment result run id');return value;};
function inside(root,p){if(typeof p!=='string'||isAbsolute(p))throw new Error('result paths must be project-relative');const r=relative(resolve(root),resolve(root,p));if(r==='..'||r.startsWith(`..${sep}`))throw new Error('result path escapes project');return resolve(root,p);}

// Finalizes only technical task/file completion. This neither approves visual
// quality nor touches the older uncertain attempt or its archived owner.
export async function finalizeReviewedCanvasExperimentResult(root,input,{runner=runProcess}={}){
  const runPath=join(root,'runs',`${safeId(input.runId)}.json`),run=await readJson(runPath);
  if(run.kind!=='libtv_video'||run.scope!=='explicit_reviewed_canvas_experiment_only'
    ||!['SUBMISSION_RETURNED_NEEDS_RESULT_READBACK','UNCERTAIN'].includes(run.status)||run.paidGenerationTriggered!==true
    ||run.outputs?.length)throw new Error('not an unfinished paid reviewed-canvas experiment');
  const expectedCommand=['node',run.nodeKey,'-p',run.projectUuid,'--run'];
  if(run.commands?.length!==1||JSON.stringify(run.commands[0])!==JSON.stringify(expectedCommand))throw new Error('result lacks one exact reviewed-node invocation');
  const prep=await readJson(join(root,'runs',`${safeId(run.canvasPreparationRunId)}.json`));
  const bytes=await readFile(inside(root,input.readbackPath)),readbackSha256=sha(bytes),node=JSON.parse(bytes);
  if(input.expectedReadbackSha256&&input.expectedReadbackSha256!==readbackSha256)throw new Error('official readback bytes drift');
  const task=node.data?.taskInfo,urls=node.data?.url;
  if(node.nodeKey!==run.nodeKey||node.data?.type!=='video'||!task||String(task.taskId??'').trim()===''
    ||task.status!==2||task.loading!==false||task.progressPercent!==100
    ||!Array.isArray(urls)||urls.length!==1||typeof urls[0]!=='string'||!urls[0].startsWith('https://'))throw new Error('official exact node is not a completed one-output video task');
  const raw={nodeKey:node.nodeKey,params:node.data.params,inputs:prep.rawRequest?.inputs};
  if(hash(raw)!==run.fingerprint?.rawRequestFingerprint||hash(raw)!==hash(prep.rawRequest)
    ||prep.nodeKey!==run.nodeKey||prep.fingerprint?.sha256!==run.fingerprint?.sha256)throw new Error('post-generation reviewed request drift');
  const returnedTask=run.cliResult?.taskId??run.cliResult?.data?.taskInfo?.taskId;
  const returnedUrls=run.cliResult?.data?.url;
  if((returnedTask&&String(returnedTask)!==String(task.taskId))||(run.taskId&&String(run.taskId)!==String(task.taskId))
    ||(returnedUrls&&JSON.stringify(returnedUrls)!==JSON.stringify(urls)))throw new Error('returned task or output URL differs from official readback');
  const outputPath=inside(root,input.outputPath),outputSha256=sha(await readFile(outputPath));
  if(!/^[a-f0-9]{64}$/.test(input.expectedOutputSha256??'')||input.expectedOutputSha256!==outputSha256)throw new Error('downloaded local output SHA mismatch');
  const probe=await runner('ffprobe',['-v','error','-show_entries','format=duration:stream=codec_type,width,height,avg_frame_rate,nb_frames','-of','json',outputPath],{cwd:root});
  if(probe.code!==0)throw new Error('ffprobe could not validate downloaded output');
  const metadata=JSON.parse(probe.stdout),videos=metadata.streams?.filter(s=>s.codec_type==='video')??[],duration=Number(metadata.format?.duration);
  // Older recorded experiments were explicitly silent; preserve their result reconciliation.
  const expectsAudio = run.fingerprint.generationContract?.request?.enableSound === true;
  const hasAudio = metadata.streams?.some(s=>s.codec_type==='audio') === true;
  if(videos.length!==1||videos[0].width!==480||videos[0].height!==854||!Number.isFinite(duration)||Math.abs(duration-4)>0.05
    ||hasAudio!==expectsAudio)throw new Error('downloaded experiment must match its four-second 480x854 audio contract');
  return withProjectLock(root,async()=>{
    await recoverJsonTransactions(root);
    const latest=await readJson(runPath),ownerPath=join(root,'runs','libtv-video-owner.json'),owner=await readJson(ownerPath);
    const approval=await readJson(join(root,'reviews',`${safeId(run.paidApprovalId)}.json`));
    const grant=await readJson(join(root,'reviews',`${safeId(run.additionalAttemptGrantId)}.json`));
    if(hash(latest)!==hash(run)||owner.runId!==run.id||!['ACTIVE','UNCERTAIN'].includes(owner.status)
      ||approval.consumedByRunId!==run.id||approval.fingerprint?.sha256!==run.fingerprint.sha256
      ||grant.consumedByRunId!==run.id||sha(await readFile(outputPath))!==outputSha256
      ||sha(await readFile(inside(root,input.readbackPath)))!==readbackSha256)throw new Error('experiment result ownership, consumed approval or evidence changed');
    const now=new Date().toISOString();
    const completed={...run,status:'SUCCESS',taskId:String(task.taskId),businessAccepted:false,
      outputs:[{path:input.outputPath,sha256:outputSha256,nodeKey:run.nodeKey,taskId:String(task.taskId),sourceUrl:urls[0],width:480,height:854,duration}],
      resultEvidence:{readbackPath:input.readbackPath,readbackSha256,metadata,completionKind:'technical_output_only_no_visual_acceptance'},updatedAt:now};
    const ledger=await prepareExecutionLedgerAppend(root,{type:'generation.succeeded',occurredAt:now,actor:{kind:'system',id:null},segmentId:run.segmentId,
      correlationId:run.id,causationId:run.paidApprovalId,idempotencyKey:`generation.succeeded:${run.id}`,
      references:[{kind:'generation_run',id:run.id,path:`runs/${run.id}.json`},{kind:'generated_video',id:run.nodeKey,path:input.outputPath,sha256:outputSha256}],
      facts:{runId:run.id,taskId:String(task.taskId),fingerprintSha256:run.fingerprint.sha256,status:'SUCCESS',executor:'libtv',businessAccepted:false}});
    await commitJsonTransaction(root,`complete-${run.id}`,[{path:runPath,value:completed},{path:ownerPath,value:{...owner,status:'RELEASED',releasedAt:now}},...ledger.writes]);
    return completed;
  });
}
