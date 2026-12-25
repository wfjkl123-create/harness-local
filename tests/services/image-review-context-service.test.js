import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { prepareImageReviewContext } from '../../src/services/image-review-context-service.js';
import { NO_SYMLINK } from '../helpers/platform.js';
const image = execFileSync('ffmpeg', ['-v','error','-f','lavfi','-i','testsrc=s=96x72','-frames:v','1','-f','image2pipe','-c:v','png','pipe:1']);
const hash=b=>createHash('sha256').update(b).digest('hex');

test('review overview and native crop remain bounded and never modify generation originals',async()=>{
  const root=await mkdtemp(join(tmpdir(),'review-context-'));await writeFile(join(root,'source.png'),image);
  const r=await prepareImageReviewContext(root,{id:'review-one',images:[{path:'source.png',sha256:hash(image),role:'candidate',detail:'right-third'}]});
  assert.equal(r.images.length,2);assert.ok(r.bytes<4*1024*1024);assert.equal(r.reviewerMustStartWithFreshContext,true);
  assert.equal(hash(await readFile(join(root,'source.png'))),hash(image));
  const crop=JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','json',join(root,r.images[1].path)]));
  assert.equal(crop.streams[0].width,32);assert.equal(crop.streams[0].height,72);
});

test('reviewer budget, changed source SHA, traversal and symlink violations fail before review dispatch',{ skip: NO_SYMLINK },async()=>{
  const root=await mkdtemp(join(tmpdir(),'review-context-guards-'));await writeFile(join(root,'source.png'),image);
  await assert.rejects(prepareImageReviewContext(root,{id:'budget',images:[{path:'source.png',role:'candidate'}]},{maxBytes:1}),/exceeds byte budget/);
  await assert.rejects(prepareImageReviewContext(root,{id:'sha',images:[{path:'source.png',sha256:'0'.repeat(64),role:'candidate'}]}),/SHA changed/);
  await assert.rejects(prepareImageReviewContext(root,{id:'traversal',images:[{path:'../outside.png',role:'candidate'}]}),/project-relative/);
  await symlink(join(root,'source.png'),join(root,'link.png'));
  await assert.rejects(prepareImageReviewContext(root,{id:'symlink',images:[{path:'link.png',role:'candidate'}]}),/symlinks/);
});
