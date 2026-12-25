import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initializeProject } from '../../src/services/project-service.js';
import { runReconcileLibTvRun } from '../../src/commands/reconcile-libtv-run.js';
import { resumeLibTvVideoDownload } from '../../src/services/libtv-video-generation-service.js';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';
import { sha256File } from '../../src/storage/checksum.js';

const runId = 'run-interrupted';
const taskId = '20261105135203594618731';
const nodeKey = 'v-AbCdEfGh12';
const projectUuid = 'a'.repeat(32);

async function fixture(mutate = () => {}) {
  const root = await mkdtemp(join(tmpdir(), 'libtv-interrupted-submission-'));
  await initializeProject(root, { projectId: 'interrupted-submission-test', workflowVersion: 2 });
  for (const dir of ['runs', 'reviews', 'evidence', 'prompts/segment-001', 'assets']) {
    await mkdir(join(root, dir), { recursive: true });
  }
  await writeFile(join(root, 'prompts/segment-001/execution.txt'), '镜头一\n@图1 只提供产品。\n');
  await writeFile(join(root, 'prompts/segment-001/package.json'), '{}\n');
  await writeFile(join(root, 'assets/product.png'), 'isolated image bytes');
  const image = { id: 'product', path: 'assets/product.png', sha256: await sha256File(join(root, 'assets/product.png')) };
  const fingerprint = {
    segmentId: 'segment-001', sha256: 'f'.repeat(64),
    generationContract: {
      provider: 'libtv', transport: 'official_cli', projectUuid, nodeName: 'scene', model: 'Seedance 2.0 VIP',
      modeType: 'mixed2video',
      request: { duration: 15, ratio: '9:16', resolution: '480p', enableSound: true, count: 1, searchEnabled: 0, autoCompliance: true }
    },
    promptPath: 'prompts/segment-001/execution.txt',
    promptSha256: await sha256File(join(root, 'prompts/segment-001/execution.txt')),
    packagePath: 'prompts/segment-001/package.json',
    packageSha256: await sha256File(join(root, 'prompts/segment-001/package.json')),
    inputMedia: { images: [image], videos: [], audio: [] }
  };
  const snapshot = {
    model: 'Seedance 2.0 VIP', modeType: 'mixed2video', imageListOrder: ['i-AbCdEfGh12'],
    settings: { ratio: '9:16', resolution: '480p', duration: 15, enableSound: 'on', count: 1 },
    mixedList: [{ label: 'i1-product', mediaType: 'image', nodeId: 'i-AbCdEfGh12' }]
  };
  const prepared = {
    id: 'prepared-1', kind: 'libtv_canvas_readback_verification', status: 'READY_FOR_USER_CANVAS_GENERATION',
    segmentId: 'segment-001', projectUuid, nodeName: 'scene', nodeKey, fingerprint,
    paidGenerationTriggered: false, taskId: null, outputs: [], verification: { diffs: [], snapshot }
  };
  const run = {
    id: runId, kind: 'libtv_video', status: 'SUBMITTING', segmentId: 'segment-001', paidApprovalId: 'paid-1',
    fingerprint, projectUuid, nodeName: 'scene', taskId: null, nodeKey, preparedNodeKey: nodeKey,
    canvasPreparationRunId: prepared.id, commands: [{ executable: 'libtv', args: ['model', 'search'], exitCode: 0 }],
    outputs: [], createdAt: '2026-11-05T05:52:06.031Z', updatedAt: '2026-11-05T05:52:06.062Z'
  };
  const owner = { status: 'ACTIVE', runId, claimedAt: run.createdAt };
  const approval = {
    id: 'paid-1', kind: 'paid_generation_approval', actor: 'human', decision: 'approved', executor: 'libtv',
    segmentId: 'segment-001', maxPaidAttempts: 1, consumedByRunId: runId, consumedAt: run.createdAt,
    libtvProjectUuid: projectUuid, nodeName: 'scene', fingerprint, preparedNodeKey: nodeKey,
    canvasPreparationRunId: prepared.id, preparedNodeBindingEvidence: { snapshot }
  };
  const result = {
    nodeKey, nodeType: 'video', name: 'scene',
    data: {
      type: 'video', name: 'scene', action: 'video_generate', url: ['https://example.test/video.mp4'],
      taskInfo: { taskId, status: 2, loading: false, progressPercent: 100 },
      params: {
        prompt: '镜头一\n{{Node i-AbCdEfGh12}} 只提供产品。\n', model: snapshot.model, modeType: snapshot.modeType,
        count: 1, settings: snapshot.settings, advancedSettings: { search_enabled: 0, autoCompliance: 1 },
        imageList: [{ nodeId: 'i-AbCdEfGh12', label: 'i1-product' }], videoList: [], audioList: [],
        imageListOrder: ['i-AbCdEfGh12'], mixedListOrder: ['i-AbCdEfGh12']
      }
    }
  };
  const readback = {
    kind: 'official_libtv_cli_readback_v1', executable: 'libtv', args: ['node', nodeKey, '-p', projectUuid],
    exitCode: 0, paidGenerationTriggered: false, completedAt: '2026-11-05T06:00:00.000Z', result
  };
  const human = {
    kind: 'human_libtv_interrupted_submission_confirmation_v1', actor: 'human', decision: 'confirmed',
    originalRunId: runId, nodeKey, taskId, exactQuote: '已核实',
    requestQuote: `请在画布确认任务 ${taskId} 后回复已核实`, confirmedAt: '2026-11-05T06:17:00.000Z'
  };
  mutate({ run, owner, approval, prepared, readback, human, result });
  const values = { run, owner, approval, prepared, readback, humanConfirmation: human };
  const paths = {
    run: `runs/${runId}.json`, owner: 'runs/libtv-video-owner.json', approval: 'reviews/paid-1.json',
    prepared: 'runs/prepared-1.json', readback: 'evidence/readback.json', humanConfirmation: 'evidence/human.json'
  };
  const evidence = {};
  for (const [key, value] of Object.entries(values)) {
    const path = paths[key];
    await writeJsonAtomic(join(root, path), value);
    evidence[key] = { path, sha256: await sha256File(join(root, path)) };
  }
  const input = { kind: 'libtv_verified_interrupted_submission_v1', originalRunId: runId, expectedTaskId: taskId, evidence };
  await writeJsonAtomic(join(root, 'evidence/receipt.json'), input);
  return { root, run, approval };
}

const reconcile = root => runReconcileLibTvRun([
  '--project', root, '--run', runId, '--verified-interrupted-submission',
  '--input', 'evidence/receipt.json', '--note', 'user verified the original task in the canvas'
]);

test('attaches only the human-verified original task and keeps paid ownership for download resume', async () => {
  const { root, run, approval } = await fixture();
  const approvalBefore = await readFile(join(root, 'reviews/paid-1.json'));
  const recovered = await reconcile(root);
  assert.equal(recovered.status, 'INTERRUPTED_DOWNLOAD');
  assert.equal(recovered.taskId, taskId);
  assert.equal(recovered.reconciliation.paidApprovalRestored, false);
  assert.equal(recovered.reconciliation.newPaidAttempt, false);
  assert.equal(recovered.reconciliation.automaticRetryAllowed, false);
  assert.equal((await readJson(join(root, 'runs/libtv-video-owner.json'))).status, 'ACTIVE');
  assert.deepEqual(await readFile(join(root, 'reviews/paid-1.json')), approvalBefore);
  assert.deepEqual((await readJson(join(root, `runs/.reconciliation-history/${runId}-interrupted-submission.json`))).run, run);
  assert.equal((await readJson(join(root, 'reviews/paid-1.json'))).consumedByRunId, approval.consumedByRunId);
  await assert.rejects(reconcile(root), /checksum mismatch: run/);
});

test('recovered run resumes download without invoking generation and releases owner', async () => {
  const { root } = await fixture();
  await reconcile(root);
  const calls = [];
  const completed = await resumeLibTvVideoDownload(root, runId, { runner: async (executable, args) => {
    calls.push({ executable, args });
    assert.equal(args[0], 'download');
    assert.equal(args.includes('--run'), false);
    assert.equal(args[args.indexOf('--watermark') + 1], 'false');
    await writeFile(join(args[args.indexOf('--out') + 1], 'video.mp4'), 'isolated recovered video');
    return { code: 0, stdout: '{}', stderr: '' };
  } });
  assert.equal(completed.status, 'SUCCESS');
  assert.equal(completed.taskId, taskId);
  assert.equal(calls.length, 1);
  assert.equal((await readJson(join(root, 'runs/libtv-video-owner.json'))).status, 'RELEASED');
});

test('explicit one-time replacement preserves the stuck task and releases only local ownership', async () => {
  const { root, approval } = await fixture(({ result }) => {
    result.data.taskInfo.status = 6;
    result.data.taskInfo.loading = true;
    result.data.url = [];
  });
  const replacement = {
    kind: 'human_libtv_stuck_submission_replacement_authorization_v1', actor: 'human', decision: 'approved',
    originalRunId: runId, nodeKey, taskId, exactQuote: '批准重新生成一次',
    maxAdditionalAttempts: 1, acceptPossiblePriorCharge: true, automaticRetryAllowed: false,
    authorizedAt: '2026-11-05T06:30:00.000Z', recordedAt: '2026-11-05T06:31:00.000Z'
  };
  await writeJsonAtomic(join(root, 'evidence/replacement.json'), replacement);
  const receipt = await readJson(join(root, 'evidence/receipt.json'));
  receipt.disposition = 'AUTHORIZED_REPLACEMENT';
  receipt.evidence.replacementAuthorization = {
    path: 'evidence/replacement.json', sha256: await sha256File(join(root, 'evidence/replacement.json'))
  };
  await writeJsonAtomic(join(root, 'evidence/receipt.json'), receipt);
  const recovered = await reconcile(root);
  assert.equal(recovered.status, 'UNCERTAIN');
  assert.equal(recovered.taskId, taskId);
  assert.equal(recovered.reconciliation.oldTaskOutcomeStillUnknown, true);
  assert.equal(recovered.reconciliation.replacementAuthorizedSeparately, true);
  assert.equal(recovered.reconciliation.automaticRetryAllowed, false);
  const owner = await readJson(join(root, 'runs/libtv-video-owner.json'));
  assert.equal(owner.status, 'RELEASED');
  assert.equal(owner.oldTaskOutcomeStillUnknown, true);
  assert.equal((await readJson(join(root, 'reviews/paid-1.json'))).consumedByRunId, approval.consumedByRunId);
});

test('replacement without its informed authorization leaves the stuck run and owner unchanged', async () => {
  const { root } = await fixture(({ result }) => {
    result.data.taskInfo.status = 6;
    result.data.taskInfo.loading = true;
    result.data.url = [];
  });
  const receipt = await readJson(join(root, 'evidence/receipt.json'));
  receipt.disposition = 'AUTHORIZED_REPLACEMENT';
  await writeJsonAtomic(join(root, 'evidence/receipt.json'), receipt);
  const runBefore = await readFile(join(root, `runs/${runId}.json`));
  const ownerBefore = await readFile(join(root, 'runs/libtv-video-owner.json'));
  await assert.rejects(reconcile(root), /artifact path must be a project-relative path/);
  assert.deepEqual(await readFile(join(root, `runs/${runId}.json`)), runBefore);
  assert.deepEqual(await readFile(join(root, 'runs/libtv-video-owner.json')), ownerBefore);
});

for (const [label, mutate] of [
  ['run was not interrupted', ({ run }) => { run.status = 'UNCERTAIN'; }],
  ['owner was released', ({ owner }) => { owner.status = 'RELEASED'; }],
  ['approval was not consumed', ({ approval }) => { approval.consumedByRunId = null; }],
  ['prepared fingerprint changed', ({ prepared }) => { prepared.fingerprint = { sha256: 'e'.repeat(64) }; }],
  ['terminal task differs', ({ result }) => { result.data.taskInfo.taskId = '123'; }],
  ['terminal is still running', ({ result }) => { result.data.taskInfo.status = 6; result.data.url = []; }],
  ['readback could generate', ({ readback }) => { readback.args.push('--run'); }],
  ['prompt drift', ({ result }) => { result.data.params.prompt = 'changed'; }],
  ['media drift', ({ result }) => { result.data.params.imageList[0].nodeId = 'i-other'; }],
  ['resolution drift', ({ result }) => { result.data.params.settings.resolution = '720p'; }],
  ['sound drift', ({ result }) => { result.data.params.settings.enableSound = 'off'; }],
  ['human confirmed another task', ({ human }) => { human.taskId = '123'; }],
  ['confirmation predates readback', ({ human }) => { human.confirmedAt = '2026-11-05T05:00:00.000Z'; }],
  ['CLI invocation already has a result', ({ run }) => { run.commands.push({ executable: 'libtv', args: ['node', nodeKey, '-p', projectUuid, '--run'], exitCode: 1 }); }]
]) {
  test(`rejects ${label} without mutating run or owner`, async () => {
    const { root } = await fixture(mutate);
    const runBefore = await readFile(join(root, `runs/${runId}.json`));
    const ownerBefore = await readFile(join(root, 'runs/libtv-video-owner.json'));
    await assert.rejects(reconcile(root));
    assert.deepEqual(await readFile(join(root, `runs/${runId}.json`)), runBefore);
    assert.deepEqual(await readFile(join(root, 'runs/libtv-video-owner.json')), ownerBefore);
  });
}

test('rejects tampered evidence and ambiguous reconciliation decisions', async () => {
  const { root } = await fixture();
  await writeJsonAtomic(join(root, 'evidence/readback.json'), {});
  await assert.rejects(reconcile(root), /checksum mismatch/);
  await assert.rejects(runReconcileLibTvRun([
    '--project', root, '--run', runId, '--verified-interrupted-submission', '--confirmed-no-side-effects',
    '--input', 'evidence/receipt.json', '--note', 'ambiguous'
  ]), /exactly one/);
});

test('exact paid approval recovers its successful submission without another human confirmation', async () => {
  const { root } = await fixture(({ approval }) => {
    approval.createdAt = '2026-11-05T05:51:00.000Z';
    approval.note = `我已审阅，批准提交此节点 ${nodeKey}，指纹 ${'f'.repeat(64)}`;
  });
  const receipt = await readJson(join(root, 'evidence/receipt.json'));
  receipt.confirmationMode = 'PAID_APPROVAL_SUBMISSION';
  delete receipt.evidence.humanConfirmation;
  await writeJsonAtomic(join(root, 'evidence/receipt.json'), receipt);
  const recovered = await reconcile(root);
  assert.equal(recovered.status, 'INTERRUPTED_DOWNLOAD');
  assert.equal(recovered.taskId, taskId);
  assert.equal(recovered.reconciliation.newPaidAttempt, false);
  assert.equal((await readJson(join(root, 'runs/libtv-video-owner.json'))).status, 'ACTIVE');
});

test('paid approval confirmation rejects a note missing the exact node or fingerprint', async () => {
  const { root } = await fixture(({ approval }) => {
    approval.createdAt = '2026-11-05T05:51:00.000Z';
    approval.note = '批准提交此节点';
  });
  const receipt = await readJson(join(root, 'evidence/receipt.json'));
  receipt.confirmationMode = 'PAID_APPROVAL_SUBMISSION';
  delete receipt.evidence.humanConfirmation;
  await writeJsonAtomic(join(root, 'evidence/receipt.json'), receipt);
  const runBefore = await readFile(join(root, `runs/${runId}.json`));
  const ownerBefore = await readFile(join(root, 'runs/libtv-video-owner.json'));
  await assert.rejects(reconcile(root), /exact node and fingerprint paid approval/);
  assert.deepEqual(await readFile(join(root, `runs/${runId}.json`)), runBefore);
  assert.deepEqual(await readFile(join(root, 'runs/libtv-video-owner.json')), ownerBefore);
});

const observeFailure = root => runReconcileLibTvRun([
  '--project', root, '--run', runId, '--verified-observed-terminal-failure',
  '--input', 'evidence/failure-receipt.json', '--note', 'record official terminal failure; no generation or refund claim'
]);

async function failureFixture(mutate = () => {}) {
  const context = await fixture(values => {
    values.approval.createdAt = '2026-11-05T05:51:00.000Z';
    values.approval.note = `批准此节点 ${nodeKey} 指纹 ${'f'.repeat(64)} 一次`;
    values.result.data.taskInfo = { taskId, status: 3, loading: false, failedReason: 'provider reference compliance rejection' };
    values.result.data.url = [];
    mutate(values);
  });
  const receipt = await readJson(join(context.root, 'evidence/receipt.json'));
  receipt.kind = 'libtv_verified_observed_terminal_failure_v1';
  delete receipt.evidence.humanConfirmation;
  await writeJsonAtomic(join(context.root, 'evidence/failure-receipt.json'), receipt);
  return context;
}

test('observed terminal failure resolves interrupted submission without restoring approval or requiring invented human confirmation', async () => {
  const { root, run } = await failureFixture();
  const approvalBefore = await readFile(join(root, 'reviews/paid-1.json'));
  const recovered = await observeFailure(root);
  assert.equal(recovered.status, 'FAILED');
  assert.equal(recovered.taskId, taskId);
  assert.equal(recovered.terminalFailure.failureReason, 'provider reference compliance rejection');
  assert.equal(recovered.reconciliation.actor, 'system');
  for (const field of ['paidApprovalRestored', 'automaticRetryAllowed', 'newPaidAttempt', 'billingAmountVerified', 'refundVerified']) {
    assert.equal(recovered.reconciliation[field], false);
  }
  assert.equal((await readJson(join(root, 'runs/libtv-video-owner.json'))).status, 'RELEASED');
  assert.deepEqual(await readFile(join(root, 'reviews/paid-1.json')), approvalBefore);
  assert.deepEqual((await readJson(join(root, `runs/.reconciliation-history/${runId}-observed-terminal-failure.json`))).run, run);
  const projection = await readJson(join(root, 'ledger/projection.json'));
  assert.equal(projection.counts.failures, 1);
  assert.equal(projection.counts.paidClaims, 0);
  await assert.rejects(observeFailure(root), /checksum mismatch: run/);
  await assert.rejects(runReconcileLibTvRun([
    '--project', root, '--run', runId, '--verified-observed-terminal-failure', '--verified-interrupted-submission',
    '--input', 'evidence/failure-receipt.json', '--note', 'ambiguous'
  ]), /exactly one/);
});

async function replacedFailureFixture() {
  const { root } = await fixture(({ result, approval }) => {
    approval.createdAt = '2026-11-05T05:51:00.000Z';
    approval.note = `批准此节点 ${nodeKey} 指纹 ${'f'.repeat(64)} 一次`;
    result.data.taskInfo.status = 6;
    result.data.taskInfo.loading = true;
    result.data.url = [];
  });
  await writeJsonAtomic(join(root, 'evidence/replacement.json'), {
    kind: 'human_libtv_stuck_submission_replacement_authorization_v1', actor: 'human', decision: 'approved',
    originalRunId: runId, nodeKey, taskId, exactQuote: '批准重新生成一次', maxAdditionalAttempts: 1,
    acceptPossiblePriorCharge: true, automaticRetryAllowed: false,
    authorizedAt: '2026-11-05T06:30:00.000Z', recordedAt: '2026-11-05T06:31:00.000Z'
  });
  const prior = await readJson(join(root, 'evidence/receipt.json'));
  prior.disposition = 'AUTHORIZED_REPLACEMENT';
  prior.evidence.replacementAuthorization = {
    path: 'evidence/replacement.json', sha256: await sha256File(join(root, 'evidence/replacement.json'))
  };
  await writeJsonAtomic(join(root, 'evidence/receipt.json'), prior);
  await reconcile(root);
  await writeJsonAtomic(join(root, 'runs/libtv-video-owner.json'), { status: 'ACTIVE', runId: 'replacement-run' });
  const readback = await readJson(join(root, 'evidence/readback.json'));
  readback.completedAt = new Date().toISOString();
  readback.result.data.taskInfo = { taskId, status: 3, loading: false, failedReason: 'provider rejection' };
  await writeJsonAtomic(join(root, 'evidence/failure-readback.json'), readback);
  const paths = {
    run: `runs/${runId}.json`, owner: 'runs/libtv-video-owner.json', approval: 'reviews/paid-1.json',
    prepared: 'runs/prepared-1.json', readback: 'evidence/failure-readback.json',
    priorReconciliation: 'evidence/receipt.json', history: `runs/.reconciliation-history/${runId}-interrupted-submission.json`
  };
  const evidence = {};
  for (const [key, path] of Object.entries(paths)) evidence[key] = { path, sha256: await sha256File(join(root, path)) };
  await writeJsonAtomic(join(root, 'evidence/failure-receipt.json'), {
    kind: 'libtv_verified_observed_terminal_failure_v1', originalRunId: runId, expectedTaskId: taskId, evidence
  });
  return { root };
}

test('observed failure of a previously replaced task preserves another run owner and both history records', async () => {
  const { root } = await replacedFailureFixture();
  const ownerBefore = await readFile(join(root, 'runs/libtv-video-owner.json'));
  const historyBefore = await readFile(join(root, `runs/.reconciliation-history/${runId}-interrupted-submission.json`));
  const result = await observeFailure(root);
  assert.equal(result.status, 'FAILED');
  assert.equal(result.reconciliation.oldTaskOutcomeStillUnknown, false);
  assert.deepEqual(await readFile(join(root, 'runs/libtv-video-owner.json')), ownerBefore);
  assert.deepEqual(await readFile(join(root, `runs/.reconciliation-history/${runId}-interrupted-submission.json`)), historyBefore);
  const projection = await readJson(join(root, 'ledger/projection.json'));
  assert.equal(projection.counts.failures, 1);
});

for (const [label, mutate] of [
  ['successful task', ({ result }) => { result.data.taskInfo.status = 2; }],
  ['pending task', ({ result }) => { result.data.taskInfo.status = 6; result.data.taskInfo.loading = true; }],
  ['unexpected output', ({ result }) => { result.data.url = ['https://example.test/partial.mp4']; }],
  ['missing provider reason', ({ result }) => { delete result.data.taskInfo.failedReason; }],
  ['different task', ({ result }) => { result.data.taskInfo.taskId = '999'; }],
  ['stale observation', ({ readback }) => { readback.completedAt = '2026-11-05T05:52:06.040Z'; }],
  ['another active owner', ({ owner }) => { owner.runId = 'other-run'; }],
  ['released interrupted owner', ({ owner }) => { owner.status = 'RELEASED'; }],
  ['unconsumed approval', ({ approval }) => { approval.consumedByRunId = null; }],
  ['approval note missing binding', ({ approval }) => { approval.note = 'approved'; }],
  ['mutated prompt', ({ result }) => { result.data.params.prompt = 'different'; }],
  ['different model variant', ({ result }) => { result.data.params.model = 'star-video2-fast'; }],
  ['mutated media', ({ result }) => { result.data.params.imageList[0].nodeId = 'i-other'; }],
  ['completed run invocation', ({ run }) => { run.commands.push({ args: ['node', nodeKey, '-p', projectUuid, '--run'], exitCode: 1 }); }]
]) {
  test(`observed failure rejects ${label} without changing run, owner, or approval`, async () => {
    const { root } = await failureFixture(mutate);
    const paths = [`runs/${runId}.json`, 'runs/libtv-video-owner.json', 'reviews/paid-1.json'];
    const before = await Promise.all(paths.map(path => readFile(join(root, path))));
    await assert.rejects(observeFailure(root));
    assert.deepEqual(await Promise.all(paths.map(path => readFile(join(root, path)))), before);
  });
}

test('observed failure rejects tampered replacement provenance even with a freshly bound current receipt', async () => {
  const { root } = await replacedFailureFixture();
  const prior = await readJson(join(root, 'evidence/receipt.json'));
  prior.expectedTaskId = '999';
  await writeJsonAtomic(join(root, 'evidence/receipt.json'), prior);
  const input = await readJson(join(root, 'evidence/failure-receipt.json'));
  input.evidence.priorReconciliation.sha256 = await sha256File(join(root, 'evidence/receipt.json'));
  await writeJsonAtomic(join(root, 'evidence/failure-receipt.json'), input);
  const runBefore = await readFile(join(root, `runs/${runId}.json`));
  const ownerBefore = await readFile(join(root, 'runs/libtv-video-owner.json'));
  await assert.rejects(observeFailure(root), /prior replacement receipt mismatch/);
  assert.deepEqual(await readFile(join(root, `runs/${runId}.json`)), runBefore);
  assert.deepEqual(await readFile(join(root, 'runs/libtv-video-owner.json')), ownerBefore);
});

test('observed failure accepts the same canonical model-key mapping used by canvas preparation', async () => {
  const { root } = await failureFixture(({ result }) => { result.data.params.model = 'star-video2'; });
  assert.equal((await observeFailure(root)).status, 'FAILED');
});
