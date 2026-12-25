import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,mkdir,writeFile,readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { finalizeReviewedCanvasExperimentResult } from '../../src/services/libtv-reviewed-canvas-experiment-result-service.js';
const sha=x=>createHash('sha256').update(x).digest('hex'),hash=x=>sha(JSON.stringify(x));
async function fixture(){
 const root=await mkdtemp(join(tmpdir(),'wan-result-isolated-'));await mkdir(join(root,'runs'));await mkdir(join(root,'reviews'));
 const put=async(p,v)=>writeFile(join(root,p),JSON.stringify(v));
 const params={model:'Wan 3.0',settings:{duration:4,resolution:'480P'}},raw={nodeKey:'node',params,inputs:[{id:'locked'}]},fingerprint={sha256:'a'.repeat(64),rawRequestFingerprint:hash(raw)};
 const node={nodeKey:'node',data:{type:'video',params,taskInfo:{taskId:'123',status:2,loading:false,progressPercent:100},url:['https://example.com/output.mp4']}};
 const run={id:'run',kind:'libtv_video',scope:'explicit_reviewed_canvas_experiment_only',status:'SUBMISSION_RETURNED_NEEDS_RESULT_READBACK',paidGenerationTriggered:true,
  outputs:[],nodeKey:'node',projectUuid:'a'.repeat(32),segmentId:'unit',commands:[['node','node','-p','a'.repeat(32),'--run']],canvasPreparationRunId:'prep',paidApprovalId:'approval',additionalAttemptGrantId:'grant',fingerprint,
  cliResult:{taskId:'123',data:{url:node.data.url}}};
 await put('project-state.json',{projectId:'isolated-result',phase:'review',activeSegmentId:null,blockedReason:null,artifacts:[],updatedAt:new Date().toISOString()});
 await put('runs/run.json',run);await put('runs/prep.json',{nodeKey:'node',fingerprint,rawRequest:raw});await put('runs/libtv-video-owner.json',{status:'UNCERTAIN',runId:'run'});
 await put('runs/prior-uncertain.json',{status:'UNCERTAIN'});await mkdir(join(root,'runs/libtv-uncertain-owners'));await put('runs/libtv-uncertain-owners/prior.json',{status:'UNCERTAIN'});
 await put('reviews/approval.json',{consumedByRunId:'run',fingerprint});await put('reviews/grant.json',{consumedByRunId:'run'});await put('readback.json',node);await writeFile(join(root,'output.mp4'),'downloaded-by-official-cli');
 const input={runId:'run',readbackPath:'readback.json',outputPath:'output.mp4',expectedOutputSha256:sha('downloaded-by-official-cli')};
 const metadata={format:{duration:'4.000'},streams:[{codec_type:'video',width:480,height:854,avg_frame_rate:'30/1'}]};
 const runner=async()=>({code:0,stdout:JSON.stringify(metadata)});
 return{root,put,input,node,run,metadata,runner};
}
test('official completed task plus exact local output becomes technical SUCCESS and releases only its own owner',async()=>{
 const f=await fixture();const done=await finalizeReviewedCanvasExperimentResult(f.root,f.input,{runner:f.runner});
 assert.equal(done.status,'SUCCESS');assert.equal(done.businessAccepted,false);assert.equal(done.taskId,'123');assert.equal(done.outputs[0].sha256,f.input.expectedOutputSha256);
 assert.equal(JSON.parse(await readFile(join(f.root,'runs/libtv-video-owner.json'))).status,'RELEASED');
 assert.equal(JSON.parse(await readFile(join(f.root,'runs/prior-uncertain.json'))).status,'UNCERTAIN');assert.equal(JSON.parse(await readFile(join(f.root,'runs/libtv-uncertain-owners/prior.json'))).status,'UNCERTAIN');
 await assert.rejects(finalizeReviewedCanvasExperimentResult(f.root,f.input,{runner:f.runner}),/unfinished/);
});
test('task identity, request drift and incomplete tasks never release owner',async()=>{
 for(const mutate of [n=>n.data.params.settings.resolution='720P',n=>n.data.taskInfo.taskId='456',n=>n.data.taskInfo.loading=true,n=>n.data.taskInfo.status=1,n=>n.data.url.push('https://example.com/second.mp4')]){
  const f=await fixture();mutate(f.node);await f.put('readback.json',f.node);await assert.rejects(finalizeReviewedCanvasExperimentResult(f.root,f.input,{runner:f.runner}));
  assert.equal(JSON.parse(await readFile(join(f.root,'runs/libtv-video-owner.json'))).status,'UNCERTAIN');
 }
});
test('local checksum and four-second 480p metadata are necessary, not filenames',async()=>{
 for(const mode of ['sha','dimensions','duration','audio']){
  const f=await fixture();if(mode==='sha')f.input.expectedOutputSha256='b'.repeat(64);if(mode==='dimensions')f.metadata.streams[0].width=720;if(mode==='duration')f.metadata.format.duration='5';if(mode==='audio')f.metadata.streams.push({codec_type:'audio'});
  await assert.rejects(finalizeReviewedCanvasExperimentResult(f.root,f.input,{runner:f.runner}));assert.equal(JSON.parse(await readFile(join(f.root,'runs/run.json'))).status,'SUBMISSION_RETURNED_NEEDS_RESULT_READBACK');
 }
});
test('owner or consumed approval mismatch cannot be finalized',async()=>{
 for(const p of ['runs/libtv-video-owner.json','reviews/approval.json','reviews/grant.json']){
  const f=await fixture();await f.put(p,{status:'UNCERTAIN',runId:'other',consumedByRunId:'other'});
  await assert.rejects(finalizeReviewedCanvasExperimentResult(f.root,f.input,{runner:f.runner}),/ownership/);
 }
});

test('new sound-enabled experiment output requires its real audio stream, preserving legacy silent readback',async()=>{
 for(const hasAudio of [true,false]){const f=await fixture();f.run.fingerprint.generationContract={request:{enableSound:true}};await f.put('runs/run.json',f.run);await f.put('runs/prep.json',{nodeKey:'node',fingerprint:f.run.fingerprint,rawRequest:{nodeKey:'node',params:f.node.data.params,inputs:[{id:'locked'}]}});await f.put('reviews/approval.json',{consumedByRunId:'run',fingerprint:f.run.fingerprint});if(hasAudio)f.metadata.streams.push({codec_type:'audio'});if(hasAudio)assert.equal((await finalizeReviewedCanvasExperimentResult(f.root,f.input,{runner:f.runner})).status,'SUCCESS');else await assert.rejects(finalizeReviewedCanvasExperimentResult(f.root,f.input,{runner:f.runner}),/audio contract/);}
});
