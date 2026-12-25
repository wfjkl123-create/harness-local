import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { reconcileVerifiedHistoricalLibTvSuccess as reconcile } from '../../src/services/libtv-historical-success-reconciliation-service.js';
import { runReconcileLibTvRun } from '../../src/commands/reconcile-libtv-run.js';

const hash = x => createHash('sha256').update(x).digest('hex');
const runId = 'libtv-video-original', nodeKey = '11111111-1111-4111-a111-111111111111', mediaKey = '22222222-2222-4222-a222-222222222222';
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'historical-libtv-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  async function put(path, value) { await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), typeof value === 'string' ? value : JSON.stringify(value)); }
  await put('media.png', 'fixture-media'); await put('prompt.txt', 'source prompt'); await put('package.json', '{}');
  const request = {duration:14,ratio:'9:16',resolution:'480p',enableSound:true,count:1,searchEnabled:0,autoCompliance:true};
  const fp = {sha256:'a'.repeat(64),generationContract:{request},inputMedia:{images:[{path:'media.png',sha256:hash('fixture-media')}]},promptPath:'prompt.txt',promptSha256:hash('source prompt'),packagePath:'package.json',packageSha256:hash('{}')};
  const snapshot = {model:'Seedance 2.0 VIP',modeType:'mixed2video',settings:{ratio:'9:16',resolution:'480p',duration:14,enableSound:'on',count:1},mixedList:[{label:'i1',mediaType:'image',nodeId:mediaKey}]};
  const params = {model:snapshot.model,modeType:snapshot.modeType,count:1,prompt:`hello {{Node ${mediaKey}}} world`,settings:snapshot.settings,advancedSettings:{search_enabled:0,autoCompliance:1},imageList:[{label:'i1',nodeId:mediaKey}],videoList:[],audioList:[],imageListOrder:[mediaKey],audioListOrder:[],mixedListOrder:[mediaKey]};
  const creation = {id:'create-original',kind:'libtv_canvas_preparation',status:'READY_FOR_USER_CANVAS_GENERATION',nodeKey,nodeName:'original',projectUuid:'project',segmentId:'segment-007',fingerprint:fp,paidGenerationTriggered:false,taskId:null,verification:{diffs:[],snapshot},commands:[{executable:'libtv',args:['node','create','original','--prompt','hello {{Node "i1"}} world'],exitCode:0}]};
  const prepared = {...creation,id:'prepared-original',kind:'libtv_canvas_readback_verification',reusedMediaFromPreparationRunId:creation.id};
  const diagnostic = {kind:'libtv_cli_failure_diagnostics_v1',runId,fingerprintSha256:fp.sha256,command:'node',exitCode:1,stdout:'',stdoutBytes:0,stderr:'poll failed',stderrBytes:11};
  const diagPath = 'diagnostic.json'; await put(diagPath, diagnostic);
  const run = {id:runId,kind:'libtv_video',status:'UNCERTAIN',nodeKey,preparedNodeKey:nodeKey,taskId:null,outputs:[],paidApprovalId:'approval-original',canvasPreparationRunId:prepared.id,projectUuid:'project',nodeName:'original',segmentId:'segment-007',fingerprint:fp,createdAt:'2026-01-01T00:00:00Z',commands:[{executable:'libtv',args:['node',nodeKey,'-p','project','--run'],exitCode:1}],cliFailureDiagnostic:{path:diagPath,sha256:hash(JSON.stringify(diagnostic)),commandIndex:0}};
  const approval = {kind:'paid_generation_approval',actor:'human',decision:'approved',executor:'libtv',maxPaidAttempts:1,consumedByRunId:runId,preparedNodeKey:nodeKey,canvasPreparationRunId:prepared.id,libtvProjectUuid:'project',nodeName:'original',segmentId:run.segmentId,fingerprint:fp,preparedNodeBindingEvidence:{snapshot}};
  const response = {code:0,data:{progresses:[{taskId:'123',status:2,progressPercent:100,startTimeMs:Date.parse('2026-01-01T00:00:10Z'),endTimeMs:Date.parse('2026-01-01T00:01:00Z'),taskResult:JSON.stringify({videos:[{previewPath:`https://libtv-res.liblib.art/sd-gen-save-img/genius_playground/video/[REDACTED]/${'b'.repeat(64)}.mp4`}]})}]}};
  await put('response.json',response);
  const attempt = {taskId:'123',url:'https://api.liblib.tv/api/task/generation/progress',method:'POST',authorization:'explicit user exception',attempts:1,automaticRetry:false,status:'RESPONSE_RECEIVED',httpStatus:200,startedAt:'2026-01-02T00:00:00Z',finishedAt:'2026-01-02T00:00:01Z',responseFile:join(root,'response.json'),responseSha256:hash(JSON.stringify(response))};
  const inflight = {nodeKey,nodeType:'video',name:'original',data:{type:'video',name:'original',action:'video_generate',params,taskInfo:{taskId:'123',status:1,loading:true}}};
  await put(`runs/${runId}.json`,run);await put('runs/libtv-video-owner.json',{status:'UNCERTAIN',runId});await put('reviews/approval-original.json',approval);
  const paths={diagnostic:diagPath,inflight:'inflight.json',attempt:'attempt.json',response:'response.json',prepared:`runs/${prepared.id}.json`,creation:`runs/${creation.id}.json`};
  for(const [key,v] of Object.entries({inflight,attempt,prepared,creation})) await put(paths[key],v);
  const receipt={kind:'libtv_verified_historical_success_v1',runId,taskId:'123',evidence:{}};
  async function bind(key){receipt.evidence[key]={path:paths[key],sha256:hash(await readFile(join(root,paths[key])))};await put('receipt.json',receipt);}
  for(const key of Object.keys(paths)) await bind(key);
  return {root,run,approval,response,inflight,attempt,prepared,creation,put,bind,paths,receipt,invoke:()=>reconcile(root,{runId,note:'exact old success; no adoption',inputPath:'receipt.json'})};
}

test('CLI records historical success atomically and preserves consumed approval/assets; second call refuses',async t=>{
 const f=await fixture(t);const approvalBefore=await readFile(join(f.root,'reviews/approval-original.json'));
 await f.put('project-state.json',{adopted:'later-result'});
 const result=await runReconcileLibTvRun(['--project',f.root,'--run',runId,'--note','bookkeeping only','--verified-historical-success','--input','receipt.json']);
 assert.equal(result.status,'RECONCILED_TERMINAL_SUCCESS');assert.equal(result.taskId,'123');assert.deepEqual(result.outputs,[]);
 assert.equal(result.reconciliation.adopted,false);assert.equal(JSON.parse(await readFile(join(f.root,'runs/libtv-video-owner.json'))).status,'RELEASED');
 assert.deepEqual(await readFile(join(f.root,'reviews/approval-original.json')),approvalBefore);
 assert.deepEqual(JSON.parse(await readFile(join(f.root,'project-state.json'))),{adopted:'later-result'});
 assert.equal(JSON.parse(await readFile(join(f.root,`runs/.reconciliation-history/${runId}-historical-success.json`))).run.status,'UNCERTAIN');
 await assert.rejects(f.invoke,/uncertain/);
});

for(const [name,mutate,pattern] of [
 ['task mismatch',async f=>{f.response.data.progresses[0].taskId='456';await f.put(f.paths.response,f.response);await f.bind('response');f.attempt.responseSha256=f.receipt.evidence.response.sha256;await f.put(f.paths.attempt,f.attempt);await f.bind('attempt');},/terminal task/],
 ['SHA drift',async f=>f.put(f.paths.response,{code:0}),/SHA mismatch/],
 ['owner mismatch',async f=>f.put('runs/libtv-video-owner.json',{status:'UNCERTAIN',runId:'other'}),/owner mismatch/],
 ['not terminal',async f=>{f.response.data.progresses[0].status=1;await f.put(f.paths.response,f.response);await f.bind('response');f.attempt.responseSha256=f.receipt.evidence.response.sha256;await f.put(f.paths.attempt,f.attempt);await f.bind('attempt');},/terminal task/],
 ['approval restored',async f=>{f.approval.consumedByRunId=null;await f.put('reviews/approval-original.json',f.approval);},/approval/],
 ['inflight prompt drift',async f=>{f.inflight.data.params.prompt='changed';await f.put(f.paths.inflight,f.inflight);await f.bind('inflight');},/prompt drift/],
 ['inflight wrong task',async f=>{f.inflight.data.taskInfo.taskId='456';await f.put(f.paths.inflight,f.inflight);await f.bind('inflight');},/inflight task/],
 ['multiple queries',async f=>{f.attempt.attempts=2;await f.put(f.paths.attempt,f.attempt);await f.bind('attempt');},/single query/],
 ['second paid invocation',async f=>{f.run.commands.push(f.run.commands[0]);await f.put(`runs/${runId}.json`,f.run);},/one original/],
 ['media bytes drift',async f=>f.put('media.png','changed'),/media hash/]
]) test(`refuses ${name} without releasing owner`,async t=>{const f=await fixture(t);await mutate(f);await assert.rejects(f.invoke,pattern);assert.equal(JSON.parse(await readFile(join(f.root,'runs/libtv-video-owner.json'))).status,'UNCERTAIN');});

async function replaceDiagnostic(f, mutate) {
 const d=JSON.parse(await readFile(join(f.root,f.paths.diagnostic)));mutate(d);
 await f.put(f.paths.diagnostic,d);await f.bind('diagnostic');
 f.run.cliFailureDiagnostic.sha256=f.receipt.evidence.diagnostic.sha256;
 await f.put(`runs/${runId}.json`,f.run);
}
test('accepts official redacted truncated stderr with raw-byte counter',async t=>{
 const f=await fixture(t);await replaceDiagnostic(f,d=>{d.redaction='known secrets plus full credential-bearing lines; max8192characters per stream';d.stderr='错'.repeat(8192);d.stderrBytes=73780;});
 assert.equal((await f.invoke()).status,'RECONCILED_TERMINAL_SUCCESS');
});
for(const counter of [-1,1.5,'73780']) test(`refuses invalid raw-byte counter ${counter}`,async t=>{
 const f=await fixture(t);await replaceDiagnostic(f,d=>{d.redaction='known secrets plus full credential-bearing lines; max8192characters per stream';d.stderr='错'.repeat(8192);d.stderrBytes=counter;});
 await assert.rejects(f.invoke,/diagnostic mismatch/);
 assert.equal(JSON.parse(await readFile(join(f.root,'runs/libtv-video-owner.json'))).status,'UNCERTAIN');
});
test('refuses safe stderr exceeding official truncation limit',async t=>{
 const f=await fixture(t);await replaceDiagnostic(f,d=>{d.redaction='known secrets plus full credential-bearing lines; max8192characters per stream';d.stderr='x'.repeat(8193);d.stderrBytes=73780;});
 await assert.rejects(f.invoke,/diagnostic mismatch/);
});
