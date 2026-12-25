import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { initializeProject } from '../../src/services/project-service.js';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';
import { sha256File } from '../../src/storage/checksum.js';
import { recordFirstSubmissionContinuation } from '../../src/services/first-submission-continuation-service.js';
import { assertGenerationFailureGate } from '../../src/services/generation-failure-service.js';
import { createVideoPreflight, createPaidGenerationApproval } from '../../src/services/video-generation-service.js';
import { bindLibTvPaidApprovalToPreparedNode } from '../../src/services/libtv-video-generation-service.js';
import { appendExecutionEvent, readExecutionEvents, readExecutionLedgerStatus } from '../../src/services/execution-ledger-service.js';

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const nodeKey = '7933bd62-5070-46a9-a0d2-d3c43817d6ed';
const prepId = 'canvas-ready-1';
const authPath = 'evidence/current-human.json';
const sourcePath = 'evidence/current-readback.json';
const policyPath = 'reviews/remake-v2-generation-policy.json';
const failurePath = 'runs/generation-failure-ledger.json';

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'first-submission-continuation-'));
  await initializeProject(root, { projectId: 'p1' });
  await writeJsonAtomic(join(root, policyPath), { kind: 'project_generation_policy', projectId: 'p1',
    actor: 'human', decision: 'approved', scope: { segmentId: 'S01', maxNewPaidSubmissions: 1 },
    qualityFailurePolicy: { maxFailedGeneratedOutputs: 2 } });
  const failure = { id: 'failure-1', segmentId: 'S01', rootCauseKey: 'SCENE_GEOMETRY_UNREADABLE',
    controlRouteFingerprint: 'b'.repeat(64), outputSha256: 'c'.repeat(64) };
  const ledger = { kind: 'generation_failure_ledger', projectId: 'p1', events: [failure],
    status: 'AWAITING_HUMAN_REVIEW_AFTER_REWORK', maxFailedGeneratedOutputs: null,
    policyStatus: 'MISSING_UNAPPROVED_LIMIT' };
  await writeJsonAtomic(join(root, failurePath), ledger);
  await appendExecutionEvent(root, { type: 'generation_output_failure.recorded', occurredAt: new Date().toISOString(),
    actor: { kind: 'system', id: null }, segmentId: 'S01', correlationId: failure.id, causationId: null,
    idempotencyKey: 'failure-1', references: [], facts: { workflowStatus: ledger.status,
      failureEventId: failure.id, rootCauseKey: failure.rootCauseKey } });
  const segmentation = { segments: [{ id: 'S01' }, { id: 'S03', previousSegmentId: 'S01' }, { id: 'S04', previousSegmentId: 'S03' }] };
  await writeJsonAtomic(join(root, 'versions/segmentation.json'), segmentation);
  await writeFile(join(root, 'previous-video.mp4'), 'isolated adopted previous video bytes');
  const artifacts = [
    { id: 'segmentation-v1', type: 'segmentation', revision: 1, status: 'locked',
      path: 'versions/segmentation.json', sha256: await sha256File(join(root, 'versions/segmentation.json')), lockedByReviewId: 'review-seg' },
    { id: 'previous-video', type: 'video_segment', segmentId: 'S01', revision: 1, status: 'locked',
      path: 'previous-video.mp4', sha256: await sha256File(join(root, 'previous-video.mp4')), lockedByReviewId: 'review-video' }
  ];
  for (const a of artifacts) await writeJsonAtomic(join(root, `reviews/${a.lockedByReviewId}.json`), {
    id: a.lockedByReviewId, actor: 'human', decision: 'approved', artifactId: a.id, artifactSha256: a.sha256,
    ...(a.type === 'video_segment' ? { kind: 'human_editorial_adoption_v1', scope: 'continuation_only', fullAudioVisualReviewCompleted: false } : {})
  });
  await writeJsonAtomic(join(root, 'project-state.json'), { ...await readJson(join(root, 'project-state.json')), artifacts });
  const fingerprint = { segmentId: 'S03', generationContract: { provider: 'libtv', transport: 'official_cli',
    projectUuid: 'a'.repeat(32), nodeName: 'S03-ready', model: 'Seedance 2.0 VIP', modeType: 'text2video',
    request: { duration: 8, ratio: '9:16', resolution: '480p', enableSound: true, count: 1 } },
  executionControlContract: { version: 1, plannedShotCount: 1, generatedUnitShotCount: 1, executionUnitStrategy: 'single_take',
    requiresIndependentShotControl: false, platformCapability: { surface: 'isolated fixture', profileId: 'star-video2',
      parameter: 'multi_shots', exposed: false, enabled: false, evidence: 'isolated fixture' } } };
  fingerprint.sha256 = hash(fingerprint);
  const snapshot = { model: 'Seedance 2.0 VIP', modeType: 'text2video', imageListOrder: null,
    settings: { ratio: '9:16', ratio_auto: '9:16', resolution: '480p', duration: 8, duration_auto: 8,
      enableSound: 'on', count: 1, extendPrompt: null, multi_shots: false }, mixedList: [] };
  const preparation = { id: prepId, kind: 'libtv_canvas_preparation', status: 'READY_FOR_USER_CANVAS_GENERATION',
    segmentId: 'S03', projectUuid: 'a'.repeat(32), nodeName: 'S03-ready', model: 'Seedance 2.0 VIP', nodeKey,
    taskId: null, paidGenerationTriggered: false, fingerprint, verification: { diffs: [], snapshot } };
  await writeJsonAtomic(join(root, `runs/${prepId}.json`), preparation);
  const quote = 'Submit this exact S03 once; stop on any failure.';
  // Matches the real source shape: no harness projectId, but full fingerprint,
  // node, one-attempt statement and matching official unsubmitted readback.
  await writeJsonAtomic(join(root, sourcePath), { kind: 'exact_human_authorization_pre_submit_readback', actor: 'human',
    quote, nodeKey, fingerprint, maxPaidAttempts: 1, snapshotMatchesPrepared: true,
    verification: { diffs: [], snapshot }, paidSubmission: false });
  const human = { kind: 'human_first_submission_continuation_authorization', actor: 'human', decision: 'approved',
    projectId: 'p1', quote, preservePriorFailures: true, priorFailureResolved: false, automaticPaidRetryAllowed: false,
    target: { segmentId: 'S03', previousSegmentId: 'S01', nodeKey, fingerprintSha256: fingerprint.sha256, fingerprint,
      canvasPreparationRunId: prepId, maxPaidAttempts: 1, isFirstSubmission: true, stopOnFailure: true },
    sourceEvidence: { path: sourcePath, sha256: await sha256File(join(root, sourcePath)) },
    adoptedPreviousVideo: { artifactId: 'previous-video', reviewId: 'review-video' } };
  await writeJsonAtomic(join(root, authPath), human);
  const inspected = { fingerprint, input: { prompt: 'one exact approved take', duration: 8,
    ratio: '9:16', resolution: '480p', generateAudio: true, imageInputs: [], videoInputs: [], audioInputs: [] }, plan: {} };
  return { root, fingerprint, human, preparation, inspected, inspect: async () => structuredClone(inspected),
    record: async () => recordFirstSubmissionContinuation(root, { authorizationPath: authPath, authorizationSha256: await sha256File(join(root, authPath)) }) };
}

async function change(f, path, edit) {
  const value = await readJson(join(f.root, path));
  edit(value);
  await writeJsonAtomic(join(f.root, path), value);
}

test('records exact continuation without changing failure/state/policy or marking remediation', async () => {
  const f = await fixture();
  const protectedPaths = [failurePath, policyPath, 'project-state.json'];
  const before = await Promise.all(protectedPaths.map(p => readFile(join(f.root, p), 'utf8')));
  await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint), /human-approved control-route/);
  const record = await f.record();
  assert.equal(record.priorFailureClosed, false);
  assert.equal(record.grantsRetry, false);
  assert.equal(record.failurePolicy.maxFailedGeneratedOutputs, 2);
  await assertGenerationFailureGate(f.root, f.fingerprint, { operation: 'preflight' });
  assert.deepEqual(await Promise.all(protectedPaths.map(p => readFile(join(f.root, p), 'utf8'))), before);
  const events = await readExecutionEvents(f.root);
  assert.equal(events.at(-1).type, 'first_submission_continuation.approved');
  const projection = await readExecutionLedgerStatus(f.root);
  assert.equal(projection.failureGovernance.status, 'AWAITING_HUMAN_REVIEW_AFTER_REWORK');
  assert.equal(projection.counts.remediations, 0);
  await assert.rejects(f.record(), /already recorded/);
  await assert.rejects(assertGenerationFailureGate(f.root, { ...f.fingerprint, segmentId: 'S04' }), /human-approved control-route/);
});

test('formal preflight → approval → exact-node bind → claim gate passes once, then rejects new work', async () => {
  const f = await fixture();
  await f.record();
  const preflight = await createVideoPreflight(f.root, 'S03', { id: 'preflight-S03', executor: 'libtv',
    libtvProjectUuid: 'a'.repeat(32), nodeName: 'S03-ready', inspect: f.inspect });
  const approval = await createPaidGenerationApproval(f.root, { segmentId: 'S03', preflightId: preflight.preflightId,
    note: `Approved node ${nodeKey}, fingerprint ${f.fingerprint.sha256}, once and stop on failure.` }, { id: 'paid-S03', inspect: f.inspect });
  await assert.rejects(createVideoPreflight(f.root, 'S03', { inspect: f.inspect }), /already has a paid grant/);
  await assert.rejects(createPaidGenerationApproval(f.root, { segmentId: 'S03', preflightId: preflight.preflightId },
    { id: 'paid-S03-second', inspect: f.inspect }), /already has a paid grant/);
  const node = { nodeKey, data: { type: 'video', name: 'S03-ready', url: [], params: {
    prompt: 'one exact approved take', model: 'Seedance 2.0 VIP', modeType: 'text2video', count: 1,
    settings: { ratio: '9:16', resolution: '480p', duration: 8, enableSound: 'on' }, mixedList: [] } } };
  const bound = await bindLibTvPaidApprovalToPreparedNode(f.root, { paidApprovalId: approval.id,
    preparedNodeKey: nodeKey, canvasPreparationRunId: prepId }, { inspect: f.inspect,
    runner: async (_exe, args) => { assert.equal(args.includes('--run'), false); return { code: 0, stdout: JSON.stringify(node) }; } });
  assert.equal(bound.preparedNodeKey, nodeKey);
  await assertGenerationFailureGate(f.root, f.fingerprint, { operation: 'claim', paidApprovalId: approval.id });
  await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint, { operation: 'claim', paidApprovalId: 'other' }), /exact unconsumed/);
  // Model the existing atomic claim's persisted result, without calling a paid executor.
  await writeJsonAtomic(join(f.root, 'runs/claimed.json'), { id: 'claimed', kind: 'libtv_video', status: 'PREPARING',
    segmentId: 'S03', preparedNodeKey: nodeKey, fingerprint: f.fingerprint, taskId: null });
  for (const operation of ['preflight', 'approval', 'claim']) {
    await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint, { operation, paidApprovalId: approval.id }), /already claimed/);
  }
});

for (const [name, edit] of [
  ['wrong project', h => { h.projectId = 'other'; }],
  ['wrong node', h => { h.target.nodeKey = '12345678-1234-1234-1234-123456789abc'; }],
  ['wrong full fingerprint', h => { h.target.fingerprint.sha256 = 'd'.repeat(64); h.target.fingerprintSha256 = 'd'.repeat(64); }],
  ['same segment', h => { h.target.previousSegmentId = 'S03'; }],
  ['old adoption review', h => { h.adoptedPreviousVideo.reviewId = 'old-review'; }],
  ['source SHA mismatch', h => { h.sourceEvidence.sha256 = 'd'.repeat(64); }],
  ['missing explicit stop', h => { delete h.target.stopOnFailure; }],
  ['retry enabled', h => { h.automaticPaidRetryAllowed = true; }],
  ['quote differs from source', h => { h.quote = 'an earlier generic approval'; }]
]) test(`record rejects ${name}`, async () => {
  const f = await fixture();
  await change(f, authPath, edit);
  await assert.rejects(f.record());
  assert.equal((await readExecutionEvents(f.root)).some(e => e.type === 'first_submission_continuation.approved'), false);
});

test('missing authorization and stale authorization bytes fail closed', async () => {
  const f = await fixture();
  await assert.rejects(recordFirstSubmissionContinuation(f.root, { authorizationPath: 'evidence/missing.json', authorizationSha256: 'a'.repeat(64) }));
  await assert.rejects(recordFirstSubmissionContinuation(f.root, { authorizationPath: authPath, authorizationSha256: 'a'.repeat(64) }), /evidence changed/);
});

for (const status of ['PREPARING', 'SUBMITTING', 'UNCERTAIN', 'GENERATED', 'SUCCESS', 'FAILED', 'INTERRUPTED_DOWNLOAD', undefined]) {
  test(`existing ${status ?? 'unknown'} target run rejects registration and future gate`, async () => {
    const f = await fixture();
    await f.record();
    await writeJsonAtomic(join(f.root, 'runs/attempt.json'), { id: 'attempt', kind: 'libtv_video',
      status, segmentId: 'S03', fingerprint: f.fingerprint, taskId: status === 'SUCCESS' ? 'task-1' : null });
    await assert.rejects(f.record(), /already claimed/);
    await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint), /already claimed/);
  });
}

test('consumed grant without readable run still rejects, rather than recreating permission', async () => {
  const f = await fixture();
  await f.record();
  await writeJsonAtomic(join(f.root, 'reviews/paid.json'), { id: 'paid', kind: 'paid_generation_approval',
    segmentId: 'S03', fingerprint: f.fingerprint, consumedByRunId: 'missing-run' });
  await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint), /already consumed/);
});

for (const [name, path, edit] of [
  ['new failure', failurePath, x => { x.events.push({ ...x.events[0], id: 'failure-2' }); }],
  ['terminal failure state', failurePath, x => { x.status = 'TERMINATED_FAILURE_LIMIT_EXCEEDED'; }],
  ['expanded old policy', policyPath, x => { x.qualityFailurePolicy.maxFailedGeneratedOutputs = 4; }],
  ['prepared record bytes', `runs/${prepId}.json`, x => { x.updatedAt = 'changed'; }],
  ['prepared snapshot', `runs/${prepId}.json`, x => { x.verification.snapshot.settings.duration = 9; }],
  ['authorization bytes', authPath, x => { x.quote += ' changed'; }],
  ['source readback bytes', sourcePath, x => { x.verification.diffs.push('drift'); }],
  ['old video review', 'reviews/review-video.json', x => { x.artifactSha256 = 'd'.repeat(64); }],
  ['canonical segment order', 'versions/segmentation.json', x => { x.segments[1].previousSegmentId = 'S04'; }]
]) test(`gate rejects ${name} after recording`, async () => {
  const f = await fixture();
  await f.record();
  await change(f, path, edit);
  await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint));
});

test('cap exhaustion and terminal status reject even initial registration', async () => {
  for (const terminal of [false, true]) {
    const f = await fixture();
    await change(f, failurePath, x => { if (terminal) x.status = 'TERMINATED_FAILURE_LIMIT_EXCEEDED'; else x.events.push({ ...x.events[0], id: 'failure-2' }); });
    await assert.rejects(f.record(), /failure cap|unresolved previous/);
  }
});

test('record tampering cannot be hidden behind valid authorization', async () => {
  const f = await fixture();
  const record = await f.record();
  await change(f, `reviews/first-submission-continuations/${record.id}.json`, x => { x.target.maxPaidAttempts = 2; });
  await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint), /audit binding/);
});

test('changed source video bytes and wrong requested fingerprint invalidate the exact scope', async () => {
  const f = await fixture();
  await f.record();
  await assert.rejects(assertGenerationFailureGate(f.root, { ...f.fingerprint, sha256: 'e'.repeat(64) }), /target fingerprint/);
  await writeFile(join(f.root, 'previous-video.mp4'), 'different source video');
  await assert.rejects(assertGenerationFailureGate(f.root, f.fingerprint), /checksum changed/);
  assert.equal((await readdir(join(f.root, 'reviews/first-submission-continuations'))).length, 1);
});
