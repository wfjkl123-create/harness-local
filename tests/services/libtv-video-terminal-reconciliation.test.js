import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {reconcileVerifiedLibTvTerminalFailure} from '../../src/services/libtv-video-reconciliation-service.js';
import {runReconcileLibTvRun} from '../../src/commands/reconcile-libtv-run.js';
const nodeKey='e53f95f7-0d32-41d8-b420-bf104204230d',runId='run-failed',taskId='20261015111603536568731',fp='a'.repeat(64);
async function fixture(t,change=()=>{}) {
 const root=await mkdtemp(join(tmpdir(),'libtv-terminal-'));t.after(()=>rm(root,{recursive:true,force:true}));for(const d of ['runs','reviews','evidence'])await mkdir(join(root,d));
 const run={id:runId,kind:'libtv_video',status:'UNCERTAIN',nodeKey,taskId:null,outputs:[],projectUuid:'project',nodeName:'H2-A',paidApprovalId:'paid',fingerprint:{sha256:fp},commands:[{executable:'libtv',args:['node',nodeKey,'-p','project','--run'],exitCode:1}],cliFailureDiagnostic:{path:'evidence/diagnostic.json',commandIndex:0}};
 const owner={runId,status:'UNCERTAIN'},approval={kind:'paid_generation_approval',actor:'human',decision:'approved',consumedByRunId:runId,maxPaidAttempts:1,fingerprint:{sha256:fp}};
 const result={nodeKey,nodeType:'video',taskId,status:3,data:{type:'video',name:'H2-A',url:[],taskInfo:{taskId,status:3,loading:false,progressPercent:100,failedReason:'failed; refund promised'}}};
 const diagnostic={kind:'libtv_cli_failure_diagnostics_v1',runId,fingerprintSha256:fp,command:'node',exitCode:1};
 change({run,owner,approval,result,diagnostic});diagnostic.stdout=JSON.stringify(result);const bytes=JSON.stringify(diagnostic);run.cliFailureDiagnostic.sha256=createHash('sha256').update(bytes).digest('hex');
 for(const [p,v]of Object.entries({'runs/run-failed.json':run,'runs/libtv-video-owner.json':owner,'reviews/paid.json':approval}))await writeFile(join(root,p),JSON.stringify(v));await writeFile(join(root,'evidence/diagnostic.json'),bytes);return {root,run};
}
test('system terminal reconciliation records actual task, preserves approval and command evidence, releases only owner',async t=>{
 const {root,run}=await fixture(t);const before=await readFile(join(root,'reviews/paid.json'));
 const out=await runReconcileLibTvRun(['--project',root,'--run',runId,'--verified-terminal-failure','--node-key',nodeKey,'--task-id',taskId,'--note','durable stdout verified']);
 assert.equal(out.status,'FAILED');assert.equal(out.taskId,taskId);assert.equal(out.reconciliation.actor,'system');assert.equal(out.reconciliation.automaticRetryAllowed,false);assert.equal(out.reconciliation.refundVerified,false);assert.deepEqual(out.commands,run.commands);assert.deepEqual(out.cliFailureDiagnostic,run.cliFailureDiagnostic);assert.deepEqual(await readFile(join(root,'reviews/paid.json')),before);assert.equal(JSON.parse(await readFile(join(root,'runs/libtv-video-owner.json'))).status,'RELEASED');
 await assert.rejects(reconcileVerifiedLibTvTerminalFailure(root,{runId,nodeKey,taskId,note:'duplicate'}),/state mismatch/);
});
test('current official CLI short video keys reconcile only against the same durable task and node evidence',async t=>{
 const shortKey='v-CQ5vfW4bsu';
 const {root}=await fixture(t,x=>{x.run.nodeKey=shortKey;x.run.commands[0].args[1]=shortKey;x.result.nodeKey=shortKey;});
 const before=await readFile(join(root,'reviews/paid.json'));
 await assert.rejects(reconcileVerifiedLibTvTerminalFailure(root,{runId,nodeKey:'i-CQ5vfW4bsu',taskId,note:'wrong type'}),/safe run/);
 const out=await runReconcileLibTvRun(['--project',root,'--run',runId,'--verified-terminal-failure','--node-key',shortKey,'--task-id',taskId,'--note','exact current CLI node evidence']);
 assert.equal(out.nodeKey,shortKey);assert.equal(out.taskId,taskId);assert.equal(out.status,'FAILED');
 assert.equal(out.reconciliation.automaticRetryAllowed,false);assert.equal(out.reconciliation.refundVerified,false);
 assert.deepEqual(await readFile(join(root,'reviews/paid.json')),before);
 await assert.rejects(reconcileVerifiedLibTvTerminalFailure(root,{runId,nodeKey:shortKey,taskId,note:'duplicate'}),/state mismatch/);
});
test('human-delegated terminal confirmation accepts a short video key and preserves current CLI evidence',async t=>{
 const shortKey='v-CQ5vfW4bsu';
 const {root}=await fixture(t,x=>{x.run.nodeKey=shortKey;x.run.commands[0].args[1]=shortKey;x.result.nodeKey=shortKey;});
 const before=await readFile(join(root,'reviews/paid.json'));
 await assert.rejects(runReconcileLibTvRun(['--project',root,'--run',runId,'--confirmed-terminal-failure','--node-key','i-CQ5vfW4bsu','--task-id',taskId,'--failure-reason','failed','--note','delegated CLI check']),/node key/);
 const out=await runReconcileLibTvRun(['--project',root,'--run',runId,'--confirmed-terminal-failure','--node-key',shortKey,'--task-id',taskId,'--failure-reason','failed; refund unverified','--evidence','evidence/diagnostic.json','--note','user delegated current CLI verification']);
 assert.equal(out.status,'FAILED');assert.equal(out.terminalFailure.taskId,taskId);
 assert.equal(out.reconciliation.evidencePath,'evidence/diagnostic.json');assert.match(out.reconciliation.evidenceSha256,/^[a-f0-9]{64}$/);
 assert.deepEqual(await readFile(join(root,'reviews/paid.json')),before);
 assert.equal(JSON.parse(await readFile(join(root,'runs/libtv-video-owner.json'))).status,'RELEASED');
});
for(const [label,change]of [
 ['wrong owner',x=>x.owner.runId='other'],['wrong approval fingerprint',x=>x.approval.fingerprint.sha256='b'.repeat(64)],['unconsumed approval',x=>delete x.approval.consumedByRunId],['nonhuman approval',x=>x.approval.actor='system'],['wrong run command node',x=>x.run.commands[0].args[1]='other'],['wrong run command project',x=>x.run.commands[0].args[3]='other'],['duplicate run',x=>x.run.commands.push(x.run.commands[0])],['successful command',x=>x.run.commands[0].exitCode=0],['wrong diagnostic run',x=>x.diagnostic.runId='other'],['wrong diagnostic fingerprint',x=>x.diagnostic.fingerprintSha256='b'.repeat(64)],['wrong stdout task',x=>x.result.taskId='9'],['wrong nested task',x=>x.result.data.taskInfo.taskId='9'],['wrong stdout node',x=>x.result.nodeKey='other'],['in-progress task',x=>x.result.data.taskInfo.status=1],['loading task',x=>x.result.data.taskInfo.loading=true],['output exists',x=>x.result.data.url=['https://example.invalid/a.mp4']],['existing local output',x=>x.run.outputs=['x']],['existing tracked task',x=>x.run.taskId=taskId]
])test(`reject ${label} without mutation`,async t=>{const {root}=await fixture(t,change);const before=await readFile(join(root,'runs/run-failed.json')),owner=await readFile(join(root,'runs/libtv-video-owner.json'));await assert.rejects(reconcileVerifiedLibTvTerminalFailure(root,{runId,nodeKey,taskId,note:'verify'}));assert.deepEqual(await readFile(join(root,'runs/run-failed.json')),before);assert.deepEqual(await readFile(join(root,'runs/libtv-video-owner.json')),owner);});
test('tampered durable evidence and ambiguous CLI decisions fail closed',async t=>{const {root}=await fixture(t);await writeFile(join(root,'evidence/diagnostic.json'),'{}');await assert.rejects(reconcileVerifiedLibTvTerminalFailure(root,{runId,nodeKey,taskId,note:'verify'}),/SHA mismatch/);await assert.rejects(runReconcileLibTvRun(['--project',root,'--run',runId,'--note','verify','--verified-terminal-failure','--confirmed-terminal-failure']),/exactly one/);});
