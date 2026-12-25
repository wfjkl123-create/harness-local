import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runReconcileLibTvRun } from '../../src/commands/reconcile-libtv-run.js';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';

async function fixture(change = () => {}, nodeKey = '11111111-2222-4333-8444-555555555555') {
  const root = await mkdtemp(join(tmpdir(), 'libtv-prepared-no-task-'));
  await mkdir(join(root, 'runs')); await mkdir(join(root, 'reviews'));
  const prepared = {
    id: 'prepared-1', kind: 'libtv_canvas_readback_verification', status: 'READY_FOR_USER_CANVAS_GENERATION',
    nodeKey, nodeName: 'first15', projectUuid: 'a'.repeat(32), segmentId: 'segment-001',
    paidGenerationTriggered: false, fingerprint: { sha256: 'b'.repeat(64) }, verification: { diffs: [] }
  };
  const run = { id: 'video-1', kind: 'libtv_video', status: 'UNCERTAIN',
    nodeKey, preparedNodeKey: nodeKey, canvasPreparationRunId: prepared.id,
    nodeName: prepared.nodeName, projectUuid: prepared.projectUuid, segmentId: prepared.segmentId,
    fingerprint: prepared.fingerprint, taskId: null, outputs: [], paidApprovalId: 'paid-1',
    commands: [{ args: ['node', nodeKey, '-p', prepared.projectUuid, '--run'], exitCode: 1 }] };
  change(prepared, run);
  await writeJsonAtomic(join(root, 'runs', 'prepared-1.json'), prepared);
  await writeJsonAtomic(join(root, 'runs', 'video-1.json'), run);
  await writeJsonAtomic(join(root, 'runs', 'libtv-video-owner.json'), { status: 'UNCERTAIN', runId: run.id });
  await writeJsonAtomic(join(root, 'reviews', 'paid-1.json'), {
    id: 'paid-1', kind: 'paid_generation_approval', maxPaidAttempts: 1, consumedByRunId: run.id
  });
  await writeFile(join(root, 'reviews', 'evidence.txt'), 'Operator verified no task was created; retain original failure diagnostics.');
  const args = ['--project', root, '--run', run.id, '--confirmed-node-created-no-task',
    '--node-key', nodeKey, '--evidence', 'reviews/evidence.txt', '--note', 'Verified prepared node submission failed before task creation'];
  return { root, args };
}

test('reconciles a failed submission on an exact verified prepared node without restoring approval', async () => {
  const { root, args } = await fixture();
  const result = await runReconcileLibTvRun(args);
  assert.equal(result.status, 'RECONCILED_NOT_SUBMITTED');
  assert.equal(result.reconciliation.paidApprovalRestored, false);
  assert.equal(result.reconciliation.automaticRetryAllowed, false);
  assert.equal((await readJson(join(root, 'runs', 'libtv-video-owner.json'))).status, 'RELEASED');
  assert.equal((await readJson(join(root, 'reviews', 'paid-1.json'))).consumedByRunId, 'video-1');
});

test('reconciles an official typed node key after human no-task confirmation', async () => {
  const { root, args } = await fixture(() => {}, 'v-ogvIRo8VtL');
  const result = await runReconcileLibTvRun(args);
  assert.equal(result.status, 'RECONCILED_NOT_SUBMITTED');
  assert.equal(result.nodeKey, 'v-ogvIRo8VtL');
  assert.equal(result.reconciliation.paidApprovalRestored, false);
  assert.equal(result.reconciliation.automaticRetryAllowed, false);
});

for (const [label, change] of [
  ['different node', p => { p.nodeKey = '99999999-2222-4333-8444-555555555555'; }],
  ['different fingerprint', p => { p.fingerprint = { sha256: 'c'.repeat(64) }; }],
  ['unverified canvas', p => { p.verification.diffs.push('prompt'); }],
  ['already triggered preparation', p => { p.paidGenerationTriggered = true; }],
  ['preparation has task', p => { p.taskId = '123'; }],
  ['preparation has output', p => { p.outputs = [{ path: 'video.mp4' }]; }],
  ['command targets different node', (_p, r) => { r.commands[0].args[1] = '99999999-2222-4333-8444-555555555555'; }],
  ['later successful submission', (_p, r) => { r.commands.push({ args: [...r.commands[0].args], exitCode: 0 }); }],
  ['later shorthand submission', (_p, r) => { r.commands.push({ args: ['node', r.nodeKey, '-r'], exitCode: 0 }); }],
  ['successful run', (_p, r) => { r.commands[0].exitCode = 0; }],
  ['known task', (_p, r) => { r.taskId = '123'; }]
]) {
  test(`keeps uncertain ownership and consumed approval for ${label}`, async () => {
    const { root, args } = await fixture(change);
    await assert.rejects(runReconcileLibTvRun(args));
    assert.equal((await readJson(join(root, 'runs', 'libtv-video-owner.json'))).status, 'UNCERTAIN');
    assert.equal((await readJson(join(root, 'runs', 'video-1.json'))).status, 'UNCERTAIN');
    assert.equal((await readJson(join(root, 'reviews', 'paid-1.json'))).consumedByRunId, 'video-1');
  });
}
