import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { createPreSubmitValidationReconciler, reconcileVerifiedLibTvPreSubmitValidationFailure } from '../../src/services/libtv-pre-submit-validation-reconciliation-service.js';
import { writeJsonAtomic } from '../../src/storage/json-store.js';
const fixtures = new URL('../fixtures/libtv-pre-submit-validation/', import.meta.url);
const hash = b => createHash('sha256').update(b).digest('hex');
async function setup(t, { registrationTls = false, current = false, g03 = false, airport = false, airportPoll = false, airportSixReset = false, g05Poll = false, g06Reset = false, stderrTransform = value => value } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'libtv-validate-reconcile-')); t.after(() => rm(root, { recursive: true, force: true }));
  const selectedFixtures = current ? new URL('current/', fixtures) : fixtures;
  const f = JSON.parse(await readFile(new URL(g06Reset ? 'g06-registration-check-reset/fixture.json' : airportSixReset ? 'airport-six-registration-reset/fixture.json' : g05Poll ? 'g05-poll-reset/fixture.json' : airportPoll ? 'airport-poll-reset/fixture.json' : airport ? 'airport/fixture.json' : g03 ? 'g03/fixture.json' : 'fixture.json', g06Reset || airportSixReset || g05Poll || airportPoll || airport || g03 ? fixtures : selectedFixtures)));
  if (current) {
    f.diagnostic.stderr = stderrTransform(f.diagnostic.stderr);
    f.diagnostic.stderrBytes = Buffer.byteLength(f.diagnostic.stderr);
  }
  if (registrationTls) {
    f.diagnostic = JSON.parse(await readFile(new URL('registration-tls-diagnostic.json', fixtures)));
    f.diagnostic.runId = f.run.id; f.diagnostic.fingerprintSha256 = f.run.fingerprint.sha256;
    f.diagnostic.stderr = stderrTransform(f.diagnostic.stderr); f.diagnostic.stderrBytes = Buffer.byteLength(f.diagnostic.stderr);
  }
  const runPath = `runs/${f.run.id}.json`;
  const files = { [runPath]: f.run, 'runs/libtv-video-owner.json': f.owner, [`runs/${f.run.canvasPreparationRunId}.json`]: f.prepared, [`reviews/${f.run.paidApprovalId}.json`]: f.approval };
  for (const [p,v] of Object.entries(files)) await writeJsonAtomic(join(root,p),v);
  f.independent.run.sha256 = hash(await readFile(join(root,runPath)));
  const evidence = {}, sources = [];
  const add = async (key,path,value) => { await writeJsonAtomic(join(root,path),value); evidence[key]={path,sha256:hash(await readFile(join(root,path)))}; };
  await add('diagnostic',`runs/.libtv-diagnostics/${f.run.id}/cli-failure-${f.run.commands.length}.json`, f.diagnostic);
  f.run.cliFailureDiagnostic.sha256 = evidence.diagnostic.sha256;
  await writeJsonAtomic(join(root,runPath),f.run);
  f.independent.run.sha256 = hash(await readFile(join(root,runPath)));
  f.proof.originalDiagnosticSha256 = evidence.diagnostic.sha256;f.independent.diagnostic.sha256=evidence.diagnostic.sha256;
  await add('proof','reviews/proof.json',f.proof);await add('independentReview','reviews/independent.json',f.independent);
  for (const [key,name] of Object.entries({source:'runGenerationNode',complianceSource:'runSeedanceComplianceCheckCli',thirdAssetSource:'createThirdAssetCli',pollSource:'pollComplianceUntilDoneCli',createSource:'createGenerationTaskCli',...(current?{checkSource:'checkThirdAssetsCli',callerSource:'executeCanvasNodeRunFromDetail',transportSource:'requestJson'}:{})})) {
    const bytes=await readFile(new URL(name+'.txt', selectedFixtures));sources.push(bytes);
    const path='reviews/'+name+'.txt';const {writeFile,mkdir}=await import('node:fs/promises');await mkdir(join(root,'reviews'),{recursive:true});await writeFile(join(root,path),bytes);evidence[key]={path,sha256:hash(bytes)};
  }
  const input={kind:'libtv_verified_pre_submit_validation_failure_v1',runId:f.run.id,nodeKey:f.run.nodeKey,binaryPath:'/offline-test-lib',evidence};await writeJsonAtomic(join(root,'reviews/input.json'),input);
  const binary={bytes:Buffer.concat(sources),sha256:f.proof.binarySha256,mtimeMs:1,ctimeMs:1};
  const reconcile=createPreSubmitValidationReconciler({inspectBinary:async()=>binary});
  const args={runId:f.run.id,nodeKey:f.run.nodeKey,note:'user authorized recovery; system evidence only',inputPath:'reviews/input.json'};
  return {root,f,input,binary,reconcile,args,runPath};
}
test('G06 registration/check reset archives its exact incident and never restores its consumed approval', async t => {
 const x=await setup(t,{current:true,g06Reset:true});
 const approvalPath=join(x.root,'reviews/'+x.f.run.paidApprovalId+'.json');
 const before=await readFile(approvalPath);
 const result=await x.reconcile(x.root,x.args);
 assert.equal(result.status,'RECONCILED_NOT_SUBMITTED');
 assert.equal(result.id,'libtv-video-066fe4ec-49de-49d7-81e5-0852442476b1');
 assert.equal(result.nodeKey,'v-xwk3WpGpTv');
 assert.equal(result.reconciliation.actor,'system');
 assert.equal(result.reconciliation.billingVerified,false);
 assert.equal(result.reconciliation.paidApprovalRestored,false);
 assert.equal(result.reconciliation.automaticRetryAllowed,false);
 assert.deepEqual(await readFile(approvalPath),before);
 const archive=JSON.parse(await readFile(join(x.root,'runs/.reconciliation-history/'+x.f.run.id+'-pre-submit-validation.json')));
 assert.deepEqual(archive.run,x.f.run);
 assert.deepEqual(archive.owner,x.f.owner);
 assert.equal(JSON.parse(await readFile(join(x.root,'runs/libtv-video-owner.json'))).status,'RELEASED');
 await assert.rejects(x.reconcile(x.root,x.args));
});
for(const [name,transform] of [
 ['generation frame',s=>s.replace('createThirdAssetCli','createGenerationTaskCli')],
 ['different check error',s=>s.replace('ECONNRESET','ECONNREFUSED')],
 ['different image',s=>s.replace('i-vyjuKOs5qY','i-vyjuKOs5qZ')],
 ['extra prefix',s=>'untrusted\n'+s]
])test('G06 incident rejects '+name+' even with rebound hashes',async t=>{
 const x=await setup(t,{current:true,g06Reset:true,stderrTransform:transform});
 await assert.rejects(x.reconcile(x.root,x.args),/original validation diagnostic mismatch/);
 assert.equal(JSON.parse(await readFile(join(x.root,'runs/libtv-video-owner.json'))).status,'UNCERTAIN');
});
for(const [name,mutate] of [
 ['different run',x=>{x.args.runId='libtv-video-00000000-0000-0000-0000-000000000000';}],
 ['different node',x=>{x.args.nodeKey='v-AAAAAAAAAA';}],
 ['existing task',x=>{x.f.run.taskId='123';}],
 ['existing output',x=>{x.f.run.outputs=[{url:'offline'}];}],
 ['duplicate generation invocation',x=>{x.f.run.commands.push(x.f.run.commands.at(-1));}],
 ['unrelated binary',x=>{x.binary.sha256='0'.repeat(64);}],
 ['missing transport evidence',x=>{delete x.input.evidence.transportSource;}],
 ['wrong original review',x=>{x.f.independent.run.path='runs/unrelated-run.json';}]
])test('G06 incident rejects '+name+' without releasing owner',async t=>{
 const x=await setup(t,{current:true,g06Reset:true});mutate(x);
 await writeJsonAtomic(join(x.root,x.runPath),x.f.run);
 await writeJsonAtomic(join(x.root,'reviews/independent.json'),x.f.independent);
 x.input.evidence.independentReview.sha256=hash(await readFile(join(x.root,'reviews/independent.json')));
 await writeJsonAtomic(join(x.root,'reviews/input.json'),x.input);
 await assert.rejects(x.reconcile(x.root,x.args));
 assert.equal(JSON.parse(await readFile(join(x.root,'runs/libtv-video-owner.json'))).status,'UNCERTAIN');
});
test('verified validate failure releases owner transactionally, archives originals, never restores approval',async t=>{
 const x=await setup(t);const result=await x.reconcile(x.root,x.args);assert.equal(result.status,'RECONCILED_NOT_SUBMITTED');assert.equal(result.reconciliation.actor,'system');assert.equal(result.reconciliation.automaticRetryAllowed,false);assert.equal(result.reconciliation.paidApprovalRestored,false);assert.equal(result.reconciliation.billingVerified,false);const owner=JSON.parse(await readFile(join(x.root,'runs/libtv-video-owner.json')));assert.equal(owner.status,'RELEASED');const backup=JSON.parse(await readFile(join(x.root,'runs/.reconciliation-history/'+x.f.run.id+'-pre-submit-validation.json')));assert.equal(backup.run.status,'UNCERTAIN');assert.equal(backup.owner.status,'UNCERTAIN');assert.deepEqual(JSON.parse(await readFile(join(x.root,'reviews/'+x.f.run.paidApprovalId+'.json'))),x.f.approval);await assert.rejects(x.reconcile(x.root,x.args));
});

test('G03 fourth-image registration incident reconciles without restoring the consumed approval', async t => {
 const x=await setup(t,{current:true,g03:true});
 const before=await readFile(join(x.root,'reviews/'+x.f.run.paidApprovalId+'.json'));
 const result=await x.reconcile(x.root,x.args);
 assert.equal(result.status,'RECONCILED_NOT_SUBMITTED');
 assert.equal(result.reconciliation.billingVerified,false);
 assert.equal(result.reconciliation.paidApprovalRestored,false);
 assert.deepEqual(await readFile(join(x.root,'reviews/'+x.f.run.paidApprovalId+'.json')),before);
 assert.equal(JSON.parse(await readFile(join(x.root,'runs/libtv-video-owner.json'))).status,'RELEASED');
});

test('airport three-image registration incident releases only its exact owner and preserves consumed approval', async t => {
 const x=await setup(t,{current:true,airport:true});
 const approvalPath=join(x.root,'reviews/'+x.f.run.paidApprovalId+'.json');
 const before=await readFile(approvalPath);
 const result=await x.reconcile(x.root,x.args);
 assert.equal(result.status,'RECONCILED_NOT_SUBMITTED');
 assert.equal(result.nodeKey,'v-K8ewanqqRt');
 assert.equal(result.reconciliation.billingVerified,false);
 assert.equal(result.reconciliation.paidApprovalRestored,false);
 assert.equal(result.reconciliation.automaticRetryAllowed,false);
 assert.deepEqual(await readFile(approvalPath),before);
 const archive=JSON.parse(await readFile(join(x.root,'runs/.reconciliation-history/'+x.f.run.id+'-pre-submit-validation.json')));
 assert.equal(archive.run.status,'UNCERTAIN');
 assert.equal(archive.owner.status,'UNCERTAIN');
 assert.equal(JSON.parse(await readFile(join(x.root,'runs/libtv-video-owner.json'))).status,'RELEASED');
 await assert.rejects(x.reconcile(x.root,x.args));
});

test('airport registration and polling reset releases the exact owner without restoring approval or claiming billing', async t => {
 const x=await setup(t,{current:true,airportPoll:true});
 const approvalPath=join(x.root,'reviews/'+x.f.run.paidApprovalId+'.json');
 const before=await readFile(approvalPath);
 const result=await x.reconcile(x.root,x.args);
 assert.equal(result.status,'RECONCILED_NOT_SUBMITTED');
 assert.equal(result.nodeKey,'v-Xd9VYpcOZG');
 assert.equal(result.reconciliation.actor,'system');
 assert.equal(result.reconciliation.billingVerified,false);
 assert.equal(result.reconciliation.paidApprovalRestored,false);
 assert.equal(result.reconciliation.automaticRetryAllowed,false);
 assert.deepEqual(await readFile(approvalPath),before);
 const archive=JSON.parse(await readFile(join(x.root,'runs/.reconciliation-history/'+x.f.run.id+'-pre-submit-validation.json')));
 assert.equal(archive.run.status,'UNCERTAIN');
 assert.equal(archive.owner.status,'UNCERTAIN');
 assert.equal(JSON.parse(await readFile(join(x.root,'runs/libtv-video-owner.json'))).status,'RELEASED');
 await assert.rejects(x.reconcile(x.root,x.args));
});
test('fresh airport six-registration reset releases only its owner and preserves consumed approval', async t => {
 const x=await setup(t,{current:true,airportSixReset:true});
 const approvalPath=join(x.root,'reviews/'+x.f.run.paidApprovalId+'.json');
 const approvalBefore=await readFile(approvalPath);
 const result=await x.reconcile(x.root,x.args);
 assert.equal(result.status,'RECONCILED_NOT_SUBMITTED');
 assert.equal(result.id,'libtv-video-21afc587-50dc-473b-a197-6a19a53938b6');
 assert.equal(result.nodeKey,'v-Xd9VYpcOZG');
 assert.equal(result.reconciliation.actor,'system');
 assert.equal(result.reconciliation.billingVerified,false);
 assert.equal(result.reconciliation.paidApprovalRestored,false);
 assert.equal(result.reconciliation.automaticRetryAllowed,false);
 assert.deepEqual(await readFile(approvalPath),approvalBefore);
 const archive=JSON.parse(await readFile(join(x.root,'runs/.reconciliation-history/'+x.f.run.id+'-pre-submit-validation.json')));
 assert.deepEqual(archive.run,x.f.run);
 assert.deepEqual(archive.owner,x.f.owner);
 assert.equal(JSON.parse(await readFile(join(x.root,'runs/libtv-video-owner.json'))).status,'RELEASED');
 await assert.rejects(x.reconcile(x.root,x.args));
});
for(const [name,transform] of [
 ['generation frame',s=>s.replace('createThirdAssetCli','createGenerationTaskCli')],
 ['different reset',s=>s.replace('ECONNRESET','ECONNREFUSED')],
 ['different failed node',s=>s.replace('i-ZBzw0BLP8m','i-ZBzw0BLP8n')],
 ['different parallel index',s=>s.replace('Promise.all (index 3)','Promise.all (index 0)')],
 ['extra prefix',s=>'untrusted\n'+s]
])test('fresh airport reset rejects '+name+' even with rebound hashes',async t=>{
 const x=await setup(t,{current:true,airportSixReset:true,stderrTransform:transform});
 await assert.rejects(x.reconcile(x.root,x.args),/original validation diagnostic mismatch/);
 assert.equal(JSON.parse(await readFile(join(x.root,'runs/libtv-video-owner.json'))).status,'UNCERTAIN');
});
for(const [name,mutate] of [
 ['existing task',x=>{x.f.run.taskId='123';}],
 ['existing output',x=>{x.f.run.outputs=[{url:'offline'}];}],
 ['duplicate generation invocation',x=>{x.f.run.commands.push(x.f.run.commands.at(-1));}],
 ['unrelated binary',x=>{x.binary.sha256='0'.repeat(64);}],
 ['missing transport evidence',x=>{delete x.input.evidence.transportSource;}],
 ['review from previous airport run',x=>{x.f.independent.run.path='runs/libtv-video-adb7f27c-efe9-4eba-bba3-4f46cf37a8ac.json';}]
])test('fresh airport reset rejects '+name+' without releasing owner',async t=>{
 const x=await setup(t,{current:true,airportSixReset:true});mutate(x);
 await writeJsonAtomic(join(x.root,x.runPath),x.f.run);
 await writeJsonAtomic(join(x.root,'reviews/independent.json'),x.f.independent);
 x.input.evidence.independentReview.sha256=hash(await readFile(join(x.root,'reviews/independent.json')));
 await writeJsonAtomic(join(x.root,'reviews/input.json'),x.input);
 await assert.rejects(x.reconcile(x.root,x.args));
 assert.equal(JSON.parse(await readFile(join(x.root,'runs/libtv-video-owner.json'))).status,'UNCERTAIN');
});
test('G05 compliance polling reset releases only its audited owner and keeps its one-attempt approval consumed', async t => {
 const x=await setup(t,{current:true,g05Poll:true});
 const approvalPath=join(x.root,'reviews/'+x.f.run.paidApprovalId+'.json');
 const before=await readFile(approvalPath);
 const result=await x.reconcile(x.root,x.args);
 assert.equal(result.status,'RECONCILED_NOT_SUBMITTED');
 assert.equal(result.nodeKey,'v-jdBbWL6fNe');
 assert.equal(result.reconciliation.billingVerified,false);
 assert.equal(result.reconciliation.paidApprovalRestored,false);
 assert.equal(result.reconciliation.automaticRetryAllowed,false);
 assert.deepEqual(await readFile(approvalPath),before);
 const archive=JSON.parse(await readFile(join(x.root,'runs/.reconciliation-history/'+x.f.run.id+'-pre-submit-validation.json')));
 assert.equal(archive.run.status,'UNCERTAIN');
 assert.equal(archive.owner.status,'UNCERTAIN');
 assert.equal(JSON.parse(await readFile(join(x.root,'runs/libtv-video-owner.json'))).status,'RELEASED');
 await assert.rejects(x.reconcile(x.root,x.args));
});
for(const [name,transform] of [
 ['generation frame',s=>s.replace('checkThirdAssetsCli','createGenerationTaskCli')],
 ['different transport error',s=>s.replace('ECONNRESET','ECONNREFUSED')],
 ['different image',s=>s.replace('i-izmgr1xE0b','i-izmgr1xE0c')],
 ['extra prefix',s=>'untrusted\n'+s]
])test('G05 polling incident rejects '+name+' with rebound hashes',async t=>{
 const x=await setup(t,{current:true,g05Poll:true,stderrTransform:transform});
 await assert.rejects(x.reconcile(x.root,x.args),/original validation diagnostic mismatch/);
 assert.equal(JSON.parse(await readFile(join(x.root,'runs/libtv-video-owner.json'))).status,'UNCERTAIN');
});
for(const [name,mutate] of [
 ['existing task',x=>{x.f.run.taskId='123';}],
 ['existing output',x=>{x.f.run.outputs=[{url:'offline'}];}],
 ['duplicate generation invocation',x=>{x.f.run.commands.push(x.f.run.commands.at(-1));}],
 ['unrelated binary',x=>{x.binary.sha256='0'.repeat(64);}],
 ['missing transport evidence',x=>{delete x.input.evidence.transportSource;}]
])test('G05 polling incident rejects '+name+' without releasing owner',async t=>{
 const x=await setup(t,{current:true,g05Poll:true});mutate(x);
 await writeJsonAtomic(join(x.root,x.runPath),x.f.run);
 await writeJsonAtomic(join(x.root,'reviews/input.json'),x.input);
 await assert.rejects(x.reconcile(x.root,x.args));
 assert.equal(JSON.parse(await readFile(join(x.root,'runs/libtv-video-owner.json'))).status,'UNCERTAIN');
});
for(const [name,transform] of [
 ['generation frame',s=>s.replace('checkThirdAssetsCli','createGenerationTaskCli')],
 ['different poll result',s=>s.replace('ECONNRESET','ECONNREFUSED')],
 ['different failed image',s=>s.replace('i-REMWIv6987','i-REMWIv6988')],
 ['extra prefix',s=>'untrusted\n'+s]
])test('airport polling incident rejects '+name+' even with rebound hashes',async t=>{
 const x=await setup(t,{current:true,airportPoll:true,stderrTransform:transform});
 await assert.rejects(x.reconcile(x.root,x.args),/original validation diagnostic mismatch/);
 assert.equal(JSON.parse(await readFile(join(x.root,'runs/libtv-video-owner.json'))).status,'UNCERTAIN');
});
for(const [name,mutate] of [
 ['unrelated node',x=>{x.args.nodeKey='v-AAAAAAAAAA';}],
 ['existing task',x=>{x.f.run.taskId='123';}],
 ['existing output',x=>{x.f.run.outputs=[{url:'offline'}];}],
 ['extra run invocation',x=>{x.f.run.commands.push(x.f.run.commands.at(-1));}],
 ['wrong binary',x=>{x.binary.sha256='0'.repeat(64);}],
 ['missing poll evidence',x=>{delete x.input.evidence.pollSource;}],
 ['missing transport evidence',x=>{delete x.input.evidence.transportSource;}]
])test('airport polling incident rejects '+name+' without releasing owner',async t=>{
 const x=await setup(t,{current:true,airportPoll:true});mutate(x);
 await writeJsonAtomic(join(x.root,x.runPath),x.f.run);
 await writeJsonAtomic(join(x.root,'reviews/input.json'),x.input);
 await assert.rejects(x.reconcile(x.root,x.args));
 assert.equal(JSON.parse(await readFile(join(x.root,'runs/libtv-video-owner.json'))).status,'UNCERTAIN');
});
for(const [name,transform] of [
 ['different registration frame',s=>s.replace('createThirdAssetCli','createGenerationTaskCli')],
 ['different failed image',s=>s.replace('i-ETmLD0heqD','i-ETmLD0heqE')],
 ['different reset error',s=>s.replace('ECONNRESET','ECONNREFUSED')],
 ['extra diagnostic prefix',s=>'untrusted\n'+s]
])test('airport rejects '+name+' even with rebound hashes',async t=>{
 const x=await setup(t,{current:true,airport:true,stderrTransform:transform});
 await assert.rejects(x.reconcile(x.root,x.args),/original validation diagnostic mismatch/);
 assert.equal(JSON.parse(await readFile(join(x.root,'runs/libtv-video-owner.json'))).status,'UNCERTAIN');
});
for(const [name,mutate] of [
 ['unrelated node',x=>{x.args.nodeKey='v-AAAAAAAAAA';}],
 ['existing task',x=>{x.f.run.taskId='123';}],
 ['extra run invocation',x=>{x.f.run.commands.push(x.f.run.commands.at(-1));}],
 ['wrong binary',x=>{x.binary.sha256='0'.repeat(64);}],
 ['missing transport evidence',x=>{delete x.input.evidence.transportSource;}]
])test('airport rejects '+name+' without releasing owner',async t=>{
 const x=await setup(t,{current:true,airport:true});mutate(x);
 await writeJsonAtomic(join(x.root,x.runPath),x.f.run);
 await writeJsonAtomic(join(x.root,'reviews/input.json'),x.input);
 await assert.rejects(x.reconcile(x.root,x.args));
 assert.equal(JSON.parse(await readFile(join(x.root,'runs/libtv-video-owner.json'))).status,'UNCERTAIN');
});
for(const [name,transform] of [
 ['different log id',s=>s.replace('e276264e','f276264e')],
 ['different registration frame',s=>s.replace('createThirdAssetCli','createGenerationTaskCli')],
 ['different image',s=>s.replace('i-lvbGwsDmgt','i-lvbGwsDmgu')],
 ['extra diagnostic prefix',s=>'untrusted\n'+s]
])test('G03 rejects '+name+' even with rebound hashes',async t=>{
 const x=await setup(t,{current:true,g03:true,stderrTransform:transform});
 await assert.rejects(x.reconcile(x.root,x.args),/original validation diagnostic mismatch/);
 assert.equal(JSON.parse(await readFile(join(x.root,'runs/libtv-video-owner.json'))).status,'UNCERTAIN');
});
for (const [name, mutate] of Object.entries({
 'wrong node':x=>x.args.nodeKey='00000000-0000-0000-0000-000000000000',
 'wrong run':x=>x.args.runId='other-run',
 'task already exists':x=>{x.f.run.taskId='123';},
 'output already exists':x=>{x.f.run.outputs=[{url:'existing'}];},
 'multiple run invocations':x=>x.f.run.commands.push(x.f.run.commands.at(-1)),
 'wrong invocation':x=>x.f.run.commands.at(-1).args[1]='00000000-0000-0000-0000-000000000000',
 'owner drift':x=>x.f.owner.runId='other',
 'approval drift':x=>x.f.approval.consumedByRunId='other',
 'approval executor drift':x=>x.f.approval.executor='other',
 'approval segment drift':x=>x.f.approval.segmentId='other',
 'diagnostic command index drift':x=>x.f.run.cliFailureDiagnostic.commandIndex=0,
 'fingerprint drift':x=>x.f.prepared.fingerprint.sha256='0'.repeat(64),
 'binary drift':x=>x.binary.sha256='0'.repeat(64),
 'new binary ctime':x=>x.binary.ctimeMs=Date.now()+1e9,
 'source absent from binary':x=>x.binary.bytes=Buffer.from('not source'),
 'diagnostic hash tampered':x=>x.input.evidence.diagnostic.sha256='0'.repeat(64),
 'source hash tampered':x=>x.input.evidence.source.sha256='0'.repeat(64),
 'path traversal':x=>x.input.evidence.source.path='../escape.txt',
 'unbound independent review':x=>{x.f.independent.run.sha256='0'.repeat(64);}
}))test('rejects '+name+' without state changes',async t=>{const x=await setup(t);mutate(x);await writeJsonAtomic(join(x.root,x.runPath),x.f.run);await writeJsonAtomic(join(x.root,'runs/libtv-video-owner.json'),x.f.owner);await writeJsonAtomic(join(x.root,'runs/'+x.f.run.canvasPreparationRunId+'.json'),x.f.prepared);await writeJsonAtomic(join(x.root,'reviews/'+x.f.run.paidApprovalId+'.json'),x.f.approval);await writeJsonAtomic(join(x.root,'reviews/input.json'),x.input);if(name==='unbound independent review'){await writeJsonAtomic(join(x.root,'reviews/independent.json'),x.f.independent);x.input.evidence.independentReview.sha256=hash(await readFile(join(x.root,'reviews/independent.json')));await writeJsonAtomic(join(x.root,'reviews/input.json'),x.input);}const before=await readFile(join(x.root,x.runPath));await assert.rejects(x.reconcile(x.root,x.args));assert.deepEqual(await readFile(join(x.root,x.runPath)),before);});
test('production binary verifier fails closed for unknown binary without network',async t=>{const x=await setup(t);x.input.binaryPath=join(x.root,'reviews/input.json');await writeJsonAtomic(join(x.root,'reviews/input.json'),x.input);await assert.rejects(reconcileVerifiedLibTvPreSubmitValidationFailure(x.root,x.args),/not the audited version/);});
for (const [name,key,edit] of [
 ['diagnostic content rebound','diagnostic',d=>{d.stderr='another failure';}],
 ['proof negative path rebound','proof',p=>{p.offlineChecks[0].createFunctionCalls=1;}],
 ['proof diagnostic rebound','proof',p=>{p.originalDiagnosticSha256='0'.repeat(64);}],
 ['independent helper check rebound','independentReview',p=>{p.checks.find(c=>c.name==='compliance_is_not_generation').pass=false;}]
])test('rejects '+name,async t=>{const x=await setup(t),b=x.input.evidence[key];const obj=JSON.parse(await readFile(join(x.root,b.path)));edit(obj);await writeJsonAtomic(join(x.root,b.path),obj);b.sha256=hash(await readFile(join(x.root,b.path)));await writeJsonAtomic(join(x.root,'reviews/input.json'),x.input);await assert.rejects(x.reconcile(x.root,x.args));assert.equal(JSON.parse(await readFile(join(x.root,x.runPath))).status,'UNCERTAIN');});
test('rejects modified source even if user rebinds its SHA',async t=>{const x=await setup(t);const {writeFile}=await import('node:fs/promises');const b=x.input.evidence.source;await writeFile(join(x.root,b.path),'async function runGenerationNode() { return {}; }');b.sha256=hash(await readFile(join(x.root,b.path)));await writeJsonAtomic(join(x.root,'reviews/input.json'),x.input);await assert.rejects(x.reconcile(x.root,x.args),/audited binary\/source mismatch/);});
test('CLI refuses selecting both old human and new system decisions',async()=>{const {runReconcileLibTvRun}=await import('../../src/commands/reconcile-libtv-run.js');await assert.rejects(runReconcileLibTvRun(['--project','/tmp','--run','safe-run','--note','test','--verified-pre-submit-validation-failure','--confirmed-node-created-no-task']),/choose exactly one/);});

test('rejects synchronized diagnostic/proof/review/input rebinding against durable original run',async t=>{
 const x=await setup(t),diag=x.input.evidence.diagnostic;
 const d=JSON.parse(await readFile(join(x.root,diag.path)));d.capturedAt='2026-10-22T05:45:41.000Z';
 await writeJsonAtomic(join(x.root,diag.path),d);diag.sha256=hash(await readFile(join(x.root,diag.path)));
 for(const [key,edit] of [['proof',p=>{p.originalDiagnosticSha256=diag.sha256;}],['independentReview',p=>{p.diagnostic.sha256=diag.sha256;}]]){
   const b=x.input.evidence[key],obj=JSON.parse(await readFile(join(x.root,b.path)));edit(obj);await writeJsonAtomic(join(x.root,b.path),obj);b.sha256=hash(await readFile(join(x.root,b.path)));
 }
 await writeJsonAtomic(join(x.root,'reviews/input.json'),x.input);
 await assert.rejects(x.reconcile(x.root,x.args),/original validation diagnostic mismatch/);
 assert.equal(JSON.parse(await readFile(join(x.root,x.runPath))).status,'UNCERTAIN');
});

test('accepts precisely pinned actual registration TLS stderr without treating it as a paid task',async t=>{
 const x=await setup(t,{registrationTls:true});
 const result=await x.reconcile(x.root,x.args);
 assert.equal(result.status,'RECONCILED_NOT_SUBMITTED');assert.equal(result.reconciliation.actor,'system');
 assert.equal(result.reconciliation.automaticRetryAllowed,false);assert.equal(result.reconciliation.paidApprovalRestored,false);
 assert.equal(result.reconciliation.billingVerified,false);
});
for (const [name,transform] of [
 ['arbitrary prefix',s=>'untrusted prefix\n'+s],
 ['different TLS prefix',s=>s.replace('Promise.all (index 1)','Promise.all (index 0)')],
 ['fake validation tail',s=>s.replace('请前往素材库','请前往其他位置')],
 ['duplicate validation tail',s=>s+s.slice(s.indexOf('校验失败:'))],
 ['generation-stage prefix',s=>s.replaceAll('createThirdAssetCli','createGenerationTaskCli')]
])test('rejects registration TLS '+name+' even with evidence hashes rebound',async t=>{
 const x=await setup(t,{registrationTls:true,stderrTransform:transform});
 await assert.rejects(x.reconcile(x.root,x.args),/original validation diagnostic mismatch/);
 assert.equal(JSON.parse(await readFile(join(x.root,x.runPath))).status,'UNCERTAIN');
});
test('registration TLS evidence cannot rebind the original run diagnostic',async t=>{
 const x=await setup(t,{registrationTls:true});
 const b=x.input.evidence.diagnostic,d=JSON.parse(await readFile(join(x.root,b.path)));
 d.capturedAt='2030-01-01T00:00:00.000Z';await writeJsonAtomic(join(x.root,b.path),d);b.sha256=hash(await readFile(join(x.root,b.path)));
 for(const [key,edit] of [['proof',p=>{p.originalDiagnosticSha256=b.sha256;}],['independentReview',p=>{p.diagnostic.sha256=b.sha256;}]]){
  const v=x.input.evidence[key],obj=JSON.parse(await readFile(join(x.root,v.path)));edit(obj);await writeJsonAtomic(join(x.root,v.path),obj);v.sha256=hash(await readFile(join(x.root,v.path)));
 }
 await writeJsonAtomic(join(x.root,'reviews/input.json'),x.input);
 await assert.rejects(x.reconcile(x.root,x.args),/original validation diagnostic mismatch/);
});

test('CLI 1.2.0 exact incident reconciles as system, archives old state and keeps approval consumed',async t=>{
 const x=await setup(t,{current:true}), approvalBefore=await readFile(join(x.root,'reviews/'+x.f.run.paidApprovalId+'.json'));
 const result=await x.reconcile(x.root,x.args);
 assert.equal(result.status,'RECONCILED_NOT_SUBMITTED');assert.equal(result.reconciliation.actor,'system');
 assert.equal(result.reconciliation.automaticRetryAllowed,false);assert.equal(result.reconciliation.paidApprovalRestored,false);assert.equal(result.reconciliation.billingVerified,false);
 assert.deepEqual(await readFile(join(x.root,'reviews/'+x.f.run.paidApprovalId+'.json')),approvalBefore);
 const archived=JSON.parse(await readFile(join(x.root,'runs/.reconciliation-history/'+x.f.run.id+'-pre-submit-validation.json')));
 assert.equal(archived.run.status,'UNCERTAIN');assert.equal(archived.owner.status,'UNCERTAIN');
 assert.equal(JSON.parse(await readFile(join(x.root,'runs/libtv-video-owner.json'))).status,'RELEASED');
 await assert.rejects(x.reconcile(x.root,x.args));
});
for (const [name,transform] of [
 ['different log id',s=>s.replace('1820805a','1820805b')],
 ['arbitrary prefix',s=>'untrusted\n'+s],
 ['different network function',s=>s.replace('checkThirdAssetsCli','createGenerationTaskCli')],
 ['different failed image',s=>s.replaceAll('i-ZzwtVNe08K','i-ZzwtVNe08L')]
])test('CLI 1.2.0 rejects '+name+' with rebound evidence',async t=>{
 const x=await setup(t,{current:true,stderrTransform:transform});
 await assert.rejects(x.reconcile(x.root,x.args),/original validation diagnostic mismatch/);
 assert.equal(JSON.parse(await readFile(join(x.root,x.runPath))).status,'UNCERTAIN');
});
for(const [name,mutate] of [
 ['unrelated incident',x=>{x.args.runId='libtv-video-other';}],
 ['wrong binary profile',x=>{x.binary.sha256='1abc924df7fb3d3428b890909c78241749136797d3c046c0b810653e9fbf6fdd';}],
 ['new executable timestamp',x=>{x.binary.ctimeMs=Date.now()+1e9;}],
 ['missing caller evidence',x=>{delete x.input.evidence.callerSource;}],
 ['missing transport evidence',x=>{delete x.input.evidence.transportSource;}],
 ['existing task',x=>{x.f.run.taskId='123';}],
 ['existing output',x=>{x.f.run.outputs=[{url:'offline'}];}],
 ['extra run invocation',x=>{x.f.run.commands.push(x.f.run.commands.at(-1));}]
])test('CLI 1.2.0 rejects '+name+' without releasing owner',async t=>{
 const x=await setup(t,{current:true});mutate(x);
 await writeJsonAtomic(join(x.root,x.runPath),x.f.run);await writeJsonAtomic(join(x.root,'reviews/input.json'),x.input);
 await assert.rejects(x.reconcile(x.root,x.args));
 assert.equal(JSON.parse(await readFile(join(x.root,'runs/libtv-video-owner.json'))).status,'UNCERTAIN');
});
