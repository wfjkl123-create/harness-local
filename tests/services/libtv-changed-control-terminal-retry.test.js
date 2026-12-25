import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {authorizeLibTvChangedControlTerminalRetry,verifyLibTvTerminalRetryGrant,terminalRetryClaimWrites,isExactTerminalComplianceTask} from '../../src/services/libtv-terminal-retry-service.js';
import {commitJsonTransaction} from '../../src/storage/transaction-journal.js';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const sort=x=>Array.isArray(x)?x.map(sort):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sort(x[k])])):x;
async function fixture(t,mutate=()=>{}) {
 const root=await mkdtemp(join(tmpdir(),'changed-retry-'));t.after(()=>rm(root,{recursive:true,force:true}));for(const d of ['runs','reviews','evidence'])await mkdir(join(root,d));
 const media={path:'evidence/image.png',role:'visual_reference',sha256:createHash('sha256').update('image').digest('hex')};await writeFile(join(root,media.path),'image');
 const request={count:1,resolution:'480P',duration:14,ratio:'9:16',enableSound:true};
 const fp={sha256:'a'.repeat(64),inputMedia:{images:[{sha256:media.sha256}],audio:[],videos:[]},generationContract:{model:'Wan 3.0',modeType:'frames2video',projectUuid:'project',request}};
 const prior={id:'old',kind:'libtv_video',status:'FAILED',nodeKey:'node',projectUuid:'project',paidApprovalId:'oldapproval',outputs:[],fingerprint:fp,terminalFailure:{taskId:'100'}};
 const oldApproval={id:'oldapproval',kind:'paid_generation_approval',actor:'human',decision:'approved',maxPaidAttempts:1,consumedByRunId:'old',fingerprint:fp};
 const approval={id:'fresh',kind:'paid_generation_approval',actor:'human',decision:'approved',executor:'libtv',maxPaidAttempts:1,fingerprint:{...fp,sha256:'b'.repeat(64),generationContract:{...fp.generationContract,modeType:'mixed2video'}}};
 const terminal={nodeKey:'node',data:{url:[],params:{model:'Wan 3.0',modeType:'mixed2video',count:1,prompt:'已审核台词',imageList:[{url:'image'}],audioList:[],settings:{duration:14,ratio:'9:16',resolution:'480P',enableSound:'on'}},taskInfo:{taskId:'200',status:3,loading:false,failedReason:'generic generation failure'}}};
 const snapshot={kind:'canvas_review_snapshot',nodeKey:'node',params:structuredClone(terminal.data.params),media:[media]};snapshot.fingerprint=hash(sort({nodeKey:snapshot.nodeKey,params:snapshot.params,media:snapshot.media}));
 approval.note=`我已审阅，批准 node ${snapshot.fingerprint} ${approval.fingerprint.sha256} 提交一次`;
 const human={actor:'human',decision:'approved',nodeKey:'node',reviewedFingerprint:snapshot.fingerprint,maxPaidAttempts:1,userStatement:'我已审阅，批准当前全能参考版按这个指纹提交一次。'};
 const owner={status:'RELEASED',runId:'old'};mutate({prior,oldApproval,approval,terminal,snapshot,human,owner});
 const evidence={terminal:'evidence/terminal.json',reviewedSnapshot:'evidence/review.json',humanAuthorization:'evidence/human.json'};
 for(const [p,x] of Object.entries({'runs/old.json':prior,'reviews/oldapproval.json':oldApproval,'reviews/fresh.json':approval,'runs/libtv-video-owner.json':owner,[evidence.terminal]:terminal,[evidence.reviewedSnapshot]:snapshot,[evidence.humanAuthorization]:human}))await writeFile(join(root,p),JSON.stringify(x));
 return {root,prior,approval,terminal,input:{priorRunId:'old',paidApprovalId:'fresh',preparedNodeKey:'node',canvasPreparationRunId:'prep',evidence}};
}
test('changed-control exact human grant separates current task, consumes once and preserves old paid record',async t=>{
 const f=await fixture(t),before=await readFile(join(f.root,'reviews/oldapproval.json'));
 const grant=await authorizeLibTvChangedControlTerminalRetry(f.root,f.input);assert.equal(grant.priorTaskId,'100');assert.equal(grant.currentTaskId,'200');assert.equal(grant.currentTaskAttributedToPriorRun,false);
 const input={...f.input,terminalRetryGrantId:grant.id},exception=await verifyLibTvTerminalRetryGrant(f.root,input,f.approval);assert.equal(isExactTerminalComplianceTask(f.terminal,exception),true);
 const writes=await terminalRetryClaimWrites(f.root,{input,approval:f.approval,runId:'new-run',now:'now'});await commitJsonTransaction(f.root,'claim',writes);
 await assert.rejects(verifyLibTvTerminalRetryGrant(f.root,input,f.approval));assert.deepEqual(await readFile(join(f.root,'reviews/oldapproval.json')),before);
});
for(const [name,mutate]of [
 ['busy',x=>x.terminal.data.taskInfo.loading=true],['success',x=>x.terminal.data.taskInfo.status=2],['output',x=>x.terminal.data.url=['video']],['owner',x=>x.owner.runId='other'],['prior not failed',x=>x.prior.status='UNCERTAIN'],['old grant',x=>x.oldApproval.consumedByRunId='other'],['new grant consumed',x=>x.approval.consumedByRunId='another'],['generic authorization',x=>x.human.userStatement='继续'],['wrong human hash',x=>x.human.reviewedFingerprint='c'.repeat(64)],['system authorization',x=>x.human.actor='system'],['missing review fingerprint in approval',x=>x.approval.note='node '+x.approval.fingerprint.sha256],['live prompt changed',x=>x.terminal.data.params.prompt='changed'],['snapshot prompt changed',x=>x.snapshot.params.prompt='changed'],['old model not Wan',x=>x.prior.fingerprint.generationContract.model='Seedance'],['unchanged mode',x=>x.approval.fingerprint.generationContract.modeType='frames2video'],['media changed',x=>x.approval.fingerprint.inputMedia={images:[]}],['720P',x=>x.terminal.data.params.settings.resolution='720P'],['second unknown task',x=>x.terminal.other={taskId:'300'}],['grant budget',x=>x.human.maxPaidAttempts=2]
])test(`reject ${name}`,async t=>{const f=await fixture(t,mutate);await assert.rejects(authorizeLibTvChangedControlTerminalRetry(f.root,f.input));});
test('media and evidence mutation after approval fail closed',async t=>{const f=await fixture(t),grant=await authorizeLibTvChangedControlTerminalRetry(f.root,f.input),input={...f.input,terminalRetryGrantId:grant.id};await writeFile(join(f.root,'evidence/image.png'),'changed');await assert.rejects(verifyLibTvTerminalRetryGrant(f.root,input,f.approval),/media SHA/);await writeFile(join(f.root,'evidence/human.json'),'{}');await assert.rejects(verifyLibTvTerminalRetryGrant(f.root,input,f.approval),/evidence SHA/);});
