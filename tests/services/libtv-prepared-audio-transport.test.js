import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { restorePreparedLibTvAudio, canonicalLibTvPromptTransport } from '../../src/services/libtv-video-generation-service.js';
const hash = value => createHash('sha256').update(value).digest('hex');
async function fixture() {
 const root = await mkdtemp(join(tmpdir(), 'prepared-audio-'));
 const source = join(root, 'source.wav'), staged = join(root, 'staged.wav');
 await writeFile(source, 'approved source'); await writeFile(staged, 'uploaded transport');
 const plan = {mediaUploads:[{name:'audio-1',type:'audio',path:source}],fingerprint:{inputMedia:{audio:[{path:'source.wav',sha256:hash('approved source')}]}}};
 const ready = {transportDerivations:[{name:'audio-1',sourcePath:source,sourceSha256:hash('approved source'),stagedPath:staged,stagedSha256:hash('uploaded transport'),transportOnly:true,transform:'ffmpeg -map_metadata -1 -ac 1 -ar 48000 -c:a pcm_s16le'}]};
 return {root,source,staged,plan,ready};
}
test('prepared verification restores exact approved audio transport bytes without transcoding', async()=>{
 const f=await fixture();await restorePreparedLibTvAudio(f.plan,f.ready,f.root);
 assert.equal(f.plan.mediaUploads[0].path,f.staged);assert.equal(f.plan.mediaUploads[0].sourceMediaSha256,hash('uploaded transport'));
});
for(const kind of ['source','staged','source-sha','transform','duplicate','outside']) test(`prepared transport rejects ${kind} drift`,async()=>{
 const f=await fixture(),d=f.ready.transportDerivations[0];
 if(kind==='source')await writeFile(f.source,'changed source');
 if(kind==='staged')await writeFile(f.staged,'changed transport');
 if(kind==='source-sha')d.sourceSha256='0'.repeat(64);
 if(kind==='transform')d.transform='change pitch';
 if(kind==='duplicate')f.ready.transportDerivations.push({...d});
 if(kind==='outside')d.stagedPath=join(f.root,'..','outside.wav');
 await assert.rejects(restorePreparedLibTvAudio(f.plan,f.ready,f.root),/prepared audio/);
});
test('UUID mention serialization spaces normalize without erasing prose changes',()=>{
 const token='{{Node 377ffbde-0fc8-4d45-a1b7-e12b8cebfb6d}}';
 assert.equal(canonicalLibTvPromptTransport(`音色${token}只参考。`),canonicalLibTvPromptTransport(`音色 ${token} 只参考。`));
 for(const altered of [`音色 ${token} 不参考。`,`音色\n${token}只参考。`,`音色  ${token}只参考。`,`音 色${token}只参考。`])assert.notEqual(canonicalLibTvPromptTransport(`音色${token}只参考。`),canonicalLibTvPromptTransport(altered));
 assert.notEqual(canonicalLibTvPromptTransport('A {{Node "alias"}} B'),canonicalLibTvPromptTransport('A{{Node "alias"}}B'));
});

test('reused preparation preserves exact existing image/audio labels and uploaded audio bytes',async()=>{
 const f=await fixture();await writeFile(join(f.root,'image.png'),'image');
 f.plan.mediaUploads[0].index=0;f.plan.mediaUploads[0].name='new-audio';
 f.plan.mediaUploads.unshift({type:'image',index:0,name:'new-image',path:join(f.root,'image.png')});
 f.plan.fingerprint.inputMedia.images=[{id:'image',path:'image.png',sha256:hash('image')}];f.plan.fingerprint.inputMedia.audio[0].id='voice';
 f.plan.canvasPrompt='{{Node "new-image"}} visual {{Node "new-audio"}} timbre';
 f.ready.fingerprint=structuredClone(f.plan.fingerprint);
 f.ready.reusedMediaBindings=[{type:'image',index:0,name:'old-image',sourceId:'image',sourceSha256:hash('image')},{type:'audio',index:0,name:'audio-1',sourceId:'voice',sourceSha256:hash('approved source')}];
 await restorePreparedLibTvAudio(f.plan,f.ready,f.root);
 assert.equal(f.plan.canvasPrompt,'{{Node "old-image"}} visual {{Node "audio-1"}} timbre');
 assert.equal(f.plan.mediaUploads[1].path,f.staged);
 assert.deepEqual(f.plan.mediaUploads.map(x=>x.name),['old-image','audio-1']);
});
test('reused media cannot substitute a changed approved source fingerprint',async()=>{
 const f=await fixture();f.ready.fingerprint={inputMedia:{audio:[]}};f.ready.reusedMediaBindings=[];
 await assert.rejects(restorePreparedLibTvAudio(f.plan,f.ready,f.root),/authority mismatch/);
});
