import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { sha256File } from '../../src/storage/checksum.js';
import { prepareImageContext, inspectImageContext, claimImageContext, recordImageContextResult, buildImageContextHandoff } from '../../src/services/image-context-service.js';

import { NO_SYMLINK } from '../helpers/platform.js';
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'image-context-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'inputs'));
  await mkdir(join(root, 'prompts'));
  await writeFile(join(root, 'inputs/face.png'), Buffer.from('test-image-fixture'));
  await writeFile(join(root, 'prompts/portrait.txt'), 'Create a character candidate. Image1 controls facial identity only.');
  const manifest = { schemaVersion: 1, id: 'portrait-1', purpose: 'Character identity candidate', model: 'Test model', promptPath: 'prompts/portrait.txt',
    inputBindings: [{ id: 'face', path: 'inputs/face.png', sha256: await sha256File(join(root, 'inputs/face.png')), role: 'Facial identity only' }], maxSubmissions: 1, autoRetry: false };
  return { root, manifest };
}

test('prepared task and bounded handoff contain metadata, never prompt or image bytes', async t => {
  const { root, manifest } = await fixture(t);
  const task = await prepareImageContext(root, manifest);
  assert.equal(task.status, 'PLANNED');
  assert.equal(task.kind, 'image');
  assert.equal(task.submitCount, 0);
  assert.equal(task.manifest.inputBindings[0].bytes, 18);
  const handoff = await buildImageContextHandoff(root, task.id);
  assert.ok(handoff.bytes < 8192);
  assert.equal(handoff.containsImagePayload, false);
  assert.ok(handoff.text.includes('Facial identity only'));
  assert.ok(!handoff.text.includes('Create a character candidate'));
  assert.ok(!handoff.text.includes('test-image-fixture'));
  assert.equal((await prepareImageContext(root, manifest)).fingerprint, task.fingerprint);
});

test('changed prompt or input cannot be claimed and consumed id cannot be replaced', async t => {
  const { root, manifest } = await fixture(t);
  const task = await prepareImageContext(root, manifest);
  await writeFile(join(root, manifest.promptPath), 'A changed prompt.');
  await assert.rejects(claimImageContext(root, task.id, { fingerprint: task.fingerprint }), /prompt SHA changed/);
  await assert.rejects(prepareImageContext(root, manifest), /another fingerprint/);
  await writeFile(join(root, manifest.promptPath), 'Create a character candidate. Image1 controls facial identity only.');
  await writeFile(join(root, 'inputs/face.png'), 'tampered-input');
  await assert.rejects(inspectImageContext(root, task.id), /SHA or size changed/);
});

test('cross-process style concurrent claims consume exactly one attempt, UNKNOWN never resubmits', async t => {
  const { root, manifest } = await fixture(t);
  const task = await prepareImageContext(root, manifest);
  const claims = await Promise.allSettled([claimImageContext(root, task.id, { fingerprint: task.fingerprint }), claimImageContext(root, task.id, { fingerprint: task.fingerprint })]);
  assert.equal(claims.filter(item => item.status === 'fulfilled').length, 1);
  assert.equal(claims.filter(item => item.status === 'rejected').length, 1);
  await recordImageContextResult(root, task.id, { fingerprint: task.fingerprint, status: 'UNKNOWN', stage: 'submission_uncertain' });
  await assert.rejects(claimImageContext(root, task.id, { fingerprint: task.fingerprint }), /already consumed/);
  await assert.rejects(prepareImageContext(root, { ...manifest, parameters: { ratio: '4:3' } }), /another fingerprint/);
  const result = await recordImageContextResult(root, task.id, { fingerprint: task.fingerprint, status: 'RUNNING', taskId: 'platform-1', nodeId: 'node-1' });
  assert.equal(result.submitCount, 1);
  await assert.rejects(recordImageContextResult(root, task.id, { fingerprint: task.fingerprint, status: 'RUNNING', taskId: 'replacement-2' }), /cannot be replaced/);
});

test('two independent Node processes cannot both claim the same image submission', async t => {
  const { root, manifest } = await fixture(t);
  const task = await prepareImageContext(root, manifest);
  const moduleUrl = new URL('../../src/services/image-context-service.js', import.meta.url).href;
  const script = `import {claimImageContext} from ${JSON.stringify(moduleUrl)};try {await claimImageContext(process.argv[1],process.argv[2],{fingerprint:process.argv[3]});console.log('CLAIMED')}catch {console.log('BLOCKED')}`;
  const run = promisify(execFile);
  const results = await Promise.all([run(process.execPath, ['--input-type=module', '-e', script, root, task.id, task.fingerprint]), run(process.execPath, ['--input-type=module', '-e', script, root, task.id, task.fingerprint])]);
  assert.deepEqual(results.map(result => result.stdout.trim()).sort(), ['BLOCKED', 'CLAIMED']);
  assert.equal((await inspectImageContext(root, task.id)).submitCount, 1);
});

test('unchanged RUNNING observations do not manufacture progress, GENERATED remains reviewable', async t => {
  const { root, manifest } = await fixture(t);
  const task = await prepareImageContext(root, { ...manifest, contextPolicy: { transport: 'libtv-node-references', mainThreadImageBytes: 0 } });
  await claimImageContext(root, task.id, { fingerprint: task.fingerprint });
  const update = { fingerprint: task.fingerprint, status: 'RUNNING', taskId: 'platform-1', stage: 'platform_running' };
  const first = await recordImageContextResult(root, task.id, update, { now: () => 1000 });
  const second = await recordImageContextResult(root, task.id, update, { now: () => 600000 });
  assert.equal(second.lastProgressAt, first.lastProgressAt);
  const observed = await recordImageContextResult(root, task.id, { ...update, lastObservedAt: new Date(600000).toISOString() }, { now: () => 600000 });
  assert.equal(observed.lastProgressAt, first.lastProgressAt);
  assert.equal(observed.lastObservedAt, new Date(600000).toISOString());
  await writeFile(join(root, 'result.png'), 'generated-fixture');
  const sha256 = await sha256File(join(root, 'result.png'));
  const generated = await recordImageContextResult(root, task.id, { fingerprint: task.fingerprint, status: 'GENERATED', output: { path: 'result.png', sha256 } });
  assert.equal(generated.status, 'GENERATED');
  const reviewed = await recordImageContextResult(root, task.id, { fingerprint: task.fingerprint, status: 'GENERATED', review: { status: 'PASS', sha256, summary: 'Candidate visually checked.' } });
  assert.equal(reviewed.review.formalLockGranted, false);
});

test('output and visual review bind exact file SHA without granting formal lock', async t => {
  const { root, manifest } = await fixture(t);
  const task = await prepareImageContext(root, manifest);
  await claimImageContext(root, task.id, { fingerprint: task.fingerprint });
  await assert.rejects(recordImageContextResult(root, task.id, { fingerprint: task.fingerprint, status: 'SUCCEEDED' }), /actual output/);
  await writeFile(join(root, 'result.png'), 'generated-fixture');
  const sha256 = await sha256File(join(root, 'result.png'));
  await assert.rejects(recordImageContextResult(root, task.id, { fingerprint: task.fingerprint, status: 'SUCCEEDED', output: { path: 'result.png', sha256: '0'.repeat(64) } }), /SHA mismatch/);
  const done = await recordImageContextResult(root, task.id, { fingerprint: task.fingerprint, status: 'SUCCEEDED', taskId: 'platform-1', output: { path: 'result.png', sha256 }, review: { status: 'PASS', sha256, summary: 'Identity and texture checked on candidate.' } });
  assert.equal(done.review.formalLockGranted, false);
  await assert.rejects(claimImageContext(root, task.id, { fingerprint: task.fingerprint }), /already consumed/);
  assert.match((await buildImageContextHandoff(root, task.id)).text, /Identity and texture checked/);
});

test('input and output paths cannot traverse symlinks outside project', { skip: NO_SYMLINK }, async t => {
  const { root, manifest } = await fixture(t);
  const outside = await mkdtemp(join(tmpdir(), 'image-context-outside-'));
  t.after(() => rm(outside, { recursive: true, force: true }));
  await writeFile(join(outside, 'secret.png'), 'outside');
  await symlink(outside, join(root, 'escape'));
  await assert.rejects(prepareImageContext(root, { ...manifest, inputBindings: [{ ...manifest.inputBindings[0], path: 'escape/secret.png', sha256: await sha256File(join(outside, 'secret.png')) }] }), /symlinks/);
  await symlink(outside, join(root, 'work'));
  await assert.rejects(prepareImageContext(root, manifest), /symlinks/);
  assert.equal(await readFile(join(outside, 'secret.png'), 'utf8'), 'outside');
});

test('oversized text is rejected rather than silently polluting context', async t => {
  const { root, manifest } = await fixture(t);
  await assert.rejects(prepareImageContext(root, { ...manifest, purpose: 'x'.repeat(2000) }), /plain text/);
  await writeFile(join(root, manifest.promptPath), 'word '.repeat(8000));
  await assert.rejects(prepareImageContext(root, manifest), /size limit/);
});
