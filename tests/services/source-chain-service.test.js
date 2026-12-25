import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initChain, showChain, approveChain, submitChunk, reconcileChunk, syncChunk, qcChunk } from '../../src/services/source-chain-service.js';
import { recordProbe } from '../../src/services/capability-probe-service.js';

const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

async function project() {
  const root = await mkdtemp(join(tmpdir(), 'chain-'));
  await mkdir(join(root, 'p'));
  for (const f of ['a.mp4', 'a.mp3', 'b.mp4', 'b.mp3', 'probe.mp4']) await writeFile(join(root, 'p', f), 'x');
  await writeFile(join(root, 'p', 'L1.txt'), 'A 10-second video, first chunk.');
  await writeFile(join(root, 'p', 'L2.txt'), 'A 9-second video, second chunk.');
  await writeFile(join(root, 'p', 'plan.json'), JSON.stringify({
    id: 'c17', platform: 'higgsfield', model: 'wan3_0_prime', route: 'clip+audio+refs', resolution: '480p', aspectRatio: '9:16',
    chunks: [
      { key: 'L1', sourceStart: 6.07, sourceEnd: 16.07, duration: 10, prompt: 'p/L1.txt', sourceClip: 'p/a.mp4', sourceAudio: 'p/a.mp3', sourceClipUpload: U(1), sourceAudioUpload: U(2), ref1: U(3), refs: [U(4)] },
      { key: 'L2', sourceStart: 16.07, sourceEnd: 25.07, duration: 9, prompt: 'p/L2.txt', sourceClip: 'p/b.mp4', sourceAudio: 'p/b.mp3', sourceClipUpload: U(5), sourceAudioUpload: U(6), ref1: 'prev-last-frame', refs: [U(4)] }
    ]
  }));
  await writeFile(join(root, 'p', 'probe.json'), JSON.stringify({ id: 'probe-17', platform: 'higgsfield', model: 'wan3_0_prime', route: 'clip+audio+refs', segment: '17 16.07–25.07', whyHardest: '撩衣+转身+闺蜜画外音', output: 'p/probe.mp4',
    checks: Object.fromEntries(['identity', 'sourceAudio', 'moderation', 'accessories'].map(k => [k, { result: 'pass', evidence: 'contact sheet' }])) }));
  return root;
}

function fakeAdapter(log, { createResult } = {}) {
  let n = 100;
  return {
    async createJob(job) { log.push(job); return createResult ? createResult(job) : { code: 0, jobId: U(n++) }; },
    async getJob() { return { status: 'completed', url: 'https://cdn.example/x.mp4' }; },
    async upload() { return U(900 + log.length); },
    async download(_url, out) { await writeFile(out, 'video'); }
  };
}

const frame = v => new Uint8Array(16).fill(v);
const media = { // identical clean clips → passes
  async decodeFrames() { return { frames: Array.from({ length: 60 }, (_, i) => frame(10 + (i % 3))) }; },
  async decodeAudioMono() { return Int16Array.from({ length: 16000 * 2 }, (_, i) => Math.round(3000 * Math.sin(i / 400))); },
  async probeVideo() { return { duration: 10.03 }; },
  async renderContactSheet() {}, async extractFramePng(_p, out) { await writeFile(out, 'png'); }
};

test('chain refuses paid submits without a probe, then chains ref1 from the previous real last frame', async () => {
  const root = await project(); const log = [];
  const init = await initChain(root, 'p/plan.json');
  assert.equal(init.chunks.length, 2);
  const shown = await showChain(root, 'c17');
  assert.match(shown.chunks[0].prompt, /10-second/);
  assert.equal(shown.probe.ok, false);
  await approveChain(root, 'c17', { chunk: 'all', fingerprint: shown.packageFingerprint, statement: '用户：5段各交一次' });
  const refused = await submitChunk(root, 'c17', 'L1', fakeAdapter(log));
  assert.equal(refused.submitted, false);
  assert.match(refused.reason, /探针/);
  await recordProbe(root, 'p/probe.json');
  assert.equal((await submitChunk(root, 'c17', 'L2', fakeAdapter(log))).submitted, false, 'L2 cannot go before L1 passes QC');
  const s1 = await submitChunk(root, 'c17', 'L1', fakeAdapter(log));
  assert.equal(s1.submitted, true);
  assert.equal(log[0].prompt, 'A 10-second video, first chunk.');
  assert.equal((await submitChunk(root, 'c17', 'L1', fakeAdapter(log))).submitted, false, 'one submit per authorization');
  await syncChunk(root, 'c17', 'L1', fakeAdapter(log));
  const qc = await qcChunk(root, 'c17', 'L1', fakeAdapter(log), media);
  assert.equal(qc.pass, true, JSON.stringify(qc.failures));
  const s2 = await submitChunk(root, 'c17', 'L2', fakeAdapter(log));
  assert.equal(s2.submitted, true);
  assert.equal(s2.ref1, qc.lastFrameUpload, 'next chunk starts from the uploaded real last frame');
  const refs = log.at(-1).params.filter(([f]) => f === '--image-references').map(([, v]) => v);
  assert.equal(refs[0], qc.lastFrameUpload);
});

test('no job id means submit_unknown: no resubmit until reconciled; changing a prompt voids approval', async () => {
  const root = await project(); const log = [];
  await recordProbe(root, 'p/probe.json');
  await initChain(root, 'p/plan.json');
  const shown = await showChain(root, 'c17');
  await approveChain(root, 'c17', { chunk: 'L1', fingerprint: shown.chunks[0].fingerprint, statement: '用户：交一次' });
  const lost = await submitChunk(root, 'c17', 'L1', fakeAdapter(log, { createResult: () => ({ code: 1, jobId: null, message: 'no response' }) }));
  assert.equal(lost.status, 'submit_unknown');
  assert.equal((await submitChunk(root, 'c17', 'L1', fakeAdapter(log))).submitted, false);
  await reconcileChunk(root, 'c17', 'L1', { notCreated: true });
  assert.equal((await submitChunk(root, 'c17', 'L1', fakeAdapter(log))).submitted, true, 'verified not created → the one authorized submit may proceed');
  await writeFile(join(root, 'p', 'L2.txt'), 'A 9-second video, second chunk, revised.');
  const re = await initChain(root, 'p/plan.json');
  assert.equal(re.chunks.find(c => c.key === 'L2').status, 'planned');
  assert.equal(re.chunks.find(c => c.key === 'L1').status, 'submitted', 'unchanged chunk keeps its state');
  const state = JSON.parse(await readFile(join(root, 'chains', 'c17', 'state.json'), 'utf8'));
  assert.equal(state.L1.attempts.length, 2);
});

test('QC failure blocks the next chunk', async () => {
  const root = await project(); const log = [];
  await recordProbe(root, 'p/probe.json');
  await initChain(root, 'p/plan.json');
  const shown = await showChain(root, 'c17');
  await approveChain(root, 'c17', { chunk: 'all', fingerprint: shown.packageFingerprint, statement: '整条一次授权' });
  await submitChunk(root, 'c17', 'L1', fakeAdapter(log));
  await syncChunk(root, 'c17', 'L1', fakeAdapter(log));
  const bad = { ...media, async decodeFrames(p) { return { frames: Array.from({ length: 60 }, (_, i) => frame(p.endsWith('L1.mp4') && i > 30 ? 200 : 10)) }; } };
  const qc = await qcChunk(root, 'c17', 'L1', fakeAdapter(log), bad);
  assert.equal(qc.pass, false);
  assert.ok(qc.failures.some(f => f.code === 'unexplained_jump'));
  const next = await submitChunk(root, 'c17', 'L2', fakeAdapter(log));
  assert.equal(next.submitted, false);
});

test('cost estimates are priced with the same reference media the chunk will be submitted with', async () => {
  const root = await project(); const costs = [];
  await recordProbe(root, 'p/probe.json');
  await initChain(root, 'p/plan.json');
  const adapter = { ...fakeAdapter([]), async cost(job) { costs.push(job); return job.params.some(([f]) => f === '--video-references') ? 32.5 : 16.25; }, async balance() { return 1000; } };
  const shown = await showChain(root, 'c17', adapter);
  assert.equal(shown.chunks[0].estimatedCredits, 32.5, 'reference video doubles the Wan price');
  assert.equal(shown.estimatedCredits, 65);
  const flags = job => Object.fromEntries(['--video-references', '--audio-references'].map(f => [f, job.params.find(([k]) => k === f)?.[1]]));
  assert.deepEqual(flags(costs[0]), { '--video-references': U(1), '--audio-references': U(2) });
  assert.deepEqual(flags(costs[1]), { '--video-references': U(5), '--audio-references': U(6) });
  assert.equal(costs[1].params.filter(([f]) => f === '--image-references').length, 2, 'unknown last frame still counted as one image');
  await approveChain(root, 'c17', { chunk: 'L1', fingerprint: shown.chunks[0].fingerprint, statement: '用户：交一次' });
  costs.length = 0;
  await submitChunk(root, 'c17', 'L1', adapter);
  const state = JSON.parse(await readFile(join(root, 'chains', 'c17', 'state.json'), 'utf8'));
  assert.equal(state.L1.attempts[0].estimatedCredits, 32.5);
  assert.deepEqual(flags(costs[0]), { '--video-references': U(1), '--audio-references': U(2) });
  assert.deepEqual(costs[0].params.filter(([f]) => f === '--image-references').map(([, v]) => v), [U(3), U(4)]);
});
