import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,mkdir,writeFile,readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {prepareReviewedCanvasExperiment,executeReviewedCanvasExperiment,reviewedExperimentRawRequest} from '../../src/services/libtv-reviewed-canvas-experiment-service.js';
import {authorizeLibTvAdditionalAttempt} from '../../src/services/libtv-additional-attempt-service.js';
const sha=x=>createHash('sha256').update(x).digest('hex'),hash=x=>sha(JSON.stringify(x));
async function fixture({audio='on',overrides}={}){
 const root=await mkdtemp(join(tmpdir(),'reviewed-wan-'));await mkdir(join(root,'runs'));await mkdir(join(root,'reviews'));
 const put=async(p,v)=>writeFile(join(root,p),JSON.stringify(v));
 const inputs=[],bindings=[];for(let i=0;i<5;i++){await writeFile(join(root,`i${i}.png`),`image${i}`);inputs.push({id:`i${i}`,path:`i${i}.png`,sha256:sha(`image${i}`)});bindings.push({id:`i${i}`,sha256:inputs[i].sha256});}
 await put('project-state.json',{projectId:'isolated-experiment',phase:'asset_preparation',activeSegmentId:null,blockedReason:null,updatedAt:new Date().toISOString(),artifacts:inputs.map(a=>({...a,type:'project_asset',revision:1,status:'locked',lockedByReviewId:'fixture-locked'}))});await writeFile(join(root,'prompt.txt'),'exactprompt');await writeFile(join(root,'review.txt'),'full reviewed final node');await put('bindings.json',bindings);await put('schema.json',{model:'Wan 3.0'});
 const node={nodeKey:'3115e814-0578-403d-9430-e7b49467b7b9',data:{name:'wan-experiment',url:[],params:{prompt:'exactremote',model:'Wan 3.0',modeType:'mixed2video',count:1,settings:{duration:4,ratio:'9:16',resolution:'480P',enableSound:audio},advancedSettings:{extendPrompt:0},imageList:inputs.map((a,i)=>({nodeId:`remote${i}`,url:`https://example.org/${i}`})),videoList:[],audioList:[]}}};
 const raw=reviewedExperimentRawRequest(node,bindings),fp=hash(raw);
 await put('contract.json',{nodeKey:node.nodeKey,fingerprint:fp,imageInputs:inputs,promptSha256:sha('exactprompt')});
 await put('auth.json',{actor:'human',nodeKey:node.nodeKey,rawRequestFingerprint:fp,maxNewSubmissions:1,acceptedPotentialAdditionalCharge:true,automaticRetryAllowed:false,userMessage:'我已审阅，批准提交此节点；接受一次六色生成实验，以及旧次可能已计费情况下的额外一次提交。',reviewFile:'review.txt',reviewSha256:sha('full reviewed final node'),acceptedOldUncertainRunId:'prior-run'});
 const executorFileSha256=sha(await readFile(new URL('../../src/services/libtv-reviewed-canvas-experiment-service.js',import.meta.url)));
 const reviews=[];for(let i=0;i<3;i++){await put(`r${i}.json`,{...(i===2?{executorFileSha256}:{}),decision:'PASS',rawRequestFingerprint:fp,agentTaskId:`independent-${i}`,blockerCount:0});reviews.push({path:`r${i}.json`,sha256:sha(await readFile(join(root,`r${i}.json`)))});}
 const input={executionRequirementOverrides:overrides,id:'experiment-test',segmentId:'unit',projectUuid:'a'.repeat(32),contractPath:'contract.json',authorizationPath:'auth.json',bindingsPath:'bindings.json',promptPath:'prompt.txt',schemaPath:'schema.json',reviews};
 let submits=0;const runner=async(_exe,args)=>{if(args.includes('--run')){submits++;return{code:1,stdout:''};}return{code:0,stdout:JSON.stringify(node)};};
 return {root,put,input,node,runner,getSubmits:()=>submits};
}
test('reviewed exact experiment prepares without upload/run or business acceptance',async()=>{const f=await fixture(),r=await prepareReviewedCanvasExperiment(f.root,f.input,{runner:f.runner});assert.equal(f.getSubmits(),0);assert.equal(r.preparation.status,'READY_FOR_USER_CANVAS_GENERATION');assert.equal(r.preparation.businessAccepted,false);assert.equal(r.approval.actor,'human');assert.equal(r.preparation.fingerprint.executionControlContract.requiresIndependentShotControl,false);});
test('missing reviews, changed node or existing output fail before submission',async()=>{for(const mode of ['reviews','drift','output']){const f=await fixture();if(mode==='reviews')f.input.reviews.pop();if(mode==='drift')f.node.data.params.settings.resolution='720P';if(mode==='output')f.node.data.url=['existing'];await assert.rejects(prepareReviewedCanvasExperiment(f.root,f.input,{runner:f.runner}));assert.equal(f.getSubmits(),0);}});
test('one informed different-node experiment claim preserves old uncertainty and prevents retries',async()=>{
 const f=await fixture(),p=await prepareReviewedCanvasExperiment(f.root,f.input,{runner:f.runner});
 const prior={id:'prior-run',status:'UNCERTAIN',paidApprovalId:'old-approval',nodeKey:'old-node',fingerprint:{sha256:'b'.repeat(64),generationContract:{model:'Seedance 2.0 Fast VIP'}}};
 await f.put('runs/prior-run.json',prior);await f.put('runs/libtv-video-owner.json',{runId:prior.id,status:'UNCERTAIN'});await f.put('reviews/old-approval.json',{id:'old-approval',maxPaidAttempts:1,consumedByRunId:prior.id});
 const grant=await authorizeLibTvAdditionalAttempt(f.root,{priorRunId:prior.id,paidApprovalId:p.approval.id,canvasPreparationRunId:p.preparation.id,preparedNodeKey:p.preparation.nodeKey,rawRequest:p.preparation.rawRequest,rawRequestFingerprint:p.preparation.fingerprint.rawRequestFingerprint,acceptPossiblePriorCharge:true,maxAdditionalAttempts:1,note:'explicit informed human fixture authorization'});
 const run=await executeReviewedCanvasExperiment(f.root,{preparationRunId:p.preparation.id,additionalAttemptGrantId:grant.id},{runner:f.runner});assert.equal(run.status,'UNCERTAIN');assert.equal(f.getSubmits(),1);assert.equal(JSON.parse(await readFile(join(f.root,'runs/prior-run.json'))).status,'UNCERTAIN');await assert.rejects(executeReviewedCanvasExperiment(f.root,{preparationRunId:p.preparation.id,additionalAttemptGrantId:grant.id},{runner:f.runner}),/consumed/);assert.equal(f.getSubmits(),1);
});
test('queued, recognizing, nested task id and result-only nodes all fail before any paid run',async()=>{
 for(const mutate of [n=>n.data.status='queued',n=>n.data.recognizeStatus='RECOGNIZING',n=>n.data.nested={task_id:'123'},n=>n.data.results=[{url:'existing'}]]){
  const f=await fixture();mutate(f.node);await assert.rejects(prepareReviewedCanvasExperiment(f.root,f.input,{runner:f.runner}),/task, output or queued/);assert.equal(f.getSubmits(),0);
 }
});
test('boundary must bind executor bytes and a stale binding cannot authorize preparation',async()=>{
 for(const value of [null,'c'.repeat(64)]){
  const f=await fixture();const r=JSON.parse(await readFile(join(f.root,'r2.json')));if(value===null)delete r.executorFileSha256;else r.executorFileSha256=value;
  await f.put('r2.json',r);f.input.reviews[2].sha256=sha(await readFile(join(f.root,'r2.json')));
  await assert.rejects(prepareReviewedCanvasExperiment(f.root,f.input,{runner:f.runner}),/executor/);assert.equal(f.getSubmits(),0);
 }
});
test('existing paid approval is never overwritten by canvas preparation',async()=>{
 const f=await fixture();await f.put('reviews/approval-experiment-test.json',{id:'historic',consumedByRunId:'old'});
 await assert.rejects(prepareReviewedCanvasExperiment(f.root,f.input,{runner:f.runner}),/already exists/);
 assert.equal(JSON.parse(await readFile(join(f.root,'reviews/approval-experiment-test.json'))).consumedByRunId,'old');assert.equal(f.getSubmits(),0);
});
test('tampered new approval fails before grant consumption or paid run',async()=>{
 const f=await fixture(),p=await prepareReviewedCanvasExperiment(f.root,f.input,{runner:f.runner});
 await f.put('reviews/approval-experiment-test.json',{...p.approval,actor:'system'});
 await assert.rejects(executeReviewedCanvasExperiment(f.root,{preparationRunId:p.preparation.id,additionalAttemptGrantId:'unused'},{runner:f.runner}),/approval consumed or changed/);
 assert.equal(f.getSubmits(),0);
});

test('reviewed experiment audio defaults on; broad paid consent cannot silently disable it',async()=>{
 const f=await fixture({audio:'off'});await assert.rejects(prepareReviewedCanvasExperiment(f.root,f.input,{runner:f.runner}),/shared execution requires generated audio/);assert.equal(f.getSubmits(),0);
 const overrides={generatedAudio:{projectId:'isolated-experiment',scopeId:'unit',requirement:'generatedAudio',value:false,sourceReference:'current-user-message',requestText:'本次unit明确关闭生成音频'}};
 const valid=await fixture({audio:'off',overrides});const p=await prepareReviewedCanvasExperiment(valid.root,valid.input,{runner:valid.runner});assert.equal(p.preparation.fingerprint.generationContract.request.enableSound,false);assert.equal(p.preparation.fingerprint.executionRequirements.projectId,'isolated-experiment');
 const wrong=await fixture({audio:'off',overrides:{generatedAudio:{...overrides.generatedAudio,projectId:'another-project'}}});await assert.rejects(prepareReviewedCanvasExperiment(wrong.root,wrong.input,{runner:wrong.runner}),/projectId/);assert.equal(wrong.getSubmits(),0);
});
