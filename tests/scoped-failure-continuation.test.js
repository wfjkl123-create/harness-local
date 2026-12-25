import './helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readJson, writeJsonAtomic } from '../src/storage/json-store.js';
import { sha256File } from '../src/storage/checksum.js';
import { recordScopedFailureContinuation, assertScopedFailureContinuationGate, scopedFailureEventsSha256,
  SCOPED_FAILURE_CONTINUATION_QUOTE as quote } from '../src/services/scoped-failure-continuation-service.js';
import { assertGenerationFailureGate } from '../src/services/generation-failure-service.js';
import { recoverJsonTransactions } from '../src/storage/transaction-journal.js';

const projectId = 'caixi-underwear-first9-depth-20261009';
const scopes = [
  ['segment-002', 'aff12666-d938-477d-8516-2565f1657cd4', '15717a1a0cca30644c0e4e3f621d7ac39395eddc537dec5662d634853662eb08'],
  ['segment-003', '5d42efde-ffd8-4580-a6a6-e1236b17c94a', 'ba9cd4d164e7a5c26fab3f945cbef6fddc924c804cd1ddd76bfdfa1404c734b5']
];
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'scoped-first-continuation-'));
  for (const folder of ['runs', 'reviews', 'evidence']) await mkdir(join(root, folder));
  const ledger = { projectId, id: 'generation-failure-ledger', status: 'AWAITING_HUMAN_REVIEW_AFTER_REWORK',
    policyStatus: 'MISSING_UNAPPROVED_LIMIT', maxFailedGeneratedOutputs: null, events: [
      { id: 'prior-failure', segmentId: 'segment-001', rootCauseKey: 'POST_GENERATION_EXTERNAL_AUDIT_FAIL',
        humanReviewed: false, workflowStatus: 'AWAITING_HUMAN_REVIEW_AFTER_REWORK', observableProblem: 'brand visible', nested: { preserved: true } }
    ] };
  await writeJsonAtomic(join(root, 'runs/generation-failure-ledger.json'), ledger);
  const targets = scopes.map(([segmentId, nodeKey, fingerprintSha256], i) => ({ segmentId, nodeKey, fingerprintSha256,
    maxPaidAttempts: 1, canvasPreparationRunId: `canvas-prep-${i}`, fingerprint: { segmentId, sha256: fingerprintSha256,
      generationContract: { provider: 'libtv', model: 'Seedance 2.0 Fast VIP', request: { resolution: '480p', count: 1, duration: 4, ratio: '9:16', enableSound: true } } } }));
  for (const t of targets) await writeJsonAtomic(join(root, `runs/${t.canvasPreparationRunId}.json`), {
    id: t.canvasPreparationRunId, kind: 'libtv_canvas_preparation', status: 'READY_FOR_USER_CANVAS_GENERATION',
    nodeKey: t.nodeKey, segmentId: t.segmentId, taskId: null, paidGenerationTriggered: false, fingerprint: t.fingerprint,
    verification: { diffs: [], snapshot: { model: 'Seedance 2.0 Fast VIP', settings: { resolution: '480p', duration: 4, ratio: '9:16', enableSound: 'on' } } }
  });
  const authorizationPath = 'evidence/current-human.json';
  const human = { kind: 'human_scoped_failure_continuation_authorization', actor: 'human', decision: 'approved', projectId, quote,
    preserveFailureRecords: true, failedSegmentId: 'segment-001', maxNewPaidSubmissions: 2,
    automaticPaidRetryAllowed: false, priorOutputAdopted: false, priorFailureResolved: false,
    targets: targets.map(({ segmentId, nodeKey, fingerprintSha256, fingerprint }) => ({ segmentId, nodeKey, fingerprintSha256, fingerprint, maxPaidSubmissions: 1, isFirstSubmission: true })) };
  await writeJsonAtomic(join(root, authorizationPath), human);
  const input = { actor: 'human', quote, authorizationPath, authorizationSha256: await sha256File(join(root, authorizationPath)),
    preservedEventsSha256: scopedFailureEventsSha256(ledger.events), targets };
  return { root, ledger, human, targets, input };
}
test('exact first submissions preserve historical event bytes and narrow policy without closing failure', async () => {
  const f = await fixture(), before = JSON.stringify(f.ledger.events);
  const { disposition } = await recordScopedFailureContinuation(f.root, f.input);
  const ledger = await readJson(join(f.root, 'runs/generation-failure-ledger.json'));
  assert.equal(JSON.stringify(ledger.events), before);
  assert.equal(disposition.priorFailureClosed, false);
  assert.equal(ledger.events[0].humanReviewed, false);
  assert.equal(ledger.maxFailedGeneratedOutputs, 3);
  for (const t of f.targets) assert.equal(await assertGenerationFailureGate(f.root, t.fingerprint), true);
  await assert.rejects(assertGenerationFailureGate(f.root, { segmentId: 'segment-001', sha256: 'f'.repeat(64) }), /only exact/);
  await assert.rejects(assertGenerationFailureGate(f.root, { ...f.targets[0].fingerprint, sha256: 'b'.repeat(64) }), /only exact/);
  await assert.rejects(recordScopedFailureContinuation(f.root, f.input), /unresolved first-segment/);
});
test('new claim consumes target first-attempt allowance but permits the other exact target', async () => {
  const f = await fixture(); await recordScopedFailureContinuation(f.root, f.input);
  await writeJsonAtomic(join(f.root, 'runs/claimed.json'), { kind: 'libtv_video', status: 'PREPARING', segmentId: 'segment-002', fingerprint: f.targets[0].fingerprint });
  await assert.rejects(assertGenerationFailureGate(f.root, f.targets[0].fingerprint), /already claimed/);
  assert.equal(await assertGenerationFailureGate(f.root, f.targets[1].fingerprint), true);
});
test('changed human bytes, ledger events, new FAIL, terminal cap, policy and evidence fail closed', async () => {
  for (const mutation of ['human', 'event', 'new-fail', 'terminal', 'policy', 'evidence']) {
    const f = await fixture(), { disposition } = await recordScopedFailureContinuation(f.root, f.input);
    let ledger = await readJson(join(f.root, 'runs/generation-failure-ledger.json'));
    if (mutation === 'human') await writeFile(join(f.root, f.input.authorizationPath), JSON.stringify({ ...f.human, quote: '继续' }));
    if (mutation === 'event') { ledger.events[0].observableProblem = 'changed'; await writeJsonAtomic(join(f.root, 'runs/generation-failure-ledger.json'), ledger); }
    if (mutation === 'new-fail') { ledger.events.push({ id: 'next', segmentId: 'segment-002' }); await writeJsonAtomic(join(f.root, 'runs/generation-failure-ledger.json'), ledger); }
    if (mutation === 'terminal') { ledger.events.push({}, {}); await writeJsonAtomic(join(f.root, 'runs/generation-failure-ledger.json'), ledger); }
    if (mutation === 'policy') await writeJsonAtomic(join(f.root, 'reviews/remake-v2-generation-policy.json'), { kind: 'project_generation_policy', decision: 'approved', qualityFailurePolicy: { maxFailedGeneratedOutputs: 99 } });
    if (mutation === 'evidence') await writeJsonAtomic(join(f.root, `evidence/generation-failure-continuation/${disposition.id}.json`), { ...disposition, priorFailureClosed: true });
    await assert.rejects(assertScopedFailureContinuationGate(f.root, ledger, f.targets[0].fingerprint));
  }
});
test('stale, consumed, non-exact or broader paid grants rejected; fresh exact once grant allowed', async () => {
  for (const mutation of ['stale', 'consumed', 'generic', 'broader', 'valid']) {
    const f = await fixture(), { disposition } = await recordScopedFailureContinuation(f.root, f.input), t = f.targets[0];
    const approval = { kind: 'paid_generation_approval', actor: 'human', decision: 'approved', maxPaidAttempts: 1,
      fingerprint: t.fingerprint, createdAt: new Date(Date.parse(disposition.recordedAt) + 1).toISOString(),
      note: `${quote} ${t.nodeKey} ${t.fingerprintSha256}` };
    if (mutation === 'stale') approval.createdAt = '2000-01-01T00:00:00.000Z';
    if (mutation === 'consumed') approval.consumedByRunId = 'old';
    if (mutation === 'generic') approval.note = '继续';
    if (mutation === 'broader') approval.maxPaidAttempts = 2;
    await writeJsonAtomic(join(f.root, 'reviews/test-approval.json'), approval);
    if (mutation === 'valid') assert.equal(await assertGenerationFailureGate(f.root, t.fingerprint), true);
    else await assert.rejects(assertGenerationFailureGate(f.root, t.fingerprint), /paid grant rejected/);
  }
});
test('record rejects wrong human quote, SHA, duplicated targets, changed node, 720p, busy preparation and prior attempts', async () => {
  for (const mutation of ['quote', 'sha', 'duplicate', 'node', 'resolution', 'busy', 'prior']) {
    const f = await fixture();
    if (mutation === 'quote') f.input.quote = '继续';
    if (mutation === 'sha') f.input.preservedEventsSha256 = 'f'.repeat(64);
    if (mutation === 'duplicate') f.input.targets[1] = f.input.targets[0];
    if (mutation === 'node') f.input.targets[0].nodeKey = 'other';
    if (mutation === 'resolution') f.input.targets[0].fingerprint.generationContract.request.resolution = '720p';
    if (mutation === 'busy') { const file = join(f.root, 'runs/canvas-prep-0.json'), ready = await readJson(file); ready.taskId = 'already'; await writeJsonAtomic(file, ready); }
    if (mutation === 'prior') await writeJsonAtomic(join(f.root, 'runs/prior.json'), { kind: 'libtv_video', status: 'FAILED', segmentId: 'segment-002' });
    await assert.rejects(recordScopedFailureContinuation(f.root, f.input));
    assert.deepEqual(await readJson(join(f.root, 'runs/generation-failure-ledger.json')), f.ledger);
  }
});
test('other project and default missing-policy/terminal rules do not gain continuation authority', async () => {
  const f = await fixture();
  await assert.rejects(assertGenerationFailureGate(f.root, f.targets[0].fingerprint), /missing or unapproved/);
  await writeJsonAtomic(join(f.root, 'runs/generation-failure-ledger.json'), { ...f.ledger, projectId: 'other' });
  await assert.rejects(recordScopedFailureContinuation(f.root, f.input), /only the unchanged/);
});
test('transaction recovery keeps exactly one historic failure and immutable continuation', async () => {
  const f = await fixture();
  await assert.rejects(recordScopedFailureContinuation(f.root, f.input, { transactionOptions: {
    afterWrite: index => { if (index === 1) throw new Error('isolated simulated interruption'); }
  } }), /simulated interruption/);
  await recoverJsonTransactions(f.root);
  const ledger = await readJson(join(f.root, 'runs/generation-failure-ledger.json'));
  assert.deepEqual(ledger.events, f.ledger.events);
  assert.equal(ledger.scopedContinuation.priorFailureClosed, false);
  assert.equal(await assertGenerationFailureGate(f.root, f.targets[0].fingerprint), true);
});
test('authorization cannot adopt/close prior failure or permit automatic retry', async () => {
  for (const field of ['priorOutputAdopted', 'priorFailureResolved', 'automaticPaidRetryAllowed']) {
    const f = await fixture(); f.human[field] = true;
    await writeJsonAtomic(join(f.root, f.input.authorizationPath), f.human);
    f.input.authorizationSha256 = await sha256File(join(f.root, f.input.authorizationPath));
    await assert.rejects(recordScopedFailureContinuation(f.root, f.input), /human statement/);
    assert.deepEqual(await readJson(join(f.root, 'runs/generation-failure-ledger.json')), f.ledger);
  }
});
test('complete preparation SHA rejects snapshot prompt and media drift despite unchanged fingerprint and empty diffs', async () => {
  for (const mutation of ['prompt', 'media']) {
    const f = await fixture(); await recordScopedFailureContinuation(f.root, f.input);
    const file = join(f.root, 'runs/canvas-prep-0.json'), ready = await readJson(file);
    if (mutation === 'prompt') ready.verification.snapshot.prompt = 'different prompt';
    else ready.verification.snapshot.mixedList = [{ nodeId: 'different-person', mediaType: 'image' }];
    await writeJsonAtomic(file, ready);
    await assert.rejects(assertGenerationFailureGate(f.root, f.targets[0].fingerprint), /complete preparation record changed/);
  }
});
