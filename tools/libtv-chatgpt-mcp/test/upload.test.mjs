import '../../../tests/helpers/clean-temp.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { uploadMedia, downloadMedia, validateMediaURL, identifyMedia } from '../src/upload.mjs';
const png = Buffer.from([137,80,78,71,13,10,26,10,0,0]);
const project = 'f079bc989f2148e99b5cf54ffdb6cbda';
const file = { file_id:'file-test', download_url:'https://files.oaiusercontent.com/test' };
test('URL boundary rejects local paths, private hosts and deceptive names', () => {
  for(const url of ['file:///etc/passwd','http://files.oaiusercontent.com/a','https://127.0.0.1/a','https://files.oaiusercontent.com.evil.test/a','https://user:secret@files.oaiusercontent.com/a','https://files.oaiusercontent.com:123/a','/mnt/data/a.png']) assert.throws(()=>validateMediaURL(url));
  assert.equal(validateMediaURL(file.download_url), file.download_url);
});
test('redirects revalidate destination and reject HTML disguised as image', async()=> {
  await assert.rejects(downloadMedia(file.download_url, async()=>new Response(null,{status:302,headers:{location:'https://127.0.0.1/a'}})),/HOST_NOT_ALLOWED/);
  await assert.rejects(downloadMedia(file.download_url, async()=>new Response('<html/>')), /UNSUPPORTED_MEDIA/);
  assert.deepEqual(identifyMedia(Buffer.from('0000ftypisom')),['video','mp4']);
});
test('upload reads back resource, deduplicates expired URLs and removes staged bytes', async()=> {
  const dir = await mkdtemp(join(tmpdir(),'libtv-upload-test-')); let calls=0;
  const bridge = { dir, run:async args=> { calls++; assert.equal(args[0],'upload'); assert.ok(!args.includes('--run')); return {nodeKey:'i-test'}; }, node:async()=>({nodeKey:'i-test',nodeType:'image',data:{url:['https://libtv-res.liblib.art/test.png']}}) };
  try {
    const first = await uploadMedia(bridge,{project,file},async()=>new Response(png));
    assert.equal(first.status,'uploaded');
    const replay = await uploadMedia(bridge,{project,file:{...file, download_url:'expired'}},async()=>{throw Error('must not fetch');});
    assert.deepEqual(first,replay); assert.equal(calls,1);
    assert.deepEqual((await readdir(join(dir,'uploads'))).map(x=>x.split('.').pop()),['json']);
  } finally { await rm(dir,{recursive:true,force:true}); }
});
test('lost CLI response remains unknown and never automatically reuploads',async()=> {
  const dir=await mkdtemp(join(tmpdir(),'libtv-upload-test-')); let calls=0;
  const bridge={dir,run:async()=>{calls++;throw Error('lost');}};
  try {
    assert.equal((await uploadMedia(bridge,{project,file},async()=>new Response(png))).status,'unknown');
    assert.equal((await uploadMedia(bridge,{project,file},async()=>new Response(png))).status,'unknown'); assert.equal(calls,1);
  } finally {await rm(dir,{recursive:true,force:true});}
});
test('failed readback returns reconciliation context without reuploading',async()=> {
  const dir=await mkdtemp(join(tmpdir(),'libtv-upload-test-')); let calls=0;
  const bridge={dir,run:async()=>{calls++;return {nodeKey:'i-created'};},node:async()=>{throw Error('read timeout');}};
  try {
    const result=await uploadMedia(bridge,{project,file},async()=>new Response(png));
    assert.equal(result.status,'unknown'); assert.match(result.name,/^ChatGPT-upload-/);
    assert.deepEqual(await uploadMedia(bridge,{project,file}),result); assert.equal(calls,1);
  } finally {await rm(dir,{recursive:true,force:true});}
});
