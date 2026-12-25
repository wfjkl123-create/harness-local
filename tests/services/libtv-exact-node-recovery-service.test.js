import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeJsonAtomic, readJson } from '../../src/storage/json-store.js';
import { sha256File } from '../../src/storage/checksum.js';
import { initializeProject } from '../../src/services/project-service.js';
import { resumeLibTvVideoDownload } from '../../src/services/libtv-video-generation-service.js';
import { recoverExactLibTvNodeResult } from '../../src/services/libtv-exact-node-recovery-service.js';

const key = '11111111-2222-4333-8444-555555555555';
const fingerprint = { sha256: 'a'.repeat(64), generationContract: { request: { count: 1, searchEnabled: 0, autoCompliance: true } }, inputMedia: { images: [], videos: [], audio: [] } };
async function fixture(mutate = () => {}) {
  const root = await mkdtemp(join(tmpdir(), 'exact-node-recovery-'));
  await initializeProject(root, { projectId: 'exact-recovery-test', workflowVersion: 1 });
  for (const dir of ['runs', 'reviews', 'evidence']) await mkdir(join(root, dir), { recursive: true });
  const run = { id: 'run-1', kind: 'libtv_video', status: 'UNCERTAIN', taskId: null, nodeKey: null,
    outputs: [], segmentId: 'segment-001', paidApprovalId: 'paid-1', projectUuid: 'b'.repeat(32), nodeName: 'scene', fingerprint,
    commands: [{ executable: 'libtv', args: ['node', 'create', 'scene'], exitCode: 1 }] };
  const snapshot = { model: 'Seedance 2.0 VIP', modeType: 'singleImage2video',
    settings: { ratio: '9:16', resolution: '480p', duration: 12, enableSound: 'on', count: 1 }, mixedList: [] };
  const prepared = { projectUuid: run.projectUuid, nodeName: run.nodeName, fingerprint, canvasPrompt: 'scene prompt',
    run: { kind: 'libtv_canvas_preparation', status: 'READY_FOR_USER_CANVAS_GENERATION',
      projectUuid: run.projectUuid, nodeName: run.nodeName, fingerprint, nodeKey: key, paidGenerationTriggered: false,
      verification: { diffs: [], snapshot } } };
  const invocation = { kind: 'exact_node_live_invocation_observation_v1', actor: 'system', originalRunId: run.id,
    paidApprovalId: run.paidApprovalId, fingerprintSha256: fingerprint.sha256, nodeKey: key, invocationCount: 1,
    executable: 'libtv', args: ['node', key, '-p', run.projectUuid, '--run'], exitCode: 0,
    status: 'CLI_TERMINAL_SUCCESS', terminalResultPath: 'evidence/terminal.json' };
  const terminal = { nodeKey: key, nodeType: 'video', taskId: '12345', status: 2, data: { name: 'scene', type: 'video',
    action: 'video_generate', url: ['https://example.test/clip.mp4'], taskInfo: { status: 2, taskId: '12345' },
    params: { ...snapshot, prompt: 'scene prompt', count: 1, advancedSettings: { search_enabled: 0, autoCompliance: 1 },
      imageListOrder: [], mixedListOrder: [], imageList: [], videoList: [], audioList: [] } } };
  const approval = { kind: 'paid_generation_approval', maxPaidAttempts: 1, consumedByRunId: run.id, actor: 'human',
    decision: 'approved', executor: 'libtv', libtvProjectUuid: run.projectUuid, nodeName: run.nodeName, fingerprint };
  mutate({ run, prepared, invocation, terminal, approval });
  await writeJsonAtomic(join(root, 'runs/run-1.json'), run);
  await writeJsonAtomic(join(root, 'runs/libtv-video-owner.json'), { status: 'UNCERTAIN', runId: run.id });
  await writeJsonAtomic(join(root, 'reviews/paid-1.json'), approval);
  const receipt = {};
  for (const [name, value] of Object.entries({ prepared, invocation, terminal })) {
    const path = `evidence/${name}.json`;
    await writeJsonAtomic(join(root, path), value);
    receipt[`${name}Evidence`] = { path, sha256: await sha256File(join(root, path)) };
  }
  return { root, receipt, run };
}
test('adopts same original run, retains uncertainty evidence and consumed approval, enables download only', async () => {
  const { root, receipt, run } = await fixture();
  const approvalBefore = await readFile(join(root, 'reviews/paid-1.json'));
  const result = await recoverExactLibTvNodeResult(root, { runId: run.id, receipt });
  assert.equal(result.status, 'INTERRUPTED_DOWNLOAD');
  assert.equal(result.taskId, '12345');
  assert.equal(result.nodeKey, key);
  assert.equal(result.recovery.actor, 'system');
  assert.equal(result.recovery.newPaidAttempt, false);
  assert.deepEqual(await readJson(join(root, 'runs/run-1.before-exact-node-recovery.json')), run);
  assert.deepEqual(await readFile(join(root, 'reviews/paid-1.json')), approvalBefore);
  assert.equal((await readJson(join(root, 'runs/libtv-video-owner.json'))).status, 'UNCERTAIN');
  await assert.rejects(recoverExactLibTvNodeResult(root, { runId: run.id, receipt }), /original UNCERTAIN/);
});
test('adopts first exact-node generation after upload failure before any create or run', async () => {
  const { root, receipt, run } = await fixture(({ run }) => {
    run.commands = [{ executable: 'libtv', args: ['upload', 'image'], exitCode: 0 },
      { executable: 'libtv', args: ['upload', 'depth'], exitCode: 1 }];
  });
  assert.equal((await recoverExactLibTvNodeResult(root, { runId: run.id, receipt })).status, 'INTERRUPTED_DOWNLOAD');
});
for (const [name, mutate, expected] of [
  ['non-upload transport command', ({ run }) => { run.commands = [{ executable: 'libtv', args: ['unknown'], exitCode: 1 }]; }, /upload-only failure/],
  ['already successful upload-only sequence', ({ run }) => { run.commands = [{ executable: 'libtv', args: ['upload', 'depth'], exitCode: 0 }]; }, /upload-only failure/],
  ['previous generation invocation', ({ run }) => { run.commands = [{ executable: 'libtv', args: ['node', key, '--run'], exitCode: 1 }]; }, /already invoked generation/],
  ['absent task', ({ terminal }) => { delete terminal.taskId; }, /node\/type\/task/],
  ['unconfirmed invocation', ({ invocation }) => { invocation.status = 'WAITING_FOR_CLI_TERMINAL'; }, /invocation evidence/],
  ['second invocation', ({ invocation }) => { invocation.invocationCount = 2; }, /invocation evidence/],
  ['wrong node', ({ terminal }) => { terminal.nodeKey = '99999999-2222-4333-8444-555555555555'; }, /node\/type\/task/],
  ['output missing', ({ terminal }) => { terminal.data.url = []; }, /output identity/],
  ['480p changed', ({ terminal }) => { terminal.data.params.settings = { ...terminal.data.params.settings, resolution: '720p' }; }, /resolution drift/],
  ['count changed', ({ terminal }) => { terminal.data.params.count = 2; }, /count drift/],
  ['advanced changed', ({ terminal }) => { terminal.data.params.advancedSettings.search_enabled = 1; }, /advanced setting drift/],
  ['order changed', ({ terminal }) => { terminal.data.params.mixedListOrder = ['other']; }, /mixedListOrder drift/],
  ['prompt changed', ({ terminal }) => { terminal.data.params.prompt = 'different'; }, /prompt drift/],
  ['unconsumed approval', ({ approval }) => { approval.consumedByRunId = 'other'; }, /consumed original/],
  ['failed terminal', ({ terminal }) => { terminal.status = 3; }, /confirmed success/]
]) test(`rejects ${name} without modifying original run`, async () => {
  const { root, receipt, run } = await fixture(mutate);
  const before = await readFile(join(root, 'runs/run-1.json'));
  await assert.rejects(recoverExactLibTvNodeResult(root, { runId: run.id, receipt }), expected);
  assert.deepEqual(await readFile(join(root, 'runs/run-1.json')), before);
});
test('rejects terminal bytes changed after receipt hash', async () => {
  const { root, receipt, run } = await fixture();
  await writeJsonAtomic(join(root, receipt.terminalEvidence.path), { status: 2 });
  await assert.rejects(recoverExactLibTvNodeResult(root, { runId: run.id, receipt }), /checksum mismatch/);
});

test('recovered run completes existing download-only chain and releases original owner', async () => {
  const { root, receipt, run } = await fixture();
  await recoverExactLibTvNodeResult(root, { runId: run.id, receipt });
  const calls = [];
  const completed = await resumeLibTvVideoDownload(root, run.id, { runner: async (executable, args) => {
    calls.push({ executable, args });
    assert.equal(executable, 'libtv');
    assert.equal(args[0], 'download');
    assert.equal(args.includes('--run'), false);
    await writeFile(join(args[args.indexOf('--out') + 1], 'video.mp4'), 'isolated test output');
    return { code: 0, stdout: '{}', stderr: '' };
  } });
  assert.equal(completed.status, 'SUCCESS');
  assert.equal(calls.length, 1);
  assert.equal(completed.outputs.length, 1);
  assert.equal((await readJson(join(root, 'runs/libtv-video-owner.json'))).status, 'RELEASED');
  assert.equal((await readJson(join(root, 'reviews/paid-1.json'))).consumedByRunId, run.id);
});
