import { randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { readJson } from '../storage/json-store.js';
import { sha256File, sha256Text } from '../storage/checksum.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';

export const SCOPED_FAILURE_CONTINUATION_STATUS = 'HUMAN_SCOPED_CONTINUATION_AFTER_PRIOR_FAILURE';
export const SCOPED_FAILURE_CONTINUATION_QUOTE = '保留第1段失败记录，允许继续第2、3段；我已审阅画布中的两个促销语气节点，批准各提交一次，保持人物和480p不变。';
const PROJECT = 'caixi-underwear-first9-depth-20261009';
const TARGETS = [
  { segmentId: 'segment-002', nodeKey: 'aff12666-d938-477d-8516-2565f1657cd4', fingerprintSha256: '15717a1a0cca30644c0e4e3f621d7ac39395eddc537dec5662d634853662eb08' },
  { segmentId: 'segment-003', nodeKey: '5d42efde-ffd8-4580-a6a6-e1236b17c94a', fingerprintSha256: 'ba9cd4d164e7a5c26fab3f945cbef6fddc924c804cd1ddd76bfdfa1404c734b5' }
];
const ensure = (condition, message) => { if (!condition) throw new Error(`scoped failure continuation: ${message}`); };
export const scopedFailureEventsSha256 = events => sha256Text(JSON.stringify(events));
function evidencePath(root, path) {
  ensure(typeof path === 'string' && !isAbsolute(path), 'evidence path must be project relative');
  const value = resolve(root, path), rel = relative(resolve(root), value);
  ensure(rel && rel !== '..' && !rel.startsWith(`..${sep}`), 'evidence path escapes project');
  return value;
}
async function jsonRecords(root, area) {
  const entries = await readdir(join(root, area), { withFileTypes: true }).catch(error => error.code === 'ENOENT' ? [] : Promise.reject(error));
  return Promise.all(entries.filter(e => e.isFile() && e.name.endsWith('.json') && !e.name.startsWith('._'))
    .map(e => readJson(join(root, area, e.name))));
}
function validateTargets(targets) {
  ensure(Array.isArray(targets) && targets.length === 2, 'exactly two distinct targets required');
  ensure(new Set(targets.map(t => t.segmentId)).size === 2, 'duplicate target segment');
  for (const exact of TARGETS) {
    const target = targets.find(t => t.segmentId === exact.segmentId);
    ensure(target && Object.entries(exact).every(([k, v]) => target[k] === v) && target.maxPaidAttempts === 1, 'target node/fingerprint/once scope changed');
    ensure(/^[A-Za-z0-9._-]+$/.test(target.canvasPreparationRunId ?? ''), 'safe preparation run ID required');
    ensure(target.fingerprint?.segmentId === target.segmentId && target.fingerprint?.sha256 === target.fingerprintSha256, 'target complete fingerprint required');
    const contract = target.fingerprint.generationContract;
    ensure(contract?.provider === 'libtv' && contract.model === 'Seedance 2.0 Fast VIP'
      && contract.request?.resolution === '480p' && contract.request.count === 1
      && contract.request.duration === 4 && contract.request.ratio === '9:16' && contract.request.enableSound === true, 'current 480p single generation contract required');
  }
}
async function validateAuthorization(root, disposition) {
  ensure(await sha256File(evidencePath(root, disposition.authorizationPath)) === disposition.authorizationSha256, 'human authorization file SHA changed');
  const human = await readJson(evidencePath(root, disposition.authorizationPath));
  ensure(human.kind === 'human_scoped_failure_continuation_authorization' && human.actor === 'human'
    && human.decision === 'approved' && human.projectId === PROJECT && human.quote === SCOPED_FAILURE_CONTINUATION_QUOTE
    && human.preserveFailureRecords === true && human.failedSegmentId === 'segment-001'
    && human.maxNewPaidSubmissions === 2 && human.automaticPaidRetryAllowed === false
    && human.priorOutputAdopted === false && human.priorFailureResolved === false
    && isDeepStrictEqual(human.targets, disposition.targets.map(t => ({
      segmentId: t.segmentId, nodeKey: t.nodeKey, fingerprintSha256: t.fingerprintSha256,
      fingerprint: t.fingerprint, maxPaidSubmissions: 1, isFirstSubmission: true
    }))), 'exact current human statement and scope required');
}
async function validateTargetPreparation(root, target) {
  const ready = await readJson(join(root, 'runs', `${target.canvasPreparationRunId}.json`));
  if (target.preparationRecordSha256) ensure(sha256Text(JSON.stringify(ready)) === target.preparationRecordSha256,
    'complete preparation record changed');
  ensure(ready.id === target.canvasPreparationRunId && ready.kind === 'libtv_canvas_preparation'
    && ready.status === 'READY_FOR_USER_CANVAS_GENERATION' && ready.nodeKey === target.nodeKey
    && ready.segmentId === target.segmentId && ready.taskId === null && !ready.outputs?.length
    && ready.paidGenerationTriggered === false && ready.verification?.diffs?.length === 0
    && isDeepStrictEqual(ready.fingerprint, target.fingerprint), 'exact unsubmitted canvas preparation required');
  const snapshot = ready.verification?.snapshot;
  ensure(snapshot?.model === target.fingerprint.generationContract.model
    && snapshot.settings?.resolution === '480p' && snapshot.settings.duration === 4
    && snapshot.settings.ratio === '9:16' && snapshot.settings.enableSound === 'on', 'prepared settings changed');
  return sha256Text(JSON.stringify(ready));
}
async function assertFirstAttempt(root, target, recordedAt) {
  const runs = await jsonRecords(root, 'runs');
  ensure(!runs.some(r => r.kind === 'libtv_video' && (r.segmentId === target.segmentId
    || r.fingerprint?.sha256 === target.fingerprintSha256 || r.preparedNodeKey === target.nodeKey || r.nodeKey === target.nodeKey)), 'target already claimed; no retry or future grant permitted');
  const approvals = await jsonRecords(root, 'reviews');
  for (const approval of approvals.filter(a => a.kind === 'paid_generation_approval' && a.fingerprint?.sha256 === target.fingerprintSha256)) {
    ensure(approval.actor === 'human' && approval.decision === 'approved' && approval.maxPaidAttempts === 1
      && !approval.consumedByRunId && approval.createdAt >= recordedAt
      && approval.note?.includes(target.nodeKey) && approval.note.includes(target.fingerprintSha256)
      && approval.note.includes(SCOPED_FAILURE_CONTINUATION_QUOTE), 'old, consumed or non-exact paid grant rejected');
    if (approval.preparedNodeKey || approval.canvasPreparationRunId) ensure(approval.preparedNodeKey === target.nodeKey
      && approval.canvasPreparationRunId === target.canvasPreparationRunId, 'paid grant node binding changed');
  }
}
export async function recordScopedFailureContinuation(root, input, options = {}) {
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const ledgerPath = join(root, 'runs', 'generation-failure-ledger.json');
    const ledger = await readJson(ledgerPath);
    ensure(ledger.projectId === PROJECT && ledger.status === 'AWAITING_HUMAN_REVIEW_AFTER_REWORK'
      && ledger.events?.length === 1 && ledger.events[0].segmentId === 'segment-001', 'only the unchanged unresolved first-segment failure may be continued');
    ensure(input.actor === 'human' && input.quote === SCOPED_FAILURE_CONTINUATION_QUOTE
      && input.preservedEventsSha256 === scopedFailureEventsSha256(ledger.events), 'latest failure events SHA or current human statement changed');
    validateTargets(input.targets);
    const id = `scoped-failure-continuation-${randomUUID()}`;
    const disposition = { id, kind: 'human_scoped_failure_continuation', actor: 'human', decision: 'approved', projectId: PROJECT,
      quote: input.quote, authorizationPath: input.authorizationPath, authorizationSha256: input.authorizationSha256,
      preservedEventsSha256: input.preservedEventsSha256, latestFailureEventId: ledger.events.at(-1).id,
      historicalFailureCount: 1, authorizedRemainingFirstSubmissions: 2, failureCap: 3,
      targets: structuredClone(input.targets), recordedAt: new Date().toISOString(), priorFailureClosed: false };
    await validateAuthorization(root, disposition);
    for (const target of disposition.targets) {
      target.preparationRecordSha256 = await validateTargetPreparation(root, target);
      await assertFirstAttempt(root, target, disposition.recordedAt);
    }
    const policyPath = join(root, 'reviews', 'remake-v2-generation-policy.json');
    const priorPolicy = await readJson(policyPath).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
    const policy = { kind: 'project_generation_policy', projectId: PROJECT, actor: 'human', decision: 'approved',
      authorizationKind: 'exact_scoped_first_submission_continuation', continuationId: id,
      qualityFailurePolicy: { maxFailedGeneratedOutputs: 3, automaticPaidRetryAllowed: false },
      targets: TARGETS.map(t => ({ ...t, maxPaidAttempts: 1 })), historicalFailuresRetained: true,
      note: '1 historical failure + 2 authorized first submissions; no failure adoption, closure, Gate5 pass or arbitrary retry authority.' };
    disposition.policySha256 = sha256Text(JSON.stringify(policy));
    const next = { ...ledger, status: SCOPED_FAILURE_CONTINUATION_STATUS, maxFailedGeneratedOutputs: 3,
      policyStatus: 'APPROVED_EXACT_SCOPED_CONTINUATION', remainingFailureTolerance: 2,
      scopedContinuation: disposition, updatedAt: disposition.recordedAt };
    await commitJsonTransaction(root, id, [
      { path: join(root, 'versions', 'generation-failure-continuation', `${id}.before.json`), value: ledger },
      ...(priorPolicy ? [{ path: join(root, 'versions', 'generation-failure-continuation', `${id}.policy-before.json`), value: priorPolicy }] : []),
      { path: join(root, 'evidence', 'generation-failure-continuation', `${id}.json`), value: disposition },
      { path: policyPath, value: policy }, { path: ledgerPath, value: next }
    ], options.transactionOptions);
    return { status: SCOPED_FAILURE_CONTINUATION_STATUS, disposition };
  });
}
export async function assertScopedFailureContinuationGate(root, ledger, fingerprint) {
  const current = await readJson(join(root, 'runs', 'generation-failure-ledger.json'));
  ensure(isDeepStrictEqual(current, ledger) && ledger.status === SCOPED_FAILURE_CONTINUATION_STATUS, 'current ledger changed');
  const disposition = ledger.scopedContinuation;
  ensure(disposition?.kind === 'human_scoped_failure_continuation' && disposition.projectId === PROJECT
    && disposition.actor === 'human' && disposition.decision === 'approved' && disposition.priorFailureClosed === false
    && disposition.historicalFailureCount === 1 && disposition.authorizedRemainingFirstSubmissions === 2 && disposition.failureCap === 3
    && ledger.maxFailedGeneratedOutputs === 3 && ledger.events.length < 3
    && ledger.events.length === 1 && ledger.events[0].segmentId === 'segment-001'
    && ledger.events.at(-1).id === disposition.latestFailureEventId
    && scopedFailureEventsSha256(ledger.events) === disposition.preservedEventsSha256, 'latest failure changed or terminal limit reached');
  validateTargets(disposition.targets);
  await validateAuthorization(root, disposition);
  const stored = await readJson(join(root, 'evidence', 'generation-failure-continuation', `${disposition.id}.json`));
  ensure(isDeepStrictEqual(stored, disposition), 'immutable continuation evidence changed');
  const before = await readJson(join(root, 'versions', 'generation-failure-continuation', `${disposition.id}.before.json`));
  ensure(isDeepStrictEqual(before.events, ledger.events), 'archived historical events changed');
  const policy = await readJson(join(root, 'reviews', 'remake-v2-generation-policy.json'));
  ensure(sha256Text(JSON.stringify(policy)) === disposition.policySha256, 'narrow policy changed');
  const target = disposition.targets.find(t => t.segmentId === fingerprint?.segmentId && t.fingerprintSha256 === fingerprint?.sha256);
  ensure(target && isDeepStrictEqual(target.fingerprint, fingerprint), 'only exact authorized second/third first submissions allowed');
  ensure(/^[a-f0-9]{64}$/.test(target.preparationRecordSha256 ?? ''), 'complete preparation record SHA missing');
  await validateTargetPreparation(root, target);
  await assertFirstAttempt(root, target, disposition.recordedAt);
  return true;
}
