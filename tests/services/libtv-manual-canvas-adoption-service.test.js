import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { adoptLibTvManualCanvasGeneration as adopt, normalizeCanvasPrompt } from '../../src/services/libtv-manual-canvas-adoption-service.js';
import { runAdoptLibTvManualCanvasGeneration } from '../../src/commands/adopt-libtv-manual-canvas-generation.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const NODE = 'v-AbCdEf1234';
const PROMPT = '素材分工\n@图1：只取双手。\n@图2：只取产品。\n\n镜头一，放下并松手。';
const VIDEO = 'generated-video-bytes';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'manual-canvas-adoption-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const put = async (path, value) => {
    await mkdir(join(root, path, '..'), { recursive: true });
    await writeFile(join(root, path), typeof value === 'string' ? value : JSON.stringify(value));
  };
  await put('prompt.txt', PROMPT); await put('package.json', '{"p":1}');
  await put('hands.png', 'hands'); await put('product.png', 'product');
  await put('outputs/tail/video.mp4', VIDEO);
  const videoSha = hash(VIDEO);
  const snapshot = {
    model: 'Seedance 2.0 VIP', modeType: 'mixed2video', imageListOrder: ['i-hands', 'i-product'],
    settings: { ratio: '9:16', resolution: '480p', duration: 4, enableSound: 'on', count: 1 },
    mixedList: [{ label: 'i1-abc', mediaType: 'image', nodeId: 'i-hands' }, { label: 'i2-abc', mediaType: 'image', nodeId: 'i-product' }]
  };
  const fingerprint = {
    segmentId: 'segment-tail', sha256: 'f'.repeat(64),
    generationContract: { provider: 'libtv', request: { duration: 4 } },
    promptPath: 'prompt.txt', promptSha256: hash(PROMPT), packagePath: 'package.json', packageSha256: hash('{"p":1}'),
    inputMedia: { images: [{ id: 'hands', path: 'hands.png', sha256: hash('hands') }, { id: 'product', path: 'product.png', sha256: hash('product') }] }
  };
  const prep = {
    id: 'libtv-canvas-prep-x', kind: 'libtv_canvas_preparation', status: 'READY_FOR_USER_CANVAS_GENERATION',
    segmentId: 'segment-tail', projectUuid: 'a'.repeat(32), nodeName: 'tail-node', nodeKey: NODE, taskId: null,
    paidGenerationTriggered: false, fingerprint, verification: { diffs: [], snapshot }
  };
  const readback = {
    nodeKey: NODE,
    data: {
      name: 'tail-node', url: [`https://libtv-res.liblib.art/sd-gen-save-img/x/${videoSha}.mp4`],
      taskInfo: { taskId: '20261106165103942468731', status: 2, loading: false, progressPercent: 100 },
      params: {
        model: snapshot.model, modeType: snapshot.modeType, count: 1, imageListOrder: snapshot.imageListOrder,
        settings: { ratio: '9:16', resolution: '480p', duration: 4, enableSound: 'on', enablePortraitCheck: 1 },
        prompt: '素材分工\n{{Node i-hands}} ：只取双手。\n{{Node i-product}} ：只取产品。\n\n镜头一，放下并松手。'
      }
    }
  };
  const state = { projectId: 'p', artifacts: [{ id: 'video-tail-v1', type: 'video_segment', segmentId: 'segment-tail', status: 'locked',
    path: 'outputs/tail/video.mp4', sha256: videoSha, lockedByReviewId: 'review-gate5' }] };
  const cliRun = { id: 'libtv-video-cli', kind: 'libtv_video', status: 'RECONCILED_NOT_SUBMITTED', segmentId: 'segment-tail', nodeKey: NODE, taskId: null };
  await put('project-state.json', state);
  await put(`runs/${prep.id}.json`, prep);
  await put('runs/libtv-video-cli.json', cliRun);
  await put('runs/libtv-video-owner.json', { status: 'RELEASED', runId: 'libtv-video-cli' });
  const writeReadback = async () => { await put('reviews/readback.json', readback); return hash(JSON.stringify(readback)); };
  const input = {
    kind: 'libtv_manual_canvas_generation_adoption_v1', segmentId: 'segment-tail', canvasPreparationRunId: prep.id,
    videoArtifactId: 'video-tail-v1', taskId: '20261106165103942468731',
    readback: { path: 'reviews/readback.json', sha256: await writeReadback() },
    humanConfirmation: { actor: 'human', userStatement: '生成好了' }, note: 'web generation after CLI interruption'
  };
  const rebind = async () => { input.readback.sha256 = await writeReadback(); };
  return { root, put, prep, readback, state, cliRun, input, rebind, invoke: () => adopt(root, input, { id: 'libtv-video-adopted', now: '2026-11-06T09:00:00.000Z' }) };
}

test('normalizes labelled and node-ID canvas placeholders to positional media tokens', () => {
  const order = ['i-a', 'i-b'];
  assert.equal(normalizeCanvasPrompt('{{Node "l1"}}：x {{Node i-b}} ：y', order, { 'i-a': 'l1', 'i-b': 'l2' }), '@图1：x @图2：y');
  assert.throws(() => normalizeCanvasPrompt('{{Node i-z}}', order), /unbound media/);
});

test('CLI adopts a verified web generation as one SUCCESS run without consuming approvals', async t => {
  const f = await fixture(t);
  await f.put('input.json', f.input);
  const run = await runAdoptLibTvManualCanvasGeneration(['--project', f.root, '--input', 'input.json'], { id: 'libtv-video-adopted', now: '2026-11-06T09:00:00.000Z' });
  assert.equal(run.status, 'SUCCESS');
  assert.equal(run.taskId, '20261106165103942468731');
  assert.equal(run.paidApprovalId, null);
  assert.equal(run.submissionChannel, 'libtv_web_canvas_manual');
  assert.deepEqual(run.outputs, [{ path: 'outputs/tail/video.mp4', sha256: hash(VIDEO), videoArtifactId: 'video-tail-v1' }]);
  assert.equal(run.adoption.paidApprovalConsumed, false);
  const stored = JSON.parse(await readFile(join(f.root, 'runs/libtv-video-adopted.json')));
  assert.deepEqual(stored, run);
  await assert.rejects(f.invoke, /already has a SUCCESS/);
});

for (const [name, mutate, pattern] of [
  ['prompt drift', async f => { f.readback.data.params.prompt += '额外动作'; await f.rebind(); }, /prompt differs/],
  ['settings drift', async f => { f.readback.data.params.settings.duration = 5; await f.rebind(); }, /settings differ/],
  ['image order drift', async f => { f.readback.data.params.imageListOrder = ['i-product', 'i-hands']; await f.rebind(); }, /image order/],
  ['non-terminal task', async f => { f.readback.data.taskInfo.status = 1; await f.rebind(); }, /terminal success/],
  ['platform output mismatch', async f => { f.readback.data.url = ['https://x/other.mp4']; await f.rebind(); }, /output name/],
  ['readback tampering', async f => { f.readback.data.name = 'other'; await f.put('reviews/readback.json', f.readback); }, /readback SHA mismatch/],
  ['video bytes drift', async f => { await f.put('outputs/tail/video.mp4', 'changed'); }, /locked video bytes changed/],
  ['unreconciled CLI run', async f => { await f.put('runs/libtv-video-cli.json', { ...f.cliRun, status: 'UNCERTAIN' }); }, /reconciled as not submitted/],
  ['existing success', async f => { await f.put('runs/libtv-video-old.json', { id: 'old', kind: 'libtv_video', status: 'SUCCESS', segmentId: 'segment-tail', taskId: '1', nodeKey: 'v-other12345' }); }, /already has a SUCCESS/],
  ['prompt bytes changed', async f => { await f.put('prompt.txt', `${PROMPT}改`); }, /prompt bytes changed/],
  ['missing human quote', async f => { f.input.humanConfirmation.userStatement = ' '; }, /humanConfirmation/]
]) test(`refuses ${name} and writes no run`, async t => {
  const f = await fixture(t);
  await mutate(f);
  await assert.rejects(f.invoke, pattern);
  const runs = await readdir(join(f.root, 'runs'));
  assert.ok(!runs.includes('libtv-video-adopted.json'));
});
