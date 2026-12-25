import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {reconcileExternalManualTaskAfterFailedCli} from '../../src/services/libtv-video-reconciliation-service.js';
import {runReconcileLibTvRun} from '../../src/commands/reconcile-libtv-run.js';
const nodeKey='e53f95f7-0d32-41d8-b420-bf104204230d', runId='run-original', taskId='20261009092203379498731', fp='a'.repeat(64);
async function fixture(t,change=()=>{}) {
 const root=await mkdtemp(join(tmpdir(),'libtv-external-manual-'));t.after(()=>rm(root,{recursive:true,force:true}));for(const dir of ['runs','reviews','evidence'])await mkdir(join(root,dir));
 const args=['node',nodeKey,'-p','project','--run'];
 const commands=Array.from({length:4},(_,i)=>({executable:'libtv',args:['upload',`media${i}`,'-p','project','-t',i<3?'image':'video'],exitCode:i<3?0:1}));
 const run={id:runId,kind:'libtv_video',status:'UNCERTAIN',nodeKey:null,taskId:null,outputs:[],paidApprovalId:'paid-old',fingerprint:{sha256:fp},projectUuid:'project',nodeName:'old-node',commands};
 const owner={status:'UNCERTAIN',runId};const approval={kind:'paid_generation_approval',actor:'human',decision:'approved',maxPaidAttempts:1,consumedByRunId:runId,fingerprint:{sha256:fp}};
 const invocation={kind:'exact_node_live_invocation_observation_v1',actor:'system',originalRunId:runId,paidApprovalId:'paid-old',fingerprintSha256:fp,nodeKey,invocationCount:1,executable:'libtv',args,exitCode:1,status:'UNKNOWN_OR_FAILED_NO_RETRY',terminalResultPath:'evidence/terminal.txt',completedAt:'2026-10-09T01:13:03.119Z'};
 const readback={nodeKey,data:{name:'old-node',url:['https://example.invalid/old-manual.mp4'],taskInfo:{taskId,status:2,tracking:{submittedAtMs:1791508948281,commonParams:{node_uuid:nodeKey,project_uuid:'project',billing_mode:'credits'}}}}};
 const human={kind:'external_manual_generation_confirmation_v1',actor:'human',decision:'confirmed',originalRunId:runId,nodeKey,taskId,userStatement:'是的',submissionOrigin:'user_manual_canvas'};
 const texts={terminal:'',stderr:'ECONNRESET secure TLS api.liblib.tv createThirdAssetCli runSeedanceComplianceCheckCli'};
 change({run,owner,approval,invocation,readback,human,texts});
 const write=async(p,d)=>writeFile(join(root,p),JSON.stringify(d));await write('runs/'+runId+'.json',run);await write('runs/libtv-video-owner.json',owner);await write('reviews/paid-old.json',approval);
 const evidence={};for(const [key,value] of Object.entries({invocation,terminal:texts.terminal,stderr:texts.stderr,readback,humanConfirmation:human})){const path=`evidence/${key==='terminal'?'terminal.txt':key+'.json'}`;const bytes=typeof value==='string'?value:JSON.stringify(value);await writeFile(join(root,path),bytes);evidence[key]={path,sha256:createHash('sha256').update(bytes).digest('hex')};}
 const input={kind:'external_manual_task_after_failed_cli_v1',originalRunId:runId,nodeKey,taskId,evidence};await write('evidence/input.json',input);return {root,run,owner,approval,input};
}
test('official reconciliation separates external success, preserves upload effects/consumed approval, releases only matching owner',async t=>{
 const f=await fixture(t,({run,invocation})=>run.commands.push({executable:'libtv',args:invocation.args,exitCode:1}));const before=await readFile(join(f.root,'reviews/paid-old.json'));
 const out=await runReconcileLibTvRun(['--project',f.root,'--run',runId,'--confirmed-external-manual-task-after-failed-cli','--input','evidence/input.json','--note','Human confirmed old task was manual']);
 assert.equal(out.status,'RECONCILED_EXTERNAL_MANUAL_TASK');assert.equal(out.taskId,null);assert.equal(out.nodeKey,null);assert.deepEqual(out.outputs,[]);assert.deepEqual(out.commands,f.run.commands);assert.equal(out.observedExternalTask.taskId,taskId);assert.equal(out.observedExternalTask.attributedToCli,false);assert.equal(out.reconciliation.successfulImageUploadCount,3);assert.equal(out.reconciliation.paidApprovalRestored,false);assert.equal(out.reconciliation.automaticRetryAllowed,false);assert.deepEqual(await readFile(join(f.root,'reviews/paid-old.json')),before);assert.equal(JSON.parse(await readFile(join(f.root,'runs/libtv-video-owner.json'))).status,'RELEASED');
});
for(const [label,change] of [
 ['wrong run',x=>x.invocation.originalRunId='other'],['wrong task',x=>x.readback.data.taskInfo.taskId='999'],['wrong node',x=>x.readback.nodeKey='00000000-0000-0000-0000-000000000000'],['system human confirmation',x=>x.human.actor='system'],['wrong confirmation task',x=>x.human.taskId='999'],['wrong origin',x=>x.human.submissionOrigin='cli'],['wrong invocation actor',x=>x.invocation.actor='human'],['CLI success',x=>x.invocation.exitCode=0],['nonempty CLI task stdout',x=>x.texts.terminal='task confirmed'],['missing compliance transport',x=>x.texts.stderr='product rejected'],['wrong owner',x=>x.owner.runId='other'],['unconsumed approval',x=>delete x.approval.consumedByRunId],['missing uploaded effects',x=>x.run.commands[0].exitCode=1],['already tracked run task',x=>x.run.taskId=taskId],['task submitted before CLI failed',x=>x.readback.data.taskInfo.tracking.submittedAtMs=1]
])test(`reject ${label} without mutation`,async t=>{const f=await fixture(t,change);const before=await readFile(join(f.root,'runs/'+runId+'.json'));const owner=await readFile(join(f.root,'runs/libtv-video-owner.json'));await assert.rejects(reconcileExternalManualTaskAfterFailedCli(f.root,{runId,note:'confirmed',inputPath:'evidence/input.json'}));assert.deepEqual(await readFile(join(f.root,'runs/'+runId+'.json')),before);assert.deepEqual(await readFile(join(f.root,'runs/libtv-video-owner.json')),owner);});
test('wrong exact evidence SHA and multiple decision flags are rejected',async t=>{const f=await fixture(t);f.input.evidence.stderr.sha256='0'.repeat(64);await writeFile(join(f.root,'evidence/input.json'),JSON.stringify(f.input));await assert.rejects(reconcileExternalManualTaskAfterFailedCli(f.root,{runId,note:'confirmed',inputPath:'evidence/input.json'}),/SHA mismatch/);await assert.rejects(runReconcileLibTvRun(['--project',f.root,'--run',runId,'--note','confirmed','--confirmed-no-side-effects','--confirmed-external-manual-task-after-failed-cli']),/exactly one/);});
