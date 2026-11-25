import { randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { currentArtifactOf, currentArtifactsOf } from '../domain/current-artifact.js';
import { sha256Text } from '../storage/checksum.js';
import { readJson } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';
import { inspectArtifactFile, verifyLockedArtifact } from './artifact-file-service.js';
import { prepareExecutionLedgerAppend, readExecutionEvents } from './execution-ledger-service.js';

const AREA = 'reviews/first-submission-continuations';
const KIND = 'first_submission_continuation';
const SHA = /^[a-f0-9]{64}$/;
const SAFE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,191}$/;
const ensure = (condition, message) => { if (!condition) throw new Error(`first submission continuation: ${message}`); };
const hash = value => sha256Text(JSON.stringify(value));
const fileHash = value => sha256Text(`${JSON.stringify(value, null, 2)}\n`);

async function records(root, area) {
  const entries = await readdir(join(root, area), { withFileTypes: true })
    .catch(error => error.code === 'ENOENT' ? [] : Promise.reject(error));
  return Promise.all(entries.filter(e => e.isFile() && e.name.endsWith('.json') && !e.name.startsWith('._'))
    .map(async e => ({ path: `${area}/${e.name}`, value: await readJson(join(root, area, e.name)) })));
}

async function evidence(root, path, expectedSha256) {
  ensure(SHA.test(expectedSha256 ?? ''), 'evidence SHA-256 required');
  const inspected = await inspectArtifactFile(root, path);
  ensure(inspected.sha256 === expectedSha256, `evidence changed: ${path}`);
  return readJson(inspected.path);
}

function validateFingerprint(fingerprint) {
  ensure(fingerprint && SHA.test(fingerprint.sha256 ?? ''), 'complete fingerprint required');
  const { sha256, ...body } = fingerprint;
  ensure(hash(body) === sha256, 'complete fingerprint checksum changed');
  const contract = fingerprint.generationContract;
  ensure(contract?.provider === 'libtv' && contract.transport === 'official_cli'
    && contract.request?.count === 1, 'one official LibTV submission required');
}

function validateHuman(human, projectId) {
  ensure(human?.kind === 'human_first_submission_continuation_authorization'
    && human.actor === 'human' && human.decision === 'approved' && human.projectId === projectId,
  'current project human authorization required');
  ensure(typeof human.quote === 'string' && human.quote.trim() !== '', 'exact human quote required');
  ensure(human.preservePriorFailures === true && human.priorFailureResolved === false
    && human.automaticPaidRetryAllowed === false, 'prior failure preservation and no retry required');
  const target = human.target;
  ensure(target && SAFE.test(target.segmentId ?? '') && SAFE.test(target.previousSegmentId ?? '')
    && target.segmentId !== target.previousSegmentId && SAFE.test(target.canvasPreparationRunId ?? '')
    && /^[a-f0-9-]{36}$/i.test(target.nodeKey ?? ''), 'different subsequent segment and exact prepared node required');
  ensure(target.maxPaidAttempts === 1 && target.isFirstSubmission === true && target.stopOnFailure === true,
    'first submission once, stop on any failure required');
  validateFingerprint(target.fingerprint);
  ensure(target.fingerprintSha256 === target.fingerprint.sha256
    && target.segmentId === target.fingerprint.segmentId, 'target fingerprint mismatch');
}

async function failureContext(root, ledger, target) {
  const state = await readJson(join(root, 'project-state.json'));
  const latest = ledger?.events?.at(-1);
  ensure(ledger?.projectId === state.projectId && ledger.status === 'AWAITING_HUMAN_REVIEW_AFTER_REWORK'
    && latest && latest.segmentId === target.previousSegmentId && latest.segmentId !== target.segmentId,
  'only an unresolved previous-segment failure may continue');
  const policyPath = 'reviews/remake-v2-generation-policy.json';
  const policyFile = await inspectArtifactFile(root, policyPath);
  const policy = await readJson(policyFile.path);
  const cap = policy?.qualityFailurePolicy?.maxFailedGeneratedOutputs;
  ensure(policy.kind === 'project_generation_policy' && policy.projectId === state.projectId
    && policy.actor === 'human' && policy.decision === 'approved' && Number.isInteger(cap) && cap > ledger.events.length,
  'existing approved global failure cap missing or exhausted');
  ensure(ledger.maxFailedGeneratedOutputs == null || ledger.events.length < ledger.maxFailedGeneratedOutputs,
    'ledger failure cap exhausted');
  return { state, failure: { eventsSha256: hash(ledger.events), latestFailureEventId: latest.id,
    failedSegmentId: latest.segmentId, historicalFailureCount: ledger.events.length },
  failurePolicy: { path: policyPath, sha256: policyFile.sha256, maxFailedGeneratedOutputs: cap,
    use: 'existing_cap_only_not_submission_permission' } };
}

async function validatePreparation(root, human) {
  const target = human.target;
  const path = `runs/${target.canvasPreparationRunId}.json`;
  const inspected = await inspectArtifactFile(root, path);
  const ready = await readJson(inspected.path);
  ensure(ready.id === target.canvasPreparationRunId && ready.kind === 'libtv_canvas_preparation'
    && ready.status === 'READY_FOR_USER_CANVAS_GENERATION' && ready.segmentId === target.segmentId
    && ready.nodeKey === target.nodeKey && ready.paidGenerationTriggered === false
    && ready.taskId === null && !ready.outputs?.length && ready.verification?.diffs?.length === 0
    && isDeepStrictEqual(ready.fingerprint, target.fingerprint), 'prepared unsubmitted node or fingerprint changed');
  const contract = target.fingerprint.generationContract;
  const snapshot = ready.verification?.snapshot;
  ensure(ready.projectUuid === contract.projectUuid && ready.nodeName === contract.nodeName
    && snapshot?.model === contract.model && snapshot.modeType === contract.modeType
    && snapshot.settings?.duration === contract.request.duration && snapshot.settings.ratio === contract.request.ratio
    && snapshot.settings.resolution === contract.request.resolution && snapshot.settings.count === 1
    && snapshot.settings.enableSound === (contract.request.enableSound ? 'on' : 'off')
    && snapshot.settings.multi_shots === (contract.request.multi_shots === true), 'prepared settings snapshot changed');
  const source = await evidence(root, human.sourceEvidence?.path, human.sourceEvidence?.sha256);
  ensure(source.actor === 'human' && source.quote === human.quote
    && (source.projectId === undefined || source.projectId === human.projectId)
    && source.nodeKey === target.nodeKey && source.maxPaidAttempts === 1 && source.paidSubmission === false
    && source.snapshotMatchesPrepared === true && source.verification?.diffs?.length === 0
    && isDeepStrictEqual(source.fingerprint, target.fingerprint)
    && isDeepStrictEqual(source.verification.snapshot, snapshot), 'source human authorization/readback changed');
  return { path, sha256: inspected.sha256, snapshotSha256: hash(snapshot) };
}

async function validatePreviousVideo(root, state, human) {
  const target = human.target;
  const segmentation = currentArtifactOf(state.artifacts, a => a.type === 'segmentation');
  ensure(segmentation, 'current canonical segmentation required');
  await verifyLockedArtifact(root, segmentation);
  const document = await readJson(join(root, segmentation.path));
  const segments = document.segments;
  const index = segments?.findIndex(s => s.id === target.segmentId);
  ensure(index > 0 && segments[index - 1].id === target.previousSegmentId
    && segments[index].previousSegmentId === target.previousSegmentId,
  'target must be the immediate canonical next segment');
  const selected = human.adoptedPreviousVideo;
  const candidates = currentArtifactsOf(state.artifacts, a => a.type === 'video_segment'
    && a.segmentId === target.previousSegmentId).sort((a, b) => b.revision - a.revision);
  const video = candidates[0];
  ensure(video && video.id === selected?.artifactId && video.lockedByReviewId === selected?.reviewId
    && (candidates.length < 2 || candidates[1].revision < video.revision), 'current adopted previous video/review required');
  await verifyLockedArtifact(root, video);
  const reviewPath = `reviews/${encodeURIComponent(video.lockedByReviewId)}.json`;
  const reviewFile = await inspectArtifactFile(root, reviewPath);
  const review = await readJson(reviewFile.path);
  ensure(review.kind === 'human_editorial_adoption_v1' && review.scope === 'continuation_only'
    && review.fullAudioVisualReviewCompleted === false && review.actor === 'human'
    && review.decision === 'approved' && review.artifactId === video.id && review.artifactSha256 === video.sha256,
  'explicit continuation-only human adoption required; no AV acceptance inferred');
  return { segmentation: { id: segmentation.id, path: segmentation.path, sha256: segmentation.sha256,
    lockedByReviewId: segmentation.lockedByReviewId },
  adoptedPreviousVideo: { artifactId: video.id, path: video.path, sha256: video.sha256, revision: video.revision,
    reviewId: video.lockedByReviewId, reviewPath, reviewSha256: reviewFile.sha256, scope: 'continuation_only',
    fullAudioVisualAcceptanceGranted: false } };
}

function matchesTarget(value, target) {
  return value.segmentId === target.segmentId || value.fingerprint?.sha256 === target.fingerprintSha256
    || value.nodeKey === target.nodeKey || value.preparedNodeKey === target.nodeKey;
}

async function assertNoAttempt(root, state, target, { operation = 'check', paidApprovalId } = {}) {
  for (const { value: run } of await records(root, 'runs')) {
    if (['libtv_video', 'runninghub_video'].includes(run.kind) && matchesTarget(run, target)) {
      throw new Error(`first submission continuation: target already claimed (${run.status ?? 'unknown'}); reconcile existing run, never create another grant`);
    }
  }
  ensure(!state.artifacts.some(a => a.type === 'video_segment' && a.segmentId === target.segmentId),
    'target already has video output; first submission unavailable');
  const approvals = (await records(root, 'reviews')).map(e => e.value)
    .filter(a => a.kind === 'paid_generation_approval' && matchesTarget(a, target));
  ensure(approvals.length <= 1, 'multiple target paid grants exist');
  for (const approval of approvals) {
    ensure(!approval.consumedByRunId && !approval.consumedAt, 'target paid grant already consumed; reconcile existing run');
    ensure(approval.actor === 'human' && approval.decision === 'approved' && approval.maxPaidAttempts === 1
      && isDeepStrictEqual(approval.fingerprint, target.fingerprint), 'target paid grant changed');
    if (['record', 'preflight', 'approval'].includes(operation)) {
      throw new Error('first submission continuation: target already has a paid grant; use its existing claim, not a new preflight/grant');
    }
    if (operation === 'claim') ensure(approval.id === paidApprovalId
      && approval.preparedNodeKey === target.nodeKey
      && approval.canvasPreparationRunId === target.canvasPreparationRunId, 'claim requires the exact unconsumed node-bound paid grant');
  }
}

async function validateRecord(root, ledger, record, fingerprint, options) {
  const human = await evidence(root, record.authorizationPath, record.authorizationSha256);
  validateHuman(human, record.projectId);
  ensure(isDeepStrictEqual(record.target, human.target) && isDeepStrictEqual(record.target.fingerprint, fingerprint),
    'target fingerprint or node differs from exact authorization');
  const context = await failureContext(root, ledger, record.target);
  ensure(context.state.projectId === record.projectId && isDeepStrictEqual(context.failure, record.failure)
    && isDeepStrictEqual(context.failurePolicy, record.failurePolicy), 'failure events, project or existing cap changed');
  ensure(isDeepStrictEqual(await validatePreparation(root, human), record.preparation), 'preparation bytes or snapshot changed');
  const prior = await validatePreviousVideo(root, context.state, human);
  ensure(isDeepStrictEqual(prior, record.previous), 'canonical order or adopted video/review changed');
  await assertNoAttempt(root, context.state, record.target, options);
}

// Records a narrow first submission; neither this record nor its audit event
// closes a prior failure, grants a retry, or changes the failure cap/policy.
export async function recordFirstSubmissionContinuation(root, input, options = {}) {
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const human = await evidence(root, input.authorizationPath, input.authorizationSha256);
    const state = await readJson(join(root, 'project-state.json'));
    validateHuman(human, state.projectId);
    const ledger = await readJson(join(root, 'runs/generation-failure-ledger.json'));
    const context = await failureContext(root, ledger, human.target);
    await assertNoAttempt(root, state, human.target, { operation: 'record' });
    const existing = await records(root, AREA);
    ensure(!existing.some(({ value }) => matchesTarget(value.target ?? {}, human.target)), 'continuation already recorded for target');
    const id = options.id ?? `first-submission-continuation-${randomUUID()}`;
    ensure(SAFE.test(id), 'safe continuation ID required');
    const record = { id, kind: KIND, projectId: state.projectId, actor: 'human', decision: 'approved',
      authorizationPath: input.authorizationPath, authorizationSha256: input.authorizationSha256,
      target: structuredClone(human.target), failure: context.failure, failurePolicy: context.failurePolicy,
      preparation: await validatePreparation(root, human), previous: await validatePreviousVideo(root, state, human),
      priorFailureClosed: false, grantsRetry: false, createdAt: new Date().toISOString() };
    const path = `${AREA}/${id}.json`;
    const audit = await prepareExecutionLedgerAppend(root, {
      type: 'first_submission_continuation.approved', occurredAt: record.createdAt,
      actor: { kind: 'human', id: null }, segmentId: record.target.segmentId,
      correlationId: id, causationId: context.failure.latestFailureEventId,
      idempotencyKey: `first_submission_continuation.approved:${id}`,
      references: [{ kind: KIND, id, path, sha256: fileHash(record) }],
      facts: { continuationId: id, fingerprintSha256: record.target.fingerprintSha256,
        priorFailureClosed: false, grantsRetry: false, maxPaidAttempts: 1 }
    });
    await commitJsonTransaction(root, id, [{ path: join(root, path), value: record }, ...audit.writes], options.transactionOptions);
    return record;
  });
}

export async function allowFirstSubmissionContinuation(root, ledger, fingerprint, options = {}) {
  if (ledger.status !== 'AWAITING_HUMAN_REVIEW_AFTER_REWORK'
    || ledger.events?.at(-1)?.segmentId === fingerprint?.segmentId) return false;
  const candidates = (await records(root, AREA)).filter(({ value }) => value.target?.segmentId === fingerprint?.segmentId);
  if (!candidates.length) return false;
  ensure(candidates.length === 1, 'ambiguous target continuation');
  const { path, value: record } = candidates[0];
  ensure(record.kind === KIND && record.actor === 'human' && record.decision === 'approved'
    && record.priorFailureClosed === false && record.grantsRetry === false, 'continuation record changed');
  const events = await readExecutionEvents(root);
  const audit = events.find(e => e.type === 'first_submission_continuation.approved'
    && e.correlationId === record.id);
  ensure(audit?.projectId === record.projectId && audit.actor.kind === 'human'
    && audit.references.some(r => r.kind === KIND && r.id === record.id && r.path === path && r.sha256 === fileHash(record)),
  'immutable continuation audit binding missing or changed');
  await validateRecord(root, ledger, record, fingerprint, options);
  return true;
}
