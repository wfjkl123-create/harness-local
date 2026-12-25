import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';
import { sha256File, sha256Text } from '../../src/storage/checksum.js';
import { withProjectLock } from '../../src/storage/project-lock.js';
import { commitJsonTransaction } from '../../src/storage/transaction-journal.js';
import { recordExactNodeContinuation, allowExactNodeContinuation } from '../../src/services/exact-node-continuation-service.js';
import { assertGenerationFailureGate } from '../../src/services/generation-failure-service.js';
import { runRecordExactNodeContinuation } from '../../src/commands/record-exact-node-continuation.js';
import { createPreSubmitValidationReconciler } from '../../src/services/libtv-pre-submit-validation-reconciliation-service.js';
import { annotateLibTvPaidApprovalFromExactReply } from '../../src/services/libtv-paid-approval-annotation-service.js';

const hash = v => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const authPath = 'evidence/human-scope.json', prepId = 'prep-new', nodeKey = '7933bd62-5070-46a9-a0d2-d3c43817d6ed';
const ledgerPath = 'runs/generation-failure-ledger.json';
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'exact-node-continuation-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'assets'), { recursive: true });
  await mkdir(join(root, 'prompts'), { recursive: true });
  const assets = [];
  for (let i = 1; i <= 6; i++) {
    const path = `assets/i${i}.png`, id = `image-${i}`;
    await writeFile(join(root, path), `isolated image ${i}`);
    const sha256 = await sha256File(join(root, path));
    assets.push({ id, type: 'project_asset', revision: 1, status: 'locked', path, sha256, lockedByReviewId: `r${i}` });
    await writeJsonAtomic(join(root, `reviews/r${i}.json`), { actor: 'human', decision: 'approved', artifactId: id, artifactSha256: sha256 });
  }
  await writeJsonAtomic(join(root, 'project-state.json'), { projectId: 'isolated-p', artifacts: assets });
  await writeFile(join(root, 'prompts/approved.txt'), 'Approved four shot source\n');
  await writeFile(join(root, 'prompts/canonical.txt'), 'Approved four shot source');
  await writeFile(join(root, 'prompts/execution.txt'), 'compiled prompt');
  await writeJsonAtomic(join(root, 'prompts/package.json'), { sourcePromptPath: 'prompts/canonical.txt',
    sourceBodySha256: sha256Text('Approved four shot source'), promptPath: 'prompts/execution.txt' });
  const ledger = { kind: 'generation_failure_ledger', projectId: 'isolated-p',
    status: 'TERMINATED_FAILURE_LIMIT_EXCEEDED', maxFailedGeneratedOutputs: 2,
    events: [1, 2].map(i => ({ id: `failure-${i}`, recordedAt: '2026-10-23T00:00:00.000Z', segmentId: 'S01' })) };
  await writeJsonAtomic(join(root, ledgerPath), ledger);
  await writeJsonAtomic(join(root, 'reviews/remake-v2-generation-policy.json'), { kind: 'project_generation_policy',
    projectId: 'isolated-p', actor: 'human', decision: 'approved', qualityFailurePolicy: { maxFailedGeneratedOutputs: 2, automaticPaidRetryAllowed: false } });
  const fingerprint = { segmentId: 'S01', generationContract: { provider: 'libtv', transport: 'official_cli', projectUuid: 'a'.repeat(32),
    nodeName: 'new-unit', model: 'Seedance 2.0 VIP', modeType: 'mixed2video',
    request: { duration: 15, ratio: '9:16', resolution: '480p', enableSound: true, count: 1 } },
  packagePath: 'prompts/package.json', packageSha256: await sha256File(join(root, 'prompts/package.json')),
  promptPath: 'prompts/execution.txt', promptSha256: await sha256File(join(root, 'prompts/execution.txt')),
  inputMedia: { images: assets.map(({ id, path, sha256 }) => ({ id, path, sha256 })), videos: [], audio: [] } };
  fingerprint.sha256 = hash(fingerprint);
  const preparation = { id: prepId, kind: 'libtv_canvas_preparation', segmentId: 'S01', model: 'Seedance 2.0 VIP',
    nodeKey, nodeName: 'new-unit', projectUuid: 'a'.repeat(32), status: 'READY_FOR_USER_CANVAS_GENERATION',
    paidGenerationTriggered: false, taskId: null, fingerprint, verification: { diffs: [], snapshot: { model: 'Seedance 2.0 VIP',
      modeType: 'mixed2video', settings: { duration: 15, ratio: '9:16', resolution: '480p', enableSound: 'on', count: 1, multi_shots: false } } } };
  await writeJsonAtomic(join(root, `runs/${prepId}.json`), preparation);
  const human = { kind: 'human_exact_node_continuation_authorization', actor: 'human', decision: 'approved', projectId: 'isolated-p',
    quote: '允许这版追加一次', approvedAt: '2026-10-24T00:00:00.000Z', preservePriorFailures: true,
    priorFailuresResolved: false, maxAdditionalPaidAttempts: 1, automaticPaidRetryAllowed: false,
    finalNodeSubmissionApproved: false, historicalFailureCount: 2, preservedEventsSha256: hash(ledger.events),
    source: { path: 'prompts/approved.txt', sha256: await sha256File(join(root, 'prompts/approved.txt')) },
    images: assets.map(({ id, path, sha256, revision }) => ({ id, path, sha256, revision })),
    target: { segmentId: 'S01', nodeKey, canvasPreparationRunId: prepId, fingerprintSha256: fingerprint.sha256, fingerprint } };
  async function input() { await writeJsonAtomic(join(root, authPath), human); return { authorization: { path: authPath, sha256: await sha256File(join(root, authPath)) } }; }
  async function grant() { const id = 'final-paid'; await writeJsonAtomic(join(root, `reviews/${id}.json`), { id,
    kind: 'paid_generation_approval', actor: 'human', decision: 'approved', maxPaidAttempts: 1, fingerprint,
    createdAt: new Date().toISOString(), preparedNodeKey: nodeKey, canvasPreparationRunId: prepId }); return id; }
  return { root, human, fingerprint, ledger, preparation, input, grant };
}

test('records narrow scope and archives terminal history without changing policy or state', async t => {
  const f = await fixture(t), before = await readFile(join(f.root, ledgerPath));
  const policyBefore = await readFile(join(f.root, 'reviews/remake-v2-generation-policy.json'));
  const record = await recordExactNodeContinuation(f.root, await f.input());
  assert.equal(record.finalNodeSubmissionApproved, false);
  assert.deepEqual(await readFile(join(f.root, ledgerPath)), before);
  assert.deepEqual(await readFile(join(f.root, 'reviews/remake-v2-generation-policy.json')), policyBefore);
  assert.equal(await assertGenerationFailureGate(f.root, f.fingerprint), true);
  await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint, { operation: 'claim' }), /scope is not final paid approval/);
  const id = await f.grant();
  assert.equal(await assertGenerationFailureGate(f.root, f.fingerprint, { operation: 'claim', paidApprovalId: id }), true);
  await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint, { operation: 'claim', paidApprovalId: 'other' }), /exact-node paid approval/);
});

test('terminal gate remains blocked without registered scope and rejects other fingerprint', async t => {
  const f = await fixture(t);
  await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint), /failure limit/);
  await recordExactNodeContinuation(f.root, await f.input());
  await assert.rejects(assertGenerationFailureGate(f.root, { ...f.fingerprint, sha256: 'b'.repeat(64) }), /exact target fingerprint/);
  await assert.rejects(recordExactNodeContinuation(f.root, await f.input()), /already exists/);
});

test('wrong project, altered fingerprint, old approval date and changed image/version fail closed', async t => {
  for (const change of [h => h.projectId = 'other', h => h.target.fingerprint.sha256 = 'a'.repeat(64),
    h => h.approvedAt = '2020-01-01', h => h.images[0].revision = 2, h => h.target.fingerprint.inputMedia.audio.push({ id: 'bad' })]) {
    const f = await fixture(t); change(f.human);
    await assert.rejects(recordExactNodeContinuation(f.root, await f.input()));
  }
});

test('no prepared node, submitted preparation or changed source cannot register', async t => {
  for (const mutation of ['missing', 'submitted', 'source']) {
    const f = await fixture(t);
    if (mutation === 'missing') await rm(join(f.root, `runs/${prepId}.json`));
    if (mutation === 'submitted') await writeJsonAtomic(join(f.root, `runs/${prepId}.json`), { ...f.preparation, taskId: 'a-task' });
    if (mutation === 'source') await writeFile(join(f.root, 'prompts/approved.txt'), 'changed');
    await assert.rejects(recordExactNodeContinuation(f.root, await f.input()));
  }
});

test('tampered archival history, policy, preparation and authorization are rejected after record', async t => {
  for (const mutation of ['archive', 'policy', 'prep', 'auth']) {
    const f = await fixture(t), record = await recordExactNodeContinuation(f.root, await f.input());
    if (mutation === 'archive') await writeJsonAtomic(join(f.root, `versions/exact-node-continuations/${record.id}.ledger.json`), {});
    if (mutation === 'policy') await writeJsonAtomic(join(f.root, 'reviews/remake-v2-generation-policy.json'), {});
    if (mutation === 'prep') await writeJsonAtomic(join(f.root, `runs/${prepId}.json`), { ...f.preparation, changed: true });
    if (mutation === 'auth') await writeJsonAtomic(join(f.root, authPath), { ...f.human, quote: 'changed quote' });
    await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint));
  }
});

test('existing claimed/uncertain/failed run consumes target regardless of new approval', async t => {
  for (const status of ['PREPARING', 'SUBMITTING', 'UNCERTAIN', 'FAILED', 'SUCCESS']) {
    const f = await fixture(t); await recordExactNodeContinuation(f.root, await f.input());
    await writeJsonAtomic(join(f.root, 'runs/existing.json'), { kind: 'libtv_video', status, fingerprint: f.fingerprint });
    await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint), /already claimed/);
  }
});

test('claim under existing project lock does not deadlock and concurrent claims allow only one', async t => {
  const f = await fixture(t); await recordExactNodeContinuation(f.root, await f.input()); const paidApprovalId = await f.grant();
  const claim = id => withProjectLock(f.root, async () => {
    await assertGenerationFailureGate(f.root, f.fingerprint, { operation: 'claim', paidApprovalId });
    await commitJsonTransaction(f.root, id, [{ path: join(f.root, `runs/${id}.json`), value: {
      id, kind: 'libtv_video', status: 'SUBMITTING', fingerprint: f.fingerprint, taskId: null } }]);
  });
  const results = await Promise.allSettled([claim('one'), claim('two')]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.match(results.find(r => r.status === 'rejected').reason.message, /already claimed/);
});

test('pending target claim transaction fails closed; two failures cannot be replaced or extended', async t => {
  const f = await fixture(t); await recordExactNodeContinuation(f.root, await f.input());
  await writeJsonAtomic(join(f.root, '.transactions/pending.json'), { status: 'PENDING', writes: [{ value: {
    kind: 'libtv_video', fingerprint: f.fingerprint, status: 'SUBMITTING' } }] });
  await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint), /transaction pending/);
  await rm(join(f.root, '.transactions/pending.json'));
  await writeJsonAtomic(join(f.root, ledgerPath), { ...f.ledger, events: [...f.ledger.events, { id: 'failure-3' }] });
  await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint), /ledger changed/);
});

test('CLI command records only isolated supplied scope evidence', async t => {
  const f = await fixture(t), input = await f.input();
  await writeJsonAtomic(join(f.root, 'scope-input.json'), input);
  const record = await runRecordExactNodeContinuation(['--project', f.root, '--input', join(f.root, 'scope-input.json')]);
  assert.equal(record.target.nodeKey, nodeKey);
  assert.equal(await allowExactNodeContinuation(f.root, f.ledger, f.fingerprint), true);
});

test('stale, consumed, delegated and non-node-bound final approvals never authorize claim', async t => {
  for (const change of [a => a.createdAt = '2020-01-01', a => a.consumedByRunId = 'old',
    a => a.actor = 'delegated_batch_policy', a => a.preparedNodeKey = 'other']) {
    const f = await fixture(t); await recordExactNodeContinuation(f.root, await f.input()); const paidApprovalId = await f.grant();
    const p = `reviews/${paidApprovalId}.json`, approval = await readJson(join(f.root, p));
    change(approval); await writeJsonAtomic(join(f.root, p), approval);
    await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint, { operation: 'claim', paidApprovalId }));
  }
});

async function exceptionFixture(t) {
  const f = await fixture(t);
  await rm(join(f.root, 'reviews/remake-v2-generation-policy.json'));
  Object.assign(f.ledger, { status: 'AWAITING_HUMAN_REVIEW_AFTER_REWORK', policyStatus: 'MISSING_UNAPPROVED_LIMIT',
    maxFailedGeneratedOutputs: null, events: f.ledger.events.slice(0, 1) });
  await writeJsonAtomic(join(f.root, ledgerPath), f.ledger);
  const g = f.fingerprint.generationContract;
  g.model = 'Seedance 2.5';
  g.request.duration = 20;
  f.fingerprint.inputMedia.images = f.fingerprint.inputMedia.images.slice(0, 2);
  f.fingerprint.sourcePromptPath = f.human.source.path;
  f.fingerprint.sourcePromptSha256 = f.human.source.sha256;
  await writeJsonAtomic(join(f.root, f.fingerprint.packagePath), { kind: 'seedance25_standard_execution_package',
    sourcePromptPath: f.human.source.path, compiledFrom: { prompt: f.human.source },
    executionPromptPath: f.fingerprint.promptPath, executionPromptSha256: f.fingerprint.promptSha256 });
  f.fingerprint.packageSha256 = await sha256File(join(f.root, f.fingerprint.packagePath));
  const { sha256: _oldHash, ...body } = f.fingerprint;
  f.fingerprint.sha256 = hash(body);
  Object.assign(f.preparation, { model: g.model, nodeKey: 'v-ExactNode123' });
  f.preparation.verification.snapshot.model = g.model;
  f.preparation.verification.snapshot.settings.duration = 20;
  await writeJsonAtomic(join(f.root, `runs/${prepId}.json`), f.preparation);
  Object.assign(f.human, { kind: 'human_single_node_failure_exception_authorization_v1', historicalFailureCount: 1,
    preservedEventsSha256: hash(f.ledger.events), images: f.human.images.slice(0, 2),
    overrideMissingFailurePolicy: true, overrideUnresolvedFailureGate: true, currentControlRoutePreserved: true,
    otherNodeAllowanceIncreased: false, unresolvedFailureEventId: f.ledger.events[0].id });
  f.human.target.nodeKey = f.preparation.nodeKey;
  f.human.target.fingerprintSha256 = f.fingerprint.sha256;
  const grant = f.grant;
  f.grant = async () => {
    const id = await grant(), path = join(f.root, `reviews/${id}.json`), value = await readJson(path);
    await writeJsonAtomic(path, { ...value, preparedNodeKey: f.preparation.nodeKey });
    return id;
  };
  return f;
}

async function annotationFixture(t) {
  const f = await exceptionFixture(t);
  Object.assign(f.human, { quote: '批准这个节点，仅生成一次', sourceQuestionItemId: 'actual-user-reply-1',
    scopeQuestion: `请确认节点 ${f.human.target.nodeKey} 指纹 ${f.fingerprint.sha256}，仅生成一次。` });
  const input = await f.input();
  await recordExactNodeContinuation(f.root, input);
  const id = await f.grant(), path = join(f.root, `reviews/${id}.json`);
  const original = { ...await readJson(path), segmentId: f.human.target.segmentId, executor: 'libtv',
    note: `User replied “${f.human.quote}”; evidence: ${input.authorization.path}` };
  await writeJsonAtomic(path, original);
  return { ...f, input: { paidApprovalId: id, ...input }, path, original };
}

test('exact reply annotation preserves the same unused grant, original version, ledger and state', async t => {
  const f = await annotationFixture(t);
  const before = await readFile(join(f.root, ledgerPath)), state = await readFile(join(f.root, 'project-state.json'));
  const results = await Promise.all([1, 2].map(() => annotateLibTvPaidApprovalFromExactReply(f.root, f.input)));
  assert.deepEqual(results[0], results[1]);
  const annotated = results[0];
  assert.match(annotated.note, new RegExp(f.human.target.nodeKey));
  assert.ok(annotated.note.includes(f.fingerprint.sha256));
  assert.deepEqual(await readJson(join(f.root, annotated.exactReplyAnnotation.previousApprovalPath)), f.original);
  const { note, exactReplyAnnotation, ...unchanged } = annotated;
  const { note: oldNote, ...original } = f.original;
  assert.deepEqual(unchanged, original);
  assert.deepEqual(await readFile(join(f.root, ledgerPath)), before);
  assert.deepEqual(await readFile(join(f.root, 'project-state.json')), state);
});

for (const mutation of ['consumed', 'consumed-date', 'different-node', 'different-fingerprint', 'bad-sha', 'tampered-auth',
  'duplicate-grant', 'already-claimed', 'unregistered-scope', 'missing-original-evidence', 'delegated']) {
  test(`exact reply annotation rejects ${mutation} without changing the existing grant`, async t => {
    const f = await annotationFixture(t);
    if (mutation === 'consumed') f.original.consumedByRunId = 'old-run';
    if (mutation === 'consumed-date') f.original.consumedAt = new Date().toISOString();
    if (mutation === 'different-node') f.original.preparedNodeKey = 'v-OtherNode12';
    if (mutation === 'different-fingerprint') f.original.fingerprint = { ...f.fingerprint, sha256: 'b'.repeat(64) };
    if (mutation === 'bad-sha') f.input.authorization.sha256 = 'c'.repeat(64);
    if (mutation === 'tampered-auth') await writeJsonAtomic(join(f.root, authPath), { ...f.human, quote: 'continue' });
    if (mutation === 'duplicate-grant') await writeJsonAtomic(join(f.root, 'reviews/another-grant.json'), { ...f.original, id: 'another-grant' });
    if (mutation === 'already-claimed') await writeJsonAtomic(join(f.root, 'runs/claimed.json'), { kind: 'libtv_video', fingerprint: f.fingerprint });
    if (mutation === 'unregistered-scope') await rm(join(f.root, 'reviews/exact-node-continuations'), { recursive: true });
    if (mutation === 'missing-original-evidence') f.original.note = f.human.quote;
    if (mutation === 'delegated') f.original.actor = 'delegated';
    await writeJsonAtomic(f.path, f.original);
    const before = await readFile(f.path);
    await assert.rejects(annotateLibTvPaidApprovalFromExactReply(f.root, f.input));
    assert.deepEqual(await readFile(f.path), before);
  });
}

for (const mutation of ['prefix-path-other-node', 'copied-evidence', 'different-project', 'registered-project']) {
  test(`exact reply annotation rejects alternate registered binding: ${mutation}`, async t => {
    const f = await annotationFixture(t);
    const human = structuredClone(f.human);
    const path = mutation === 'prefix-path-other-node' ? f.input.authorization.path.slice(0, -5) : 'evidence/alternate-reply.json';
    if (mutation === 'prefix-path-other-node') {
      delete f.original.preparedNodeKey;
      human.target.nodeKey = 'v-UnapprovedNode123';
      human.scopeQuestion = `请确认节点 ${human.target.nodeKey} 指纹 ${f.fingerprint.sha256}，仅生成一次。`;
    }
    if (mutation === 'different-project') human.projectId = 'different-project';
    if (mutation === 'registered-project') {
      const area = join(f.root, 'reviews/exact-node-continuations');
      const name = (await readdir(area)).find(name => name.endsWith('.json') && !name.startsWith('._'));
      const recordPath = join(area, name), record = await readJson(recordPath);
      await writeJsonAtomic(recordPath, { ...record, projectId: 'different-project' });
    }
    if (mutation !== 'registered-project') {
      await writeJsonAtomic(join(f.root, path), human);
      if (mutation !== 'prefix-path-other-node') f.original.note += `; alternate file: ${path}`;
      f.input.authorization = { path, sha256: await sha256File(join(f.root, path)) };
    }
    await writeJsonAtomic(f.path, f.original);
    const before = await readFile(f.path);
    await assert.rejects(annotateLibTvPaidApprovalFromExactReply(f.root, f.input), /registered authorization, target and project/);
    assert.deepEqual(await readFile(f.path), before);
  });
}

test('explicit missing-policy exception preserves one unresolved failure and authorizes only the exact node once', async t => {
  const f = await exceptionFixture(t), before = await readFile(join(f.root, ledgerPath));
  const stateBefore = await readFile(join(f.root, 'project-state.json'));
  await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint), /failure policy is missing/);
  const record = await recordExactNodeContinuation(f.root, await f.input());
  assert.equal(record.version, 2);
  assert.equal(record.priorPolicy, null);
  assert.equal(record.priorFailuresResolved, false);
  for (const operation of ['preflight', 'approval']) await assertGenerationFailureGate(f.root, f.fingerprint, { operation });
  await assert.rejects(assertGenerationFailureGate(f.root, { ...f.fingerprint, sha256: 'b'.repeat(64) }), /exact target fingerprint/);
  await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint, { operation: 'claim' }), /scope is not final paid approval/);
  const paidApprovalId = await f.grant();
  await assertGenerationFailureGate(f.root, f.fingerprint, { operation: 'claim', paidApprovalId });
  await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint, { operation: 'approval' }), /existing paid approval/);
  await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint, { operation: 'claim', paidApprovalId: 'wrong' }), /exact-node paid approval/);
  const claim = id => withProjectLock(f.root, async () => {
    await assertGenerationFailureGate(f.root, f.fingerprint, { operation: 'claim', paidApprovalId });
    await commitJsonTransaction(f.root, id, [{ path: join(f.root, `runs/${id}.json`), value: {
      id, kind: 'libtv_video', status: 'SUBMITTING', fingerprint: f.fingerprint, taskId: null } }]);
  });
  const claims = await Promise.allSettled([claim('exception-one'), claim('exception-two')]);
  assert.equal(claims.filter(r => r.status === 'fulfilled').length, 1);
  assert.match(claims.find(r => r.status === 'rejected').reason.message, /already claimed/);
  for (const operation of ['preflight', 'approval', 'claim']) {
    await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint, { operation, paidApprovalId }), /already claimed/);
  }
  assert.deepEqual(await readFile(join(f.root, ledgerPath)), before);
  assert.deepEqual(await readFile(join(f.root, 'project-state.json')), stateBefore);
  await assert.rejects(readFile(join(f.root, 'reviews/remake-v2-generation-policy.json')), { code: 'ENOENT' });
});

test('missing-policy exception cannot infer overrides, rewrite history or widen paid scope', async t => {
  for (const edit of [h => delete h.overrideMissingFailurePolicy, h => delete h.overrideUnresolvedFailureGate,
    h => h.unresolvedFailureEventId = 'wrong', h => h.historicalFailureCount = 2,
    h => h.maxAdditionalPaidAttempts = 2, h => h.automaticPaidRetryAllowed = true,
    h => h.priorFailuresResolved = true, h => h.currentControlRoutePreserved = false,
    h => h.otherNodeAllowanceIncreased = true, h => h.target.nodeKey = 'v-OtherNode']) {
    const f = await exceptionFixture(t);
    edit(f.human);
    await assert.rejects(recordExactNodeContinuation(f.root, await f.input()));
  }
});

test('exception rejects changed authorization, archival evidence, policy, preparation and pending claim', async t => {
  for (const mutation of ['auth', 'archive', 'policy', 'prep', 'pending', 'ledger']) {
    const f = await exceptionFixture(t), record = await recordExactNodeContinuation(f.root, await f.input());
    if (mutation === 'auth') await writeJsonAtomic(join(f.root, authPath), { ...f.human, quote: 'changed' });
    if (mutation === 'archive') await writeJsonAtomic(join(f.root, `versions/exact-node-continuations/${record.id}.ledger.json`), {});
    if (mutation === 'policy') await writeJsonAtomic(join(f.root, 'reviews/remake-v2-generation-policy.json'), {});
    if (mutation === 'prep') await writeJsonAtomic(join(f.root, `runs/${prepId}.json`), { ...f.preparation, taskId: 'submitted' });
    if (mutation === 'pending') await writeJsonAtomic(join(f.root, '.transactions/pending.json'), { status: 'PENDING',
      writes: [{ value: { kind: 'libtv_video', fingerprint: f.fingerprint } }] });
    if (mutation === 'ledger') await writeJsonAtomic(join(f.root, ledgerPath), { ...f.ledger, events: [] });
    await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint));
  }
});

test('sound, duration and video input drift reject even rehashed fingerprints', async t => {
  for (const change of [f => f.generationContract.request.enableSound = false,
    f => f.generationContract.request.duration = 4, f => f.inputMedia.videos.push({ id: 'old-rgb' })]) {
    const f = await fixture(t); change(f.fingerprint);
    delete f.fingerprint.sha256; f.fingerprint.sha256 = hash(f.fingerprint);
    f.human.target.fingerprintSha256 = f.fingerprint.sha256;
    await assert.rejects(recordExactNodeContinuation(f.root, await f.input()));
  }
});

test('interrupted scope transaction is recovered without resetting terminal ledger or duplicating record', async t => {
  const f = await fixture(t), input = await f.input();
  await assert.rejects(recordExactNodeContinuation(f.root, input, { id: 'recovery-case', transactionOptions: {
    afterWrite(index) { if (index === 0) throw new Error('isolated interruption'); }
  } }), /isolated interruption/);
  await assert.rejects(recordExactNodeContinuation(f.root, input), /already exists/);
  assert.equal(await assertGenerationFailureGate(f.root, f.fingerprint), true);
  assert.deepEqual(await readJson(join(f.root, ledgerPath)), f.ledger);
});

async function nextExceptionScope(t) {
  const f = await exceptionFixture(t);
  const first = await recordExactNodeContinuation(f.root, await f.input());
  const firstApprovalId = await f.grant();
  const approvalPath = `reviews/${firstApprovalId}.json`;
  const approval = await readJson(join(f.root, approvalPath));
  const consumedAt = new Date().toISOString();
  await writeJsonAtomic(join(f.root, approvalPath), { ...approval, consumedByRunId: 'prior-run', consumedAt });
  const priorRun = { id: 'prior-run', kind: 'libtv_video', status: 'SUCCESS', taskId: 'prior-task',
    segmentId: f.human.target.segmentId, preparedNodeKey: f.human.target.nodeKey,
    canvasPreparationRunId: prepId, fingerprint: structuredClone(f.fingerprint), paidApprovalId: firstApprovalId };
  await writeJsonAtomic(join(f.root, 'runs/prior-run.json'), priorRun);
  f.ledger.events.push({ id: 'generation-failure-prior-run', segmentId: priorRun.segmentId, recordedAt: consumedAt });
  await writeJsonAtomic(join(f.root, ledgerPath), f.ledger);
  const fingerprint = structuredClone(f.fingerprint);
  fingerprint.segmentId = 'S02';
  fingerprint.generationContract.nodeName = 'new-independent-target';
  delete fingerprint.sha256;
  fingerprint.sha256 = hash(fingerprint);
  const nextPrep = structuredClone(f.preparation);
  Object.assign(nextPrep, { id: 'prep-next', segmentId: 'S02', nodeKey: 'v-NewExactNode',
    nodeName: fingerprint.generationContract.nodeName, fingerprint });
  await writeJsonAtomic(join(f.root, 'runs/prep-next.json'), nextPrep);
  const human = structuredClone(f.human);
  Object.assign(human, { quote: '独立批准新的准确节点追加一次；先审查，失败即停。',
    approvedAt: new Date(Date.parse(consumedAt) + 1000).toISOString(), historicalFailureCount: 2,
    preservedEventsSha256: hash(f.ledger.events), unresolvedFailureEventId: 'generation-failure-prior-run',
    target: { segmentId: 'S02', nodeKey: nextPrep.nodeKey, canvasPreparationRunId: nextPrep.id,
      fingerprintSha256: fingerprint.sha256, fingerprint } });
  const input = async () => {
    const path = 'evidence/independent-next-scope.json';
    await writeJsonAtomic(join(f.root, path), human);
    return { authorization: { path, sha256: await sha256File(join(f.root, path)) } };
  };
  return { ...f, first, firstApprovalId, priorRun, fingerprint, nextPrep, human, input };
}

test('a distinct human scope follows a consumed terminal failure without renewing old permission', async t => {
  const f = await nextExceptionScope(t);
  const before = await readFile(join(f.root, ledgerPath));
  const firstBytes = await readFile(join(f.root, `reviews/exact-node-continuations/${f.first.id}.json`));
  const record = await recordExactNodeContinuation(f.root, await f.input());
  assert.notEqual(record.id, f.first.id);
  assert.equal(await assertGenerationFailureGate(f.root, f.fingerprint), true);
  await assert.rejects(assertGenerationFailureGate(f.root, f.first.target.fingerprint), /ledger changed/);
  await assert.rejects(assertGenerationFailureGate(f.root, { ...f.fingerprint, sha256: 'b'.repeat(64) }), /exact target/);
  await assert.rejects(recordExactNodeContinuation(f.root, await f.input()), /already exists/);
  assert.deepEqual(await readFile(join(f.root, ledgerPath)), before);
  assert.deepEqual(await readFile(join(f.root, `reviews/exact-node-continuations/${f.first.id}.json`)), firstBytes);
  await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint, { operation: 'claim' }), /not final paid approval/);
  const approvalId = 'next-final-paid';
  await writeJsonAtomic(join(f.root, `reviews/${approvalId}.json`), { id: approvalId, kind: 'paid_generation_approval',
    actor: 'human', decision: 'approved', maxPaidAttempts: 1, fingerprint: f.fingerprint,
    createdAt: new Date().toISOString(), preparedNodeKey: f.nextPrep.nodeKey, canvasPreparationRunId: f.nextPrep.id });
  const claim = id => withProjectLock(f.root, async () => {
    await assertGenerationFailureGate(f.root, f.fingerprint, { operation: 'claim', paidApprovalId: approvalId });
    await commitJsonTransaction(f.root, id, [{ path: join(f.root, `runs/${id}.json`), value: {
      id, kind: 'libtv_video', status: 'SUBMITTING', fingerprint: f.fingerprint, taskId: null } }]);
  });
  const results = await Promise.allSettled([claim('next-one'), claim('next-two')]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.match(results.find(r => r.status === 'rejected').reason.message, /already claimed/);
});

test('new independent scope rejects unclaimed, pending, uncertain or mismatched old attempts', async t => {
  for (const mutation of ['unclaimed', 'submitting', 'uncertain', 'no-task', 'wrong-node', 'wrong-prep', 'wrong-approval', 'unconsumed']) {
    const f = await nextExceptionScope(t);
    const runPath = join(f.root, 'runs/prior-run.json');
    if (mutation === 'unclaimed') await rm(runPath);
    else if (mutation === 'unconsumed') {
      const p = join(f.root, `reviews/${f.firstApprovalId}.json`), a = await readJson(p);
      delete a.consumedAt; delete a.consumedByRunId; await writeJsonAtomic(p, a);
    } else {
      if (mutation === 'submitting') f.priorRun.status = 'SUBMITTING';
      if (mutation === 'uncertain') f.priorRun.status = 'UNCERTAIN';
      if (mutation === 'no-task') f.priorRun.taskId = null;
      if (mutation === 'wrong-node') f.priorRun.preparedNodeKey = 'other';
      if (mutation === 'wrong-prep') f.priorRun.canvasPreparationRunId = 'other';
      if (mutation === 'wrong-approval') f.priorRun.paidApprovalId = 'missing';
      await writeJsonAtomic(runPath, f.priorRun);
    }
    await assert.rejects(recordExactNodeContinuation(f.root, await f.input()));
  }
});

test('new scope cannot reuse node or preparation, rewrite past events or predate consumption', async t => {
  for (const mutation of ['same-node', 'same-prep', 'history', 'no-failure-event', 'old-date']) {
    const f = await nextExceptionScope(t);
    if (mutation === 'same-node') {
      f.human.target.nodeKey = f.first.target.nodeKey; f.nextPrep.nodeKey = f.first.target.nodeKey;
      await writeJsonAtomic(join(f.root, 'runs/prep-next.json'), f.nextPrep);
    }
    if (mutation === 'same-prep') {
      f.human.target.canvasPreparationRunId = prepId; f.nextPrep.id = prepId;
      await writeJsonAtomic(join(f.root, `runs/${prepId}.json`), f.nextPrep);
    }
    if (mutation === 'history' || mutation === 'no-failure-event') {
      if (mutation === 'history') f.ledger.events[0].id = 'rewritten';
      else f.ledger.events[1].id = 'other-unrelated-failure';
      f.human.unresolvedFailureEventId = f.ledger.events.at(-1).id;
      f.human.preservedEventsSha256 = hash(f.ledger.events);
      await writeJsonAtomic(join(f.root, ledgerPath), f.ledger);
    }
    if (mutation === 'old-date') f.human.approvedAt = f.ledger.events.at(-1).recordedAt;
    await assert.rejects(recordExactNodeContinuation(f.root, await f.input()));
  }
});

// Produce the old terminal state through the real reconciler in an isolated
// project. Only executable inspection is stubbed; no CLI/network call is made.
async function reconciledNextScope(t) {
  const f = await exceptionFixture(t);
  const fixtures = new URL('../fixtures/libtv-pre-submit-validation/current/', import.meta.url);
  const audit = JSON.parse(await readFile(new URL('fixture.json', fixtures)));
  f.preparation.nodeKey = audit.run.nodeKey;
  f.human.target.nodeKey = audit.run.nodeKey;
  await writeJsonAtomic(join(f.root, `runs/${prepId}.json`), f.preparation);
  const first = await recordExactNodeContinuation(f.root, await f.input());
  const firstApprovalId = await f.grant();
  const approvalPath = `reviews/${firstApprovalId}.json`;
  const consumedAt = new Date().toISOString();
  const approval = { ...await readJson(join(f.root, approvalPath)), executor: 'libtv',
    segmentId: f.fingerprint.segmentId, consumedByRunId: audit.run.id, consumedAt };
  await writeJsonAtomic(join(f.root, approvalPath), approval);
  const priorRun = { ...audit.run, segmentId: f.fingerprint.segmentId, paidApprovalId: firstApprovalId,
    fingerprint: structuredClone(f.fingerprint), projectUuid: f.preparation.projectUuid,
    nodeName: f.preparation.nodeName, canvasPreparationRunId: prepId, createdAt: consumedAt,
    commands: [{ executable: 'libtv', args: ['node', audit.run.nodeKey, '-p', f.preparation.projectUuid, '--run'], exitCode: 1 }] };
  const runPath = `runs/${priorRun.id}.json`;
  const evidence = {}, sourceBytes = [];
  const add = async (key, path, value) => {
    await writeJsonAtomic(join(f.root, path), value);
    evidence[key] = { path, sha256: await sha256File(join(f.root, path)) };
  };
  audit.diagnostic.fingerprintSha256 = priorRun.fingerprint.sha256;
  await add('diagnostic', `runs/.libtv-diagnostics/${priorRun.id}/cli-failure-1.json`, audit.diagnostic);
  priorRun.cliFailureDiagnostic = { ...evidence.diagnostic, commandIndex: 0 };
  await writeJsonAtomic(join(f.root, runPath), priorRun);
  await writeJsonAtomic(join(f.root, 'runs/libtv-video-owner.json'), { status: 'UNCERTAIN', runId: priorRun.id });
  audit.proof.originalDiagnosticSha256 = evidence.diagnostic.sha256;
  audit.independent.run = { ...audit.independent.run, path: runPath, nodeKey: priorRun.nodeKey,
    sha256: await sha256File(join(f.root, runPath)) };
  audit.independent.diagnostic.sha256 = evidence.diagnostic.sha256;
  await add('proof', 'evidence/reconciliation-proof.json', audit.proof);
  await add('independentReview', 'evidence/reconciliation-independent.json', audit.independent);
  for (const [key, name] of Object.entries({ source: 'runGenerationNode', complianceSource: 'runSeedanceComplianceCheckCli',
    thirdAssetSource: 'createThirdAssetCli', pollSource: 'pollComplianceUntilDoneCli', createSource: 'createGenerationTaskCli',
    checkSource: 'checkThirdAssetsCli', callerSource: 'executeCanvasNodeRunFromDetail', transportSource: 'requestJson' })) {
    const bytes = await readFile(new URL(`${name}.txt`, fixtures));
    const path = `evidence/${name}.txt`;
    await writeFile(join(f.root, path), bytes);
    evidence[key] = { path, sha256: await sha256File(join(f.root, path)) };
    sourceBytes.push(bytes);
  }
  const reconciliationInputPath = 'evidence/reconciliation-input.json';
  await writeJsonAtomic(join(f.root, reconciliationInputPath), { kind: 'libtv_verified_pre_submit_validation_failure_v1',
    runId: priorRun.id, nodeKey: priorRun.nodeKey, binaryPath: '/offline-test-lib', evidence });
  const reconcile = createPreSubmitValidationReconciler({ inspectBinary: async () => ({ bytes: Buffer.concat(sourceBytes),
    sha256: audit.proof.binarySha256, mtimeMs: 1, ctimeMs: 1 }) });
  const reconciled = await reconcile(f.root, { runId: priorRun.id, nodeKey: priorRun.nodeKey,
    note: 'isolated continuation regression; no paid task', inputPath: reconciliationInputPath });
  const fingerprint = structuredClone(f.fingerprint);
  fingerprint.segmentId = 'S02';
  fingerprint.generationContract.nodeName = 'new-target-after-unsubmitted';
  delete fingerprint.sha256;
  fingerprint.sha256 = hash(fingerprint);
  const nextPrep = { ...structuredClone(f.preparation), id: 'prep-reconciled-next',
    kind: 'libtv_canvas_readback_verification', segmentId: 'S02', nodeKey: 'v-NewExactNode',
    nodeName: fingerprint.generationContract.nodeName, fingerprint };
  delete nextPrep.taskId;
  delete nextPrep.outputs;
  await writeJsonAtomic(join(f.root, `runs/${nextPrep.id}.json`), nextPrep);
  const human = { ...structuredClone(f.human), approvedAt: new Date(Date.parse(reconciled.reconciliation.reconciledAt) + 1000).toISOString(),
    target: { segmentId: 'S02', nodeKey: nextPrep.nodeKey, canvasPreparationRunId: nextPrep.id,
      fingerprintSha256: fingerprint.sha256, fingerprint } };
  const input = async () => {
    const path = 'evidence/new-reconciled-scope.json';
    await writeJsonAtomic(join(f.root, path), human);
    return { authorization: { path, sha256: await sha256File(join(f.root, path)) } };
  };
  return { ...f, first, firstApprovalId, priorRun, reconciled, runPath, reconciliationInputPath,
    fingerprint, nextPrep, human, input };
}

test('formally reconciled unsubmitted scope permits a distinct readback node with unchanged failure ledger', async t => {
  const f = await reconciledNextScope(t);
  const unchangedPaths = [ledgerPath, `reviews/${f.firstApprovalId}.json`,
    `reviews/exact-node-continuations/${f.first.id}.json`, f.runPath,
    `runs/.reconciliation-history/${f.priorRun.id}-pre-submit-validation.json`, 'runs/libtv-video-owner.json'];
  const before = await Promise.all(unchangedPaths.map(path => readFile(join(f.root, path))));
  const renewalPath = 'evidence/old-node-renewal.json';
  await writeJsonAtomic(join(f.root, renewalPath), { ...f.human, target: f.first.target });
  await assert.rejects(recordExactNodeContinuation(f.root, { authorization: { path: renewalPath,
    sha256: await sha256File(join(f.root, renewalPath)) } }), /already exists/);
  const record = await recordExactNodeContinuation(f.root, await f.input());
  assert.equal(record.historicalFailureCount, f.first.historicalFailureCount);
  assert.equal(record.preservedLedgerSha256, f.first.preservedLedgerSha256);
  assert.equal(await assertGenerationFailureGate(f.root, f.fingerprint), true);
  await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint, { operation: 'claim' }), /not final paid approval/);
  await assert.rejects(assertGenerationFailureGate(f.root, f.first.target.fingerprint), /already claimed/);
  for (let i = 0; i < unchangedPaths.length; i++) {
    assert.deepEqual(await readFile(join(f.root, unchangedPaths[i])), before[i], unchangedPaths[i]);
  }
});

async function sameTargetRetryScope(t) {
  const f = await reconciledNextScope(t);
  f.fingerprint = structuredClone(f.first.target.fingerprint);
  Object.assign(f.human, { quote: '那就再去尝试，再去做一次啊！', target: structuredClone(f.first.target),
    explicitAdditionalAttempt: true,
    retryPredecessor: { continuationId: f.first.id, runId: f.priorRun.id } });
  delete f.human.sourceQuestionItemId;
  const receiptPath = 'evidence/received-retry-message.json';
  const receipt = { kind: 'received_user_message_evidence_v1', actor: 'human', quote: f.human.quote,
    receivedAt: f.human.approvedAt };
  await writeJsonAtomic(join(f.root, receiptPath), receipt);
  f.human.receivedMessageEvidence = { path: receiptPath, sha256: await sha256File(join(f.root, receiptPath)) };
  const grant = async (id = 'retry-paid') => {
    await writeJsonAtomic(join(f.root, `reviews/${id}.json`), { id, kind: 'paid_generation_approval',
      actor: 'human', decision: 'approved', executor: 'libtv', segmentId: f.human.target.segmentId,
      maxPaidAttempts: 1, fingerprint: f.fingerprint, createdAt: new Date().toISOString(),
      preparedNodeKey: f.human.target.nodeKey, canvasPreparationRunId: f.human.target.canvasPreparationRunId });
    return id;
  };
  return { ...f, receiptPath, receipt, grant };
}

// Reproduce the actual G02 release followed by the independently audited G03
// registration failure. Both releases are created by the real reconciler.
async function retryAfterTwoReconciledScopes(t) {
  const f = await reconciledNextScope(t);
  const audit = JSON.parse(await readFile(new URL('../fixtures/libtv-pre-submit-validation/g03/fixture.json', import.meta.url)));
  f.nextPrep.nodeKey = audit.run.nodeKey;
  f.human.target.nodeKey = audit.run.nodeKey;
  await writeJsonAtomic(join(f.root, `runs/${f.nextPrep.id}.json`), f.nextPrep);
  const second = await recordExactNodeContinuation(f.root, await f.input());
  const consumedAt = new Date().toISOString(), paidApprovalId = 'second-reconciled-paid';
  const ownerRun = { ...audit.run, segmentId: f.fingerprint.segmentId, paidApprovalId,
    fingerprint: structuredClone(f.fingerprint), projectUuid: f.nextPrep.projectUuid,
    nodeName: f.nextPrep.nodeName, canvasPreparationRunId: f.nextPrep.id, createdAt: consumedAt,
    commands: [{ executable: 'libtv', args: ['node', audit.run.nodeKey, '-p', f.nextPrep.projectUuid, '--run'], exitCode: 1 }] };
  const approval = { id: paidApprovalId, kind: 'paid_generation_approval', actor: 'human', decision: 'approved',
    executor: 'libtv', segmentId: ownerRun.segmentId, maxPaidAttempts: 1, createdAt: consumedAt,
    consumedByRunId: ownerRun.id, consumedAt, preparedNodeKey: ownerRun.nodeKey,
    canvasPreparationRunId: ownerRun.canvasPreparationRunId, fingerprint: ownerRun.fingerprint };
  await writeJsonAtomic(join(f.root, `reviews/${paidApprovalId}.json`), approval);
  const evidence = structuredClone(f.reconciled.reconciliation.evidence);
  const add = async (key, path, value) => {
    await writeJsonAtomic(join(f.root, path), value);
    evidence[key] = { path, sha256: await sha256File(join(f.root, path)) };
  };
  audit.diagnostic.fingerprintSha256 = ownerRun.fingerprint.sha256;
  await add('diagnostic', `runs/.libtv-diagnostics/${ownerRun.id}/cli-failure-1.json`, audit.diagnostic);
  ownerRun.cliFailureDiagnostic = { ...evidence.diagnostic, commandIndex: 0 };
  const ownerRunPath = `runs/${ownerRun.id}.json`;
  await writeJsonAtomic(join(f.root, ownerRunPath), ownerRun);
  await writeJsonAtomic(join(f.root, 'runs/libtv-video-owner.json'), { status: 'UNCERTAIN', runId: ownerRun.id });
  audit.proof.originalDiagnosticSha256 = evidence.diagnostic.sha256;
  audit.independent.run = { ...audit.independent.run, path: ownerRunPath, nodeKey: ownerRun.nodeKey,
    sha256: await sha256File(join(f.root, ownerRunPath)) };
  audit.independent.diagnostic.sha256 = evidence.diagnostic.sha256;
  await add('proof', 'evidence/second-reconciliation-proof.json', audit.proof);
  await add('independentReview', 'evidence/second-reconciliation-independent.json', audit.independent);
  const inputPath = 'evidence/second-reconciliation-input.json';
  await writeJsonAtomic(join(f.root, inputPath), { kind: 'libtv_verified_pre_submit_validation_failure_v1',
    runId: ownerRun.id, nodeKey: ownerRun.nodeKey, binaryPath: '/offline-test-lib', evidence });
  const sources = await Promise.all(['source', 'complianceSource', 'thirdAssetSource', 'pollSource',
    'createSource', 'checkSource', 'callerSource', 'transportSource'].map(key => readFile(join(f.root, evidence[key].path))));
  const reconcile = createPreSubmitValidationReconciler({ inspectBinary: async () => ({ bytes: Buffer.concat(sources),
    sha256: audit.proof.binarySha256, mtimeMs: 1, ctimeMs: 1 }) });
  const ownerReconciled = await reconcile(f.root, { runId: ownerRun.id, nodeKey: ownerRun.nodeKey,
    note: 'second real isolated reconciliation; no network or generation', inputPath });
  const human = { ...structuredClone(f.human), quote: '那就再去尝试，再去做一次啊！',
    approvedAt: new Date(Date.parse(ownerReconciled.reconciliation.reconciledAt) + 1000).toISOString(),
    explicitAdditionalAttempt: true, retryPredecessor: { continuationId: second.id, runId: ownerRun.id } };
  const receiptPath = 'evidence/second-reconciled-retry-receipt.json';
  await writeJsonAtomic(join(f.root, receiptPath), { kind: 'received_user_message_evidence_v1', actor: 'human',
    quote: human.quote, receivedAt: human.approvedAt });
  human.receivedMessageEvidence = { path: receiptPath, sha256: await sha256File(join(f.root, receiptPath)) };
  const input = async () => {
    const path = 'evidence/second-reconciled-retry.json';
    await writeJsonAtomic(join(f.root, path), human);
    return { authorization: { path, sha256: await sha256File(join(f.root, path)) } };
  };
  return { ...f, second, ownerRun, ownerReconciled, ownerRunPath, approval, human, input };
}

test('two real reconciled scopes preserve their releases and permit only the separately authorized current-node retry', async t => {
  const f = await retryAfterTwoReconciledScopes(t);
  const preserved = [ledgerPath, 'project-state.json', f.runPath, f.ownerRunPath,
    'runs/libtv-video-owner.json', `reviews/${f.firstApprovalId}.json`, `reviews/${f.approval.id}.json`,
    f.first.authorization.path, f.second.authorization.path,
    `reviews/exact-node-continuations/${f.first.id}.json`, `reviews/exact-node-continuations/${f.second.id}.json`];
  const before = await Promise.all(preserved.map(path => readFile(join(f.root, path))));
  const retry = await recordExactNodeContinuation(f.root, await f.input());
  assert.deepEqual(retry.retryPredecessor, { continuationId: f.second.id, runId: f.ownerRun.id });
  assert.equal(await assertGenerationFailureGate(f.root, f.fingerprint), true);
  await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint, { operation: 'claim' }), /not final paid approval/);
  await assert.rejects(recordExactNodeContinuation(f.root, await f.input()));
  for (let i = 0; i < preserved.length; i++) assert.deepEqual(await readFile(join(f.root, preserved[i])), before[i], preserved[i]);
});

for (const mutation of ['task', 'output', 'missing-reconciliation', 'changed-proof', 'missing-history',
  'early-owner', 'future-release', 'restored-grant', 'changed-consumption', 'missing-release', 'changed-release']) {
  test(`two reconciled scopes reject unsafe current owner: ${mutation}`, async t => {
    const f = await retryAfterTwoReconciledScopes(t);
    const run = structuredClone(f.ownerReconciled), r = run.reconciliation;
    if (mutation === 'task') run.taskId = 'unexpected-task';
    if (mutation === 'output') run.outputs = [{ path: 'unexpected-output' }];
    if (mutation === 'missing-reconciliation') delete run.reconciliation;
    if (mutation === 'early-owner') run.createdAt = new Date(Date.parse(f.reconciled.reconciliation.reconciledAt) - 1).toISOString();
    if (mutation === 'future-release') r.reconciledAt = new Date(Date.parse(f.human.approvedAt) + 1).toISOString();
    if (mutation === 'changed-proof') {
      const proof = await readJson(join(f.root, r.evidence.proof.path));
      proof.generationRunsDuringCheck = 1;
      await writeJsonAtomic(join(f.root, r.evidence.proof.path), proof);
    }
    if (mutation === 'missing-history') await rm(join(f.root, `runs/.reconciliation-history/${run.id}-pre-submit-validation.json`));
    if (mutation === 'restored-grant' || mutation === 'changed-consumption') {
      if (mutation === 'restored-grant') delete f.approval.consumedByRunId;
      else f.approval.consumedAt = new Date(Date.parse(run.createdAt) - 1).toISOString();
      await writeJsonAtomic(join(f.root, `reviews/${f.approval.id}.json`), f.approval);
    }
    const releasePath = join(f.root, '.transactions', `libtv-pre-submit-validation-reconcile-${run.id}.json`);
    if (mutation === 'missing-release') await rm(releasePath);
    if (mutation === 'changed-release') {
      const txn = await readJson(releasePath);
      txn.writes[2].value.releasedAt = '2020-01-01';
      await writeJsonAtomic(releasePath, txn);
    }
    await writeJsonAtomic(join(f.root, f.ownerRunPath), run);
    await assert.rejects(recordExactNodeContinuation(f.root, await f.input()));
  });
}

test('independent additional-attempt message permits the same proved unsubmitted node exactly once', async t => {
  const f = await sameTargetRetryScope(t);
  const preserved = [ledgerPath, 'project-state.json', f.runPath, f.first.authorization.path,
    `reviews/exact-node-continuations/${f.first.id}.json`, `reviews/${f.firstApprovalId}.json`,
    `runs/.reconciliation-history/${f.priorRun.id}-pre-submit-validation.json`];
  const before = await Promise.all(preserved.map(path => readFile(join(f.root, path))));
  const retry = await recordExactNodeContinuation(f.root, await f.input());
  assert.deepEqual(retry.retryPredecessor, f.human.retryPredecessor);
  assert.equal(retry.explicitAdditionalAttempt, true);
  assert.deepEqual(retry.receivedMessageEvidence, f.human.receivedMessageEvidence);
  assert.equal(await assertGenerationFailureGate(f.root, f.fingerprint), true);
  await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint,
    { operation: 'claim', paidApprovalId: f.firstApprovalId }), /not final paid approval/);
  const paidApprovalId = await f.grant();
  await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint,
    { operation: 'claim', paidApprovalId: f.firstApprovalId }), /exact-node paid approval/);
  const claim = id => withProjectLock(f.root, async () => {
    await assertGenerationFailureGate(f.root, f.fingerprint, { operation: 'claim', paidApprovalId });
    const paid = await readJson(join(f.root, `reviews/${paidApprovalId}.json`));
    const consumedAt = new Date().toISOString();
    await commitJsonTransaction(f.root, id, [
      { path: `runs/${id}.json`, value: { id, kind: 'libtv_video', status: 'SUBMITTING', taskId: null,
        fingerprint: f.fingerprint, nodeKey: f.human.target.nodeKey, preparedNodeKey: f.human.target.nodeKey,
        canvasPreparationRunId: prepId, paidApprovalId, createdAt: consumedAt } },
      { path: `reviews/${paidApprovalId}.json`, value: { ...paid, consumedByRunId: id, consumedAt } }
    ]);
  });
  const claims = await Promise.allSettled([claim('retry-one'), claim('retry-two')]);
  assert.equal(claims.filter(result => result.status === 'fulfilled').length, 1);
  for (const operation of ['check', 'approval', 'claim']) {
    await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint, { operation, paidApprovalId }));
  }
  for (let i = 0; i < preserved.length; i++) assert.deepEqual(await readFile(join(f.root, preserved[i])), before[i], preserved[i]);
});

for (const mutation of ['missing-explicit', 'missing-predecessor', 'wrong-scope', 'wrong-run', 'old-quote',
  'missing-receipt', 'changed-receipt', 'old-message', 'future-message', 'uncertain', 'existing-task', 'existing-output',
  'restored-approval', 'wrong-consumption-date', 'old-approved-at', 'additional-run', 'additional-grant']) {
  test(`same-target retry rejects ${mutation}`, async t => {
    const f = await sameTargetRetryScope(t);
    const run = await readJson(join(f.root, f.runPath));
    const paidPath = join(f.root, `reviews/${f.firstApprovalId}.json`);
    const paid = await readJson(paidPath);
    if (mutation === 'missing-explicit') delete f.human.explicitAdditionalAttempt;
    if (mutation === 'missing-predecessor') delete f.human.retryPredecessor;
    if (mutation === 'wrong-scope') f.human.retryPredecessor.continuationId = 'other';
    if (mutation === 'wrong-run') f.human.retryPredecessor.runId = 'other';
    if (mutation === 'old-quote') f.human.quote = (await readJson(join(f.root, f.first.authorization.path))).quote;
    if (mutation === 'missing-receipt') delete f.human.receivedMessageEvidence;
    if (mutation === 'changed-receipt') await writeJsonAtomic(join(f.root, f.receiptPath), { ...f.receipt, quote: 'unrelated' });
    if (mutation === 'old-message' || mutation === 'future-message') {
      f.receipt.receivedAt = mutation === 'old-message' ? paid.consumedAt
        : new Date(Date.parse(f.human.approvedAt) + 1000).toISOString();
      await writeJsonAtomic(join(f.root, f.receiptPath), f.receipt);
      f.human.receivedMessageEvidence.sha256 = await sha256File(join(f.root, f.receiptPath));
    }
    if (mutation === 'uncertain') run.status = 'UNCERTAIN';
    if (mutation === 'existing-task') run.taskId = 'already-created';
    if (mutation === 'existing-output') run.outputs = [{ url: 'output' }];
    if (mutation === 'restored-approval') { delete paid.consumedAt; delete paid.consumedByRunId; }
    if (mutation === 'wrong-consumption-date') paid.consumedAt = new Date(Date.parse(paid.consumedAt) - 1).toISOString();
    if (mutation === 'old-approved-at') f.human.approvedAt = new Date(Date.parse(run.reconciliation.reconciledAt) - 1).toISOString();
    if (mutation === 'additional-run') await writeJsonAtomic(join(f.root, 'runs/extra.json'), { ...run, id: 'extra' });
    if (mutation === 'additional-grant') await f.grant('extra-grant');
    await writeJsonAtomic(join(f.root, f.runPath), run);
    await writeJsonAtomic(paidPath, paid);
    await assert.rejects(recordExactNodeContinuation(f.root, await f.input()));
  });
}

test('same-target retry cannot fork, renew twice or select a second same-fingerprint leaf', async t => {
  const f = await sameTargetRetryScope(t);
  const retry = await recordExactNodeContinuation(f.root, await f.input());
  await assert.rejects(recordExactNodeContinuation(f.root, await f.input()), /already exists/);
  const duplicate = { ...structuredClone(retry), id: 'second-leaf' };
  await writeJsonAtomic(join(f.root, `reviews/exact-node-continuations/${duplicate.id}.json`), duplicate);
  await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint), /ambiguous/);
});

for (const mutation of ['old-grant-rebound', 'receipt-rebound', 'predecessor-rebound', 'missing-predecessor-record', 'duplicate-old-grant']) {
  test(`same-target retry revalidates archived evidence on claim: ${mutation}`, async t => {
    const f = await sameTargetRetryScope(t);
    const retry = await recordExactNodeContinuation(f.root, await f.input());
    const paidApprovalId = await f.grant();
    if (mutation === 'old-grant-rebound') {
      const path = join(f.root, `reviews/${f.firstApprovalId}.json`), paid = await readJson(path);
      await writeJsonAtomic(path, { ...paid, consumedByRunId: 'other' });
    }
    if (mutation === 'receipt-rebound') await writeJsonAtomic(join(f.root, f.receiptPath), { ...f.receipt, quote: 'changed' });
    if (mutation === 'predecessor-rebound') await writeJsonAtomic(join(f.root,
      `reviews/exact-node-continuations/${retry.id}.json`), { ...retry, retryPredecessor: { ...retry.retryPredecessor, runId: 'other' } });
    if (mutation === 'missing-predecessor-record') await rm(join(f.root, `reviews/exact-node-continuations/${f.first.id}.json`));
    if (mutation === 'duplicate-old-grant') await writeJsonAtomic(join(f.root, 'reviews/old-grant-copy.json'),
      await readJson(join(f.root, `reviews/${f.firstApprovalId}.json`)));
    await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint, { operation: 'claim', paidApprovalId }));
  });
}

async function nextScopeAfterCompletedRetry(t, status = 'SUCCESS') {
  const f = await sameTargetRetryScope(t);
  const retry = await recordExactNodeContinuation(f.root, await f.input());
  const paidApprovalId = await f.grant();
  const createdAt = new Date(Date.parse(f.human.approvedAt) + 1000).toISOString();
  const terminalAt = new Date(Date.parse(createdAt) + 1000).toISOString();
  const retryRun = { id: 'completed-retry', kind: 'libtv_video', status, taskId: 'retry-task',
    segmentId: f.human.target.segmentId, nodeKey: f.human.target.nodeKey, preparedNodeKey: f.human.target.nodeKey,
    canvasPreparationRunId: f.human.target.canvasPreparationRunId, fingerprint: f.fingerprint,
    paidApprovalId, createdAt, updatedAt: terminalAt,
    ...(status === 'SUCCESS' ? { completedAt: terminalAt, outputs: [{ path: 'outputs/retry.mp4', sha256: '8'.repeat(64) }] } : {}) };
  const paidPath = join(f.root, `reviews/${paidApprovalId}.json`), paid = await readJson(paidPath);
  await writeJsonAtomic(paidPath, { ...paid, consumedByRunId: retryRun.id, consumedAt: createdAt });
  const terminalId = `libtv-video-${status === 'SUCCESS' ? 'success' : 'failure'}-${retryRun.id}`;
  await commitJsonTransaction(f.root, terminalId, [
    { path: `runs/${retryRun.id}.json`, value: retryRun },
    { path: 'runs/libtv-video-owner.json', value: { status: 'RELEASED', runId: retryRun.id,
      ...(status === 'SUCCESS' ? { releasedAt: terminalAt } : { updatedAt: terminalAt }) } }
  ]);
  if (status === 'FAILED') {
    f.ledger.events.push({ id: `generation-failure-${retryRun.id}`, segmentId: retryRun.segmentId, recordedAt: terminalAt });
    await writeJsonAtomic(join(f.root, ledgerPath), f.ledger);
  }
  const human = { ...structuredClone(f.human), quote: '独立批准后续新节点；之前的批准不恢复。',
    approvedAt: new Date(Date.parse(terminalAt) + 1000).toISOString(),
    target: { segmentId: f.nextPrep.segmentId, nodeKey: f.nextPrep.nodeKey, canvasPreparationRunId: f.nextPrep.id,
      fingerprintSha256: f.nextPrep.fingerprint.sha256, fingerprint: f.nextPrep.fingerprint },
    historicalFailureCount: f.ledger.events.length, preservedEventsSha256: hash(f.ledger.events),
    unresolvedFailureEventId: f.ledger.events.at(-1).id };
  for (const key of ['retryPredecessor', 'explicitAdditionalAttempt', 'receivedMessageEvidence']) delete human[key];
  const input = async () => {
    const path = 'evidence/next-scope-after-retry.json';
    await writeJsonAtomic(join(f.root, path), human);
    return { authorization: { path, sha256: await sha256File(join(f.root, path)) } };
  };
  return { ...f, retry, retryRun, retryApprovalId: paidApprovalId, terminalId,
    human, input, fingerprint: f.nextPrep.fingerprint };
}

for (const status of ['SUCCESS', 'FAILED']) {
  test(`a later independent target distinguishes original and ${status} retry consumed runs`, async t => {
    const f = await nextScopeAfterCompletedRetry(t, status);
    const preserved = [ledgerPath, f.runPath, `runs/${f.retryRun.id}.json`,
      f.first.authorization.path, f.retry.authorization.path,
      `reviews/${f.firstApprovalId}.json`, `reviews/${f.retryApprovalId}.json`,
      `reviews/exact-node-continuations/${f.first.id}.json`, `reviews/exact-node-continuations/${f.retry.id}.json`];
    const before = await Promise.all(preserved.map(path => readFile(join(f.root, path))));
    const record = await recordExactNodeContinuation(f.root, await f.input());
    assert.equal(record.historicalFailureCount, status === 'SUCCESS' ? 1 : 2);
    assert.equal(await assertGenerationFailureGate(f.root, f.fingerprint), true);
    await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint, { operation: 'claim' }), /not final paid approval/);
    await assert.rejects(assertGenerationFailureGate(f.root, f.first.target.fingerprint));
    for (let i = 0; i < preserved.length; i++) assert.deepEqual(await readFile(join(f.root, preserved[i])), before[i], preserved[i]);
  });
}

for (const mutation of ['wrong-original-run', 'changed-receipt', 'forked-successor', 'retry-chain', 'extra-target-run',
  'unconsumed-retry', 'nonterminal-retry', 'missing-terminal', 'changed-terminal', 'missing-failure-event']) {
  test(`a later target fails closed on invalid historical retry pair: ${mutation}`, async t => {
    const f = await nextScopeAfterCompletedRetry(t, mutation === 'missing-failure-event' ? 'FAILED' : 'SUCCESS');
    const retryPath = join(f.root, `reviews/exact-node-continuations/${f.retry.id}.json`);
    if (mutation === 'wrong-original-run') {
      f.retry.retryPredecessor.runId = f.retryRun.id;
      const human = await readJson(join(f.root, f.retry.authorization.path));
      human.retryPredecessor = f.retry.retryPredecessor;
      await writeJsonAtomic(join(f.root, f.retry.authorization.path), human);
      f.retry.authorization.sha256 = await sha256File(join(f.root, f.retry.authorization.path));
      await writeJsonAtomic(retryPath, f.retry);
    }
    if (mutation === 'changed-receipt') await writeJsonAtomic(join(f.root, f.receiptPath), { ...f.receipt, quote: 'rebound' });
    if (mutation === 'forked-successor' || mutation === 'retry-chain') {
      const other = { ...structuredClone(f.retry), id: 'unexpected-retry-scope' };
      if (mutation === 'retry-chain') other.retryPredecessor = { continuationId: f.retry.id, runId: f.retryRun.id };
      await writeJsonAtomic(join(f.root, `reviews/exact-node-continuations/${other.id}.json`), other);
    }
    if (mutation === 'extra-target-run') await writeJsonAtomic(join(f.root, 'runs/unexpected.json'), { ...f.retryRun, id: 'unexpected' });
    if (mutation === 'unconsumed-retry') {
      const path = join(f.root, `reviews/${f.retryApprovalId}.json`), paid = await readJson(path);
      delete paid.consumedAt; delete paid.consumedByRunId;
      await writeJsonAtomic(path, paid);
    }
    if (mutation === 'nonterminal-retry') await writeJsonAtomic(join(f.root, `runs/${f.retryRun.id}.json`), { ...f.retryRun, status: 'UNCERTAIN' });
    if (mutation === 'missing-terminal') await rm(join(f.root, '.transactions', `${f.terminalId}.json`));
    if (mutation === 'changed-terminal') {
      const path = join(f.root, '.transactions', `${f.terminalId}.json`), txn = await readJson(path);
      txn.writes[0].value.taskId = 'rewritten';
      await writeJsonAtomic(path, txn);
    }
    if (mutation === 'missing-failure-event') {
      f.ledger.events.pop();
      f.human.historicalFailureCount = f.ledger.events.length;
      f.human.unresolvedFailureEventId = f.ledger.events.at(-1).id;
      f.human.preservedEventsSha256 = hash(f.ledger.events);
      await writeJsonAtomic(join(f.root, ledgerPath), f.ledger);
    }
    await assert.rejects(recordExactNodeContinuation(f.root, await f.input()));
  });
}

test('a later target rechecks the historical retry pair before claiming its own new grant', async t => {
  const f = await nextScopeAfterCompletedRetry(t);
  await recordExactNodeContinuation(f.root, await f.input());
  const paidApprovalId = 'later-target-paid';
  await writeJsonAtomic(join(f.root, `reviews/${paidApprovalId}.json`), { id: paidApprovalId,
    kind: 'paid_generation_approval', actor: 'human', decision: 'approved', maxPaidAttempts: 1,
    fingerprint: f.fingerprint, createdAt: new Date().toISOString(),
    preparedNodeKey: f.human.target.nodeKey, canvasPreparationRunId: f.human.target.canvasPreparationRunId });
  assert.equal(await assertGenerationFailureGate(f.root, f.fingerprint, { operation: 'claim', paidApprovalId }), true);
  await writeJsonAtomic(join(f.root, f.receiptPath), { ...f.receipt, quote: 'changed after next-scope registration' });
  await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint, { operation: 'claim', paidApprovalId }), /evidence changed/);
});

async function completedSuccessorScope(t, status = 'SUCCESS', resume = false) {
  const f = await reconciledNextScope(t);
  const createdAt = new Date(Date.parse(f.reconciled.reconciliation.reconciledAt) + 1000).toISOString();
  const terminalAt = new Date(Date.parse(createdAt) + 1000).toISOString();
  f.human.approvedAt = new Date(Date.parse(terminalAt) + 1000).toISOString();
  const next = { id: 'completed-successor', kind: 'libtv_video', status, taskId: 'submitted-task',
    segmentId: 'other-segment', createdAt, updatedAt: terminalAt,
    ...(status === 'SUCCESS' ? { completedAt: terminalAt } : {}),
    nodeKey: 'v-CompletedNode', preparedNodeKey: 'v-CompletedNode',
    canvasPreparationRunId: 'completed-prep', paidApprovalId: 'successor-approval',
    fingerprint: { sha256: '9'.repeat(64) } };
  const approval = { id: next.paidApprovalId, kind: 'paid_generation_approval', actor: 'human',
    decision: 'approved', executor: 'libtv', segmentId: next.segmentId, maxPaidAttempts: 1,
    consumedByRunId: next.id, consumedAt: createdAt, preparedNodeKey: next.nodeKey,
    canvasPreparationRunId: next.canvasPreparationRunId, fingerprint: next.fingerprint };
  const owner = { status: 'RELEASED', runId: next.id,
    ...(status === 'SUCCESS' ? { releasedAt: terminalAt } : { updatedAt: terminalAt }) };
  await writeJsonAtomic(join(f.root, `reviews/${approval.id}.json`), approval);
  const terminalId = `libtv-video-${status === 'SUCCESS' ? (resume ? 'download-resume' : 'success') : 'failure'}-${next.id}`;
  await commitJsonTransaction(f.root, terminalId, [
    { path: `runs/${next.id}.json`, value: next },
    { path: 'runs/libtv-video-owner.json', value: owner }
  ]);
  return { ...f, next, approval, owner, terminalId };
}

for (const status of ['SUCCESS', 'FAILED']) {
  test(`historical release remains valid after an authorized ${status} successor replaces owner`, async t => {
    const f = await completedSuccessorScope(t, status);
    const preserved = [ledgerPath, f.runPath, 'runs/libtv-video-owner.json', `reviews/${f.firstApprovalId}.json`];
    const before = await Promise.all(preserved.map(path => readFile(join(f.root, path))));
    await recordExactNodeContinuation(f.root, await f.input());
    assert.equal(await assertGenerationFailureGate(f.root, f.fingerprint), true);
    for (let i = 0; i < preserved.length; i++) assert.deepEqual(await readFile(join(f.root, preserved[i])), before[i]);
  });
}

test('historical release accepts successor completed by download resume', async t => {
  const f = await completedSuccessorScope(t, 'SUCCESS', true);
  await recordExactNodeContinuation(f.root, await f.input());
  assert.equal(await assertGenerationFailureGate(f.root, f.fingerprint), true);
});

async function auditSuccessor(f) {
  const auditAt = new Date(Date.parse(f.next.completedAt) + 500).toISOString();
  const report = { id: 'successor-audit', kind: 'video_audit_package', videoRunId: f.next.id,
    segmentId: f.next.segmentId, videoPath: 'outputs/successor.mp4', videoSha256: '8'.repeat(64),
    machineDecision: 'FAIL', triggeredVetoes: ['wrong_dimensions'], createdAt: auditAt };
  // Match the official terminal output before publishing the later audit.
  f.next.outputs = [{ path: report.videoPath, sha256: report.videoSha256 }];
  const txnPath = join(f.root, '.transactions', `${f.terminalId}.json`);
  const txn = await readJson(txnPath);
  txn.writes[0].value = structuredClone(f.next);
  await writeJsonAtomic(txnPath, txn);
  const reportPath = `reviews/video-audits/${report.id}/report.json`;
  await writeJsonAtomic(join(f.root, reportPath), report);
  f.next.auditPackage = { id: report.id, machineDecision: report.machineDecision,
    triggeredVetoes: report.triggeredVetoes, reportPath, reportSha256: await sha256File(join(f.root, reportPath)) };
  f.next.updatedAt = auditAt;
  await writeJsonAtomic(join(f.root, `runs/${f.next.id}.json`), f.next);
  return reportPath;
}

test('historical release accepts a checksum-bound later audit without changing terminal data', async t => {
  const f = await completedSuccessorScope(t, 'SUCCESS', true);
  await auditSuccessor(f);
  await recordExactNodeContinuation(f.root, await f.input());
});

for (const mutation of ['missing-report', 'rebound-other-run', 'changed-task', 'future-audit']) {
  test(`later successor audit cannot conceal ${mutation}`, async t => {
    const f = await completedSuccessorScope(t, 'SUCCESS', true);
    const reportPath = await auditSuccessor(f);
    if (mutation === 'missing-report') await rm(join(f.root, reportPath));
    if (mutation === 'rebound-other-run') {
      const report = await readJson(join(f.root, reportPath));
      report.videoRunId = 'other';
      await writeJsonAtomic(join(f.root, reportPath), report);
      f.next.auditPackage.reportSha256 = await sha256File(join(f.root, reportPath));
    }
    if (mutation === 'changed-task') f.next.taskId = 'different-task';
    if (mutation === 'future-audit') f.next.updatedAt = new Date(Date.parse(f.human.approvedAt) + 1).toISOString();
    await writeJsonAtomic(join(f.root, `runs/${f.next.id}.json`), f.next);
    await assert.rejects(recordExactNodeContinuation(f.root, await f.input()));
  });
}

for (const mutation of ['ACTIVE', 'UNCERTAIN', 'missing-run', 'no-task', 'early-run', 'late-run',
  'wrong-approval', 'restored-approval', 'wrong-fingerprint', 'missing-terminal', 'pending-terminal',
  'changed-terminal', 'missing-release', 'changed-release']) {
  test(`historical release rejects unsafe successor evidence: ${mutation}`, async t => {
    const f = await completedSuccessorScope(t);
    const runPath = join(f.root, `runs/${f.next.id}.json`);
    const terminalPath = join(f.root, '.transactions', `${f.terminalId}.json`);
    const releasePath = join(f.root, '.transactions', `libtv-pre-submit-validation-reconcile-${f.priorRun.id}.json`);
    if (['ACTIVE', 'UNCERTAIN'].includes(mutation)) await writeJsonAtomic(join(f.root, 'runs/libtv-video-owner.json'), { ...f.owner, status: mutation });
    if (mutation === 'missing-run') await rm(runPath);
    if (['no-task', 'early-run', 'late-run', 'wrong-approval'].includes(mutation)) {
      if (mutation === 'no-task') f.next.taskId = null;
      if (mutation === 'early-run') f.next.createdAt = new Date(Date.parse(f.reconciled.reconciliation.reconciledAt) - 1).toISOString();
      if (mutation === 'late-run') f.next.completedAt = new Date(Date.parse(f.human.approvedAt) + 1).toISOString();
      if (mutation === 'wrong-approval') f.next.paidApprovalId = 'missing';
      await writeJsonAtomic(runPath, f.next);
    }
    if (['restored-approval', 'wrong-fingerprint'].includes(mutation)) {
      if (mutation === 'restored-approval') delete f.approval.consumedByRunId;
      else f.approval.fingerprint = { sha256: '0'.repeat(64) };
      await writeJsonAtomic(join(f.root, `reviews/${f.approval.id}.json`), f.approval);
    }
    if (mutation === 'missing-terminal') await rm(terminalPath);
    if (mutation === 'pending-terminal' || mutation === 'changed-terminal') {
      const terminal = await readJson(terminalPath);
      if (mutation === 'pending-terminal') terminal.status = 'BROKEN';
      else terminal.writes[1].value.releasedAt = '2020-01-01';
      await writeJsonAtomic(terminalPath, terminal);
    }
    if (mutation === 'missing-release') await rm(releasePath);
    if (mutation === 'changed-release') {
      const release = await readJson(releasePath);
      release.writes[2].value.runId = 'different';
      await writeJsonAtomic(releasePath, release);
    }
    await assert.rejects(recordExactNodeContinuation(f.root, await f.input()));
  });
}

for (const mutation of ['uncertain', 'missing-reconciliation', 'bad-input-sha', 'missing-evidence', 'missing-history',
  'history-drift', 'run-drift', 'owner-unreleased', 'wrong-owner', 'restored-approval', 'existing-task', 'existing-output',
  'old-authorization', 'unknown-binary-profile', 'old-binary-profile']) {
  test(`reconciled continuation rejects ${mutation}`, async t => {
    const f = await reconciledNextScope(t);
    const run = await readJson(join(f.root, f.runPath));
    if (mutation === 'uncertain') run.status = 'UNCERTAIN';
    if (mutation === 'missing-reconciliation') delete run.reconciliation;
    if (mutation === 'bad-input-sha') run.reconciliation.inputSha256 = '0'.repeat(64);
    if (mutation === 'missing-evidence') await rm(join(f.root, run.reconciliation.evidence.source.path));
    if (mutation === 'missing-history') await rm(join(f.root, `runs/.reconciliation-history/${run.id}-pre-submit-validation.json`));
    if (mutation === 'history-drift') {
      const path = `runs/.reconciliation-history/${run.id}-pre-submit-validation.json`;
      const history = await readJson(join(f.root, path));
      history.run.errorMessage = 'rewritten original';
      await writeJsonAtomic(join(f.root, path), history);
    }
    if (mutation === 'run-drift') run.errorMessage = 'rewritten current';
    if (mutation === 'owner-unreleased' || mutation === 'wrong-owner') await writeJsonAtomic(join(f.root, 'runs/libtv-video-owner.json'), {
      status: mutation === 'owner-unreleased' ? 'UNCERTAIN' : 'RELEASED', runId: mutation === 'wrong-owner' ? 'other' : run.id,
      releasedAt: run.reconciliation.reconciledAt });
    if (mutation === 'restored-approval') {
      const path = join(f.root, `reviews/${f.firstApprovalId}.json`), approval = await readJson(path);
      delete approval.consumedByRunId;
      delete approval.consumedAt;
      await writeJsonAtomic(path, approval);
    }
    if (mutation === 'existing-task') run.taskId = 'paid-task';
    if (mutation === 'existing-output') run.outputs = [{ url: 'existing-output' }];
    if (mutation === 'old-authorization') f.human.approvedAt = new Date(Date.parse(run.reconciliation.reconciledAt) - 1).toISOString();
    if (mutation === 'unknown-binary-profile') run.reconciliation.binarySha256 = '0'.repeat(64);
    if (mutation === 'old-binary-profile') run.reconciliation.binarySha256 = '1abc924df7fb3d3428b890909c78241749136797d3c046c0b810653e9fbf6fdd';
    await writeJsonAtomic(join(f.root, f.runPath), run);
    await assert.rejects(recordExactNodeContinuation(f.root, await f.input()));
  });
}

// Synchronized SHA rebinding must not turn a contradictory proof or altered
// source into accepted evidence. The archived original run remains untouched.
async function rebindReconciliationEvidence(f, key, edit, { text = false, remove = false } = {}) {
  const run = await readJson(join(f.root, f.runPath));
  const input = await readJson(join(f.root, f.reconciliationInputPath));
  if (remove) delete input.evidence[key];
  else {
    const binding = input.evidence[key];
    if (text) await writeFile(join(f.root, binding.path), edit(await readFile(join(f.root, binding.path), 'utf8')));
    else {
      const value = await readJson(join(f.root, binding.path));
      edit(value);
      await writeJsonAtomic(join(f.root, binding.path), value);
    }
    binding.sha256 = await sha256File(join(f.root, binding.path));
  }
  await writeJsonAtomic(join(f.root, f.reconciliationInputPath), input);
  run.reconciliation.evidence = structuredClone(input.evidence);
  run.reconciliation.inputSha256 = await sha256File(join(f.root, f.reconciliationInputPath));
  await writeJsonAtomic(join(f.root, f.runPath), run);
}

for (const [name, key, edit, options] of [
  ['generation during offline check', 'proof', proof => { proof.generationRunsDuringCheck = 1; }],
  ['create on failed compliance branch', 'proof', proof => { proof.offlineChecks[0].createFunctionCalls = 1; }],
  ['missing positive control', 'proof', proof => { proof.offlineChecks.pop(); }],
  ['modified audited source', 'source', source => `${source}\n// changed source`, { text: true }],
  ['failed independent check', 'independentReview', review => { review.checks.find(check => check.name === 'strict_before_submit').pass = false; }],
  ...['checkSource', 'callerSource', 'transportSource'].map(key => [`missing ${key}`, key, null, { remove: true }])
]) {
  test(`reconciled continuation rejects rebound ${name}`, async t => {
    const f = await reconciledNextScope(t);
    await rebindReconciliationEvidence(f, key, edit, options);
    await assert.rejects(recordExactNodeContinuation(f.root, await f.input()));
  });
}
