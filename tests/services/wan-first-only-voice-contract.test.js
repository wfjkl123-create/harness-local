import test from 'node:test';
import assert from 'node:assert/strict';
import { assertWanFirstOnlyVoiceContract } from '../../src/services/video-generation-service.js';
const c=()=>({version:1,mode:'first_only',firstFrameAssetId:'frame',firstFrameSha256:'a'.repeat(64),voiceReferenceAssetId:'voice',voiceReferenceSha256:'b'.repeat(64),voiceReferenceEffectVerified:false});
const m=()=>({images:[{id:'frame',sha256:'a'.repeat(64)}],audio:[{id:'voice',sha256:'b'.repeat(64)}],videos:[]});
test('Wan first only voice contract binds exact inputs without claiming effect',()=>assert.equal(assertWanFirstOnlyVoiceContract('Wan 3.0',c(),m()).voiceReferenceEffectVerified,false));
for(const key of ['other-model','voice-effect','wrong-image','wrong-audio','extra-image','missing-audio','video','last-frame'])test(`Wan first only rejects ${key}`,()=>{
 const contract=c(),media=m();let model='Wan 3.0';
 if(key==='other-model')model='Seedance 2.5';
 if(key==='voice-effect')contract.voiceReferenceEffectVerified=true;
 if(key==='wrong-image')media.images[0].sha256='c'.repeat(64);
 if(key==='wrong-audio')media.audio[0].id='other';
 if(key==='extra-image')media.images.push(media.images[0]);
 if(key==='missing-audio')media.audio=[];
 if(key==='video')media.videos.push({});
 if(key==='last-frame')contract.lastFrameAssetId='last';
 assert.throws(()=>assertWanFirstOnlyVoiceContract(model,contract,media),/Wan first_only/);
});

import { buildLibTvVideoPlan, verifyPreparedLibTvNode } from '../../src/services/libtv-video-generation-service.js';
test('Wan plan and readback retain first-only image plus voice; reject stripped audio order',async()=>{
 const projectUuid='a'.repeat(32),root='/safe/project';
 const fingerprint={sha256:'c'.repeat(64),inputMedia:m(),generationContract:{provider:'libtv',transport:'official_cli',projectUuid,nodeName:'wan-first',model:'Wan 3.0',modeType:'frames2video',frameControlContract:c(),request:{duration:4,ratio:'9:16',resolution:'480P',enableSound:true,count:1,extendPrompt:0}}};
 const input={prompt:'@图1 first. @音频1 voice.',duration:4,ratio:'9:16',resolution:'480p',generateAudio:true,imageInputs:['/safe/project/frame.png'],audioInputs:['/safe/project/voice.wav'],videoInputs:[]};
 const plan=await buildLibTvVideoPlan(root,'segment-001',{projectUuid,nodeName:'wan-first',model:'Wan 3.0',inspect:async()=>({fingerprint,input})});
 assert.equal(plan.modeType,'frames2video');assert.equal(plan.mediaUploads.length,2);
 const [image,audio]=plan.mediaUploads;let omitOrder=false;
 const runner=async(_exe,args)=>({code:0,stdout:JSON.stringify(args[1]==='test-node'?{nodeKey:'test-node',data:{params:{model:'Wan 3.0',modeType:'frames2video',count:1,prompt:plan.canvasPrompt,settings:{duration:4,ratio:'9:16',resolution:'480P',enableSound:'on',extendPrompt:0},imageList:[{nodeId:'img',label:image.name}],audioList:[{nodeId:'aud',label:audio.name}],videoList:[],imageListOrder:['img'],audioListOrder:omitOrder?[]:['aud'],mixedList:[{nodeId:'img',label:image.name,mediaType:'image'},{nodeId:'aud',label:audio.name,mediaType:'audio'}]}}}:{nodeKey:args[1]===image.name?'img':'aud',data:{name:args[1],type:args[1]===image.name?'image':'audio'}})});
 const verify=()=>verifyPreparedLibTvNode({runner,root,commands:[],plan,nodeKey:'test-node'});
 assert.deepEqual((await verify()).diffs,[]);omitOrder=true;assert.ok((await verify()).diffs.some(x=>x.includes('Wan first_only')));
});
