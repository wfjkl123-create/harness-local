import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { readJson } from '../storage/json-store.js';
import { sha256Text } from '../storage/checksum.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';
import { inspectArtifactFile, verifyLockedArtifact } from './artifact-file-service.js';
import { verifyPreSubmitValidationEvidence } from './libtv-pre-submit-validation-reconciliation-service.js';

const AREA = 'reviews/exact-node-continuations';
const KIND = 'human_exact_node_continuation';
const EXCEPTION_AUTH = 'human_single_node_failure_exception_authorization_v1';
const isException = human => human?.kind === EXCEPTION_AUTH;
const SHA = /^[a-f0-9]{64}$/;
const SAFE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,191}$/;
const hash = value => sha256Text(JSON.stringify(value));
const ensure = (v, m) => { if (!v) throw new Error(`exact node continuation: ${m}`); };
async function records(root, area) {
  const entries = await readdir(join(root, area), { withFileTypes: true }).catch(e => e.code === 'ENOENT' ? [] : Promise.reject(e));
  return Promise.all(entries.filter(e => e.isFile() && e.name.endsWith('.json') && !e.name.startsWith('._'))
    .map(async e => ({ path: `${area}/${e.name}`, value: await readJson(join(root, area, e.name)) })));
}
async function evidence(root, ref) {
  ensure(SHA.test(ref?.sha256 ?? ''), 'checksum-bound project evidence required');
  const file = await inspectArtifactFile(root, ref.path);
  ensure(file.sha256 === ref.sha256, `evidence changed: ${ref.path}`);
  return file;
}
function validateHuman(human, projectId) {
  ensure((human?.kind === 'human_exact_node_continuation_authorization' || isException(human)) && human.actor === 'human'
    && human.decision === 'approved' && human.projectId === projectId && typeof human.quote === 'string'
    && human.quote.trim() && Number.isFinite(Date.parse(human.approvedAt)), 'dated human scope authorization required');
  ensure(human.preservePriorFailures === true && human.priorFailuresResolved === false
    && human.maxAdditionalPaidAttempts === 1 && human.automaticPaidRetryAllowed === false
    && human.finalNodeSubmissionApproved === false, 'scope grants one attempt only, not final paid approval');
  ensure(SHA.test(human.preservedEventsSha256 ?? '') && (isException(human)
    ? Number.isInteger(human.historicalFailureCount) && human.historicalFailureCount > 0
    : human.historicalFailureCount === 2), 'exact failure history required');
  if (isException(human)) ensure(human.overrideMissingFailurePolicy === true
    && human.overrideUnresolvedFailureGate === true && SAFE.test(human.unresolvedFailureEventId ?? '')
    && human.currentControlRoutePreserved === true && human.otherNodeAllowanceIncreased === false,
  'explicit missing-policy and unresolved-failure exception required');
  const t = human.target, f = t?.fingerprint;
  ensure(SAFE.test(t?.segmentId ?? '') && SAFE.test(t?.canvasPreparationRunId ?? '')
    && (isException(human) ? /^(?:v-[A-Za-z0-9_-]+|[a-f0-9-]{36})$/i : /^[a-f0-9-]{36}$/i).test(t?.nodeKey ?? ''), 'exact prepared target required');
  ensure(f && SHA.test(f.sha256 ?? '') && t.fingerprintSha256 === f.sha256 && f.segmentId === t.segmentId, 'complete target fingerprint required');
  const { sha256, ...body } = f;
  ensure(hash(body) === sha256, 'fingerprint checksum changed');
  const g = f.generationContract, r = g?.request;
  ensure(g?.provider === 'libtv' && g.transport === 'official_cli'
    && (isException(human) ? typeof g.model === 'string' && g.model.trim() : g.model === 'Seedance 2.0 VIP')
    && g.modeType === 'mixed2video' && (isException(human) ? Number.isInteger(r?.duration) && r.duration > 0 : r?.duration === 15)
    && r.resolution === '480p' && r.ratio === '9:16'
    && r.enableSound === true && r.count === 1 && r.multi_shots !== true, 'one exact 480p sound-on image-reference unit required');
  ensure(Array.isArray(human.images) && (isException(human) ? human.images.length > 0 : human.images.length === 6)
    && new Set(human.images.map(i => i.id)).size === human.images.length,
    'exact existing locked images required');
  ensure(isDeepStrictEqual(f.inputMedia?.images, human.images.map(({ id, path, sha256 }) => ({ id, path, sha256 })))
    && Array.isArray(f.inputMedia?.videos) && f.inputMedia.videos.length === 0
    && Array.isArray(f.inputMedia?.audio) && f.inputMedia.audio.length === 0, 'image-only media bindings changed');
  if (human.retryPredecessor !== undefined || human.explicitAdditionalAttempt !== undefined) {
    ensure(human.explicitAdditionalAttempt === true && SAFE.test(human.retryPredecessor?.continuationId ?? '')
      && SAFE.test(human.retryPredecessor?.runId ?? '') && human.receivedMessageEvidence,
    'same-target retry needs an explicit additional attempt and exact predecessor');
  }
}
async function validateFiles(root, state, human) {
  const f = human.target.fingerprint;
  const source = await evidence(root, human.source);
  const pkg = await evidence(root, { path: f.packagePath, sha256: f.packageSha256 });
  await evidence(root, { path: f.promptPath, sha256: f.promptSha256 });
  const value = await readJson(pkg.path);
  if (isException(human)) {
    ensure(value.kind === 'seedance25_standard_execution_package'
      && value.sourcePromptPath === human.source.path && f.sourcePromptPath === human.source.path
      && f.sourcePromptSha256 === source.sha256 && value.compiledFrom?.prompt?.path === human.source.path
      && value.compiledFrom.prompt.sha256 === source.sha256, 'package source differs from approved source');
    ensure(value.executionPromptPath === f.promptPath && value.executionPromptSha256 === f.promptSha256,
      'package execution prompt differs');
  } else {
    const canonical = await inspectArtifactFile(root, value.sourcePromptPath);
    const raw = await readFile(source.path, 'utf8'), body = await readFile(canonical.path, 'utf8');
    ensure(raw.trim() === body.trim() && value.sourceBodySha256 === sha256Text(body), 'package canonical source differs from approved source');
    ensure(value.promptPath === f.promptPath, 'package execution prompt differs');
  }
  for (const image of human.images) {
    const matches = state.artifacts.filter(a => a.id === image.id && a.status === 'locked');
    ensure(matches.length === 1 && matches[0].path === image.path && matches[0].sha256 === image.sha256
      && matches[0].revision === image.revision, 'locked image version changed');
    await verifyLockedArtifact(root, matches[0]);
  }
}
async function preparation(root, human) {
  const t = human.target, f = t.fingerprint;
  const path = `runs/${t.canvasPreparationRunId}.json`;
  const file = await inspectArtifactFile(root, path), ready = await readJson(file.path);
  const s = ready.verification?.snapshot, g = f.generationContract, r = g.request;
  ensure(['libtv_canvas_preparation', 'libtv_canvas_readback_verification'].includes(ready.kind) && ready.id === t.canvasPreparationRunId
    && ready.status === 'READY_FOR_USER_CANVAS_GENERATION' && ready.nodeKey === t.nodeKey
    && ready.segmentId === t.segmentId && ready.taskId == null && !ready.outputs?.length
    && ready.paidGenerationTriggered === false && ready.verification?.diffs?.length === 0
    && isDeepStrictEqual(ready.fingerprint, f), 'exact unsubmitted verified preparation required');
  ensure(ready.projectUuid === g.projectUuid && ready.nodeName === g.nodeName && ready.model === g.model
    && s?.model === g.model && s.modeType === g.modeType && s.settings?.duration === r.duration
    && s.settings.resolution === r.resolution && s.settings.ratio === r.ratio && s.settings.enableSound === 'on'
    && s.settings.count === 1 && s.settings.multi_shots === false && !s.taskInfo, 'prepared snapshot settings changed');
  return { path, sha256: file.sha256 };
}
function matches(value, target) {
  return value.fingerprint?.sha256 === target.fingerprintSha256 || value.nodeKey === target.nodeKey
    || value.preparedNodeKey === target.nodeKey;
}
async function noAttempt(root, human, recordedAt, { operation = 'check', paidApprovalId } = {}, predecessor = null) {
  const target = human.target;
  for (const { value: run, path } of await records(root, 'runs')) {
    if (predecessor && path === `runs/${predecessor.run.id}.json`
      && isDeepStrictEqual(run, predecessor.run)) continue;
    ensure(!(['libtv_video', 'runninghub_video'].includes(run.kind) && matches(run, target)),
      'target already claimed; reconcile existing run, never retry');
  }
  // A crash before run publication must not grant a second claim. Recovery is
  // performed by the mutation entrypoint, never by this read-only gate.
  for (const { value: txn } of await records(root, '.transactions')) {
    ensure(!(txn.status === 'PENDING' && txn.writes?.some(w => matches(w.value ?? {}, target)
      && ['libtv_video', 'paid_generation_approval'].includes(w.value?.kind))), 'target claim transaction pending; recover before further work');
  }
  const grants = (await records(root, 'reviews'))
    .filter(({ path, value }) => !(predecessor && path === `reviews/${predecessor.approval.id}.json`
      && isDeepStrictEqual(value, predecessor.approval))).map(x => x.value)
    .filter(a => a.kind === 'paid_generation_approval' && matches(a, target));
  ensure(grants.length <= 1, 'multiple target paid approvals');
  for (const approval of grants) {
    ensure(!approval.consumedByRunId && !approval.consumedAt && approval.actor === 'human'
      && approval.decision === 'approved' && approval.maxPaidAttempts === 1
      && Date.parse(approval.createdAt) >= Date.parse(recordedAt)
      && isDeepStrictEqual(approval.fingerprint, target.fingerprint), 'paid approval is stale, consumed or changed');
    if (['record', 'approval'].includes(operation)) throw new Error('exact node continuation: existing paid approval must be used, not renewed');
    if (operation === 'claim') ensure(approval.id === paidApprovalId && approval.preparedNodeKey === target.nodeKey
      && approval.canvasPreparationRunId === target.canvasPreparationRunId, 'claim needs fresh final exact-node paid approval');
  }
  if (operation === 'claim') ensure(grants.length === 1, 'scope is not final paid approval');
}
async function context(root, ledger, human) {
  const state = await readJson(join(root, 'project-state.json'));
  validateHuman(human, state.projectId);
  ensure(ledger.projectId === state.projectId && (isException(human)
    ? ledger.status === 'AWAITING_HUMAN_REVIEW_AFTER_REWORK' && ledger.policyStatus === 'MISSING_UNAPPROVED_LIMIT'
      && ledger.events?.length === human.historicalFailureCount && ledger.events.at(-1).id === human.unresolvedFailureEventId
    : ledger.status === 'TERMINATED_FAILURE_LIMIT_EXCEEDED' && ledger.events?.length === 2 && ledger.maxFailedGeneratedOutputs === 2)
    && hash(ledger.events) === human.preservedEventsSha256
    && Date.parse(human.approvedAt) >= Date.parse(ledger.events.at(-1).recordedAt), 'terminal failure history or current scope changed');
  await validateFiles(root, state, human);
  return preparation(root, human);
}

function validateRecord(record, path) {
  ensure(SAFE.test(record.id ?? '') && path === `${AREA}/${record.id}.json`, 'record ID or path changed');
  ensure(record.kind === KIND && record.actor === 'human' && record.decision === 'approved'
    && record.priorFailuresResolved === false && record.finalNodeSubmissionApproved === false
    && [1, 2].includes(record.version) && record.maxAdditionalPaidAttempts === 1,
  'invalid archived exact-node continuation');
}

// A verified pre-submit failure consumes its original grant permanently, but
// creates no generated output or failure event. Recheck the reconciler's bound
// evidence instead of treating any no-task terminal-looking status as proof.
async function verifiedUnsubmittedScope(root, run, approvedAt) {
  const r = run.reconciliation;
  ensure(run.kind === 'libtv_video' && run.status === 'RECONCILED_NOT_SUBMITTED'
    && run.taskId === null && !(run.outputs ?? []).length && r?.actor === 'system'
    && r.decision === 'verified_pre_submit_validation_failure' && r.nodeKey === run.preparedNodeKey
    && run.nodeKey === run.preparedNodeKey && r.taskId === null && r.outputCount === 0
    && r.paidApprovalRestored === false && r.automaticRetryAllowed === false
    && Number.isFinite(Date.parse(r.reconciledAt)) && Date.parse(approvedAt) >= Date.parse(r.reconciledAt),
  'prior no-task run needs verified pre-submit reconciliation');
  const inputFile = await evidence(root, { path: r.inputPath, sha256: r.inputSha256 });
  const input = await readJson(inputFile.path);
  ensure(input.kind === 'libtv_verified_pre_submit_validation_failure_v1'
    && input.runId === run.id && input.nodeKey === run.nodeKey
    && isDeepStrictEqual(input.evidence, r.evidence), 'prior reconciliation input changed');
  const required = ['diagnostic', 'source', 'complianceSource', 'thirdAssetSource', 'pollSource',
    'createSource', 'proof', 'independentReview'];
  ensure(required.every(key => r.evidence?.[key]), 'prior reconciliation evidence incomplete');
  for (const ref of Object.values(r.evidence)) await evidence(root, ref);
  const history = await readJson(join(root, 'runs/.reconciliation-history', `${run.id}-pre-submit-validation.json`));
  const { reconciliation, status, updatedAt, ...current } = run;
  const { status: oldStatus, updatedAt: oldUpdated, ...original } = history.run ?? {};
  ensure(oldStatus === 'UNCERTAIN' && isDeepStrictEqual(current, original)
    && history.owner?.status === 'UNCERTAIN' && history.owner.runId === run.id,
  'prior reconciliation history changed');
  await verifyPreSubmitValidationEvidence(root, {
    input, run: history.run,
    runBytes: Buffer.from(`${JSON.stringify(history.run, null, 2)}\n`),
    binarySha: r.binarySha256
  });
  // The owner is a mutable pointer. Prove the historical release from its
  // completed transaction before considering a later terminal owner.
  const releaseId = `libtv-pre-submit-validation-reconcile-${run.id}`;
  const release = await readJson(join(root, '.transactions', `${releaseId}.json`));
  const releasedOwner = { status: 'RELEASED', runId: run.id, releasedAt: r.reconciledAt };
  ensure(release.id === releaseId && release.status === 'COMPLETE'
    && Number.isFinite(Date.parse(release.completedAt ?? release.recoveredAt))
    && release.writes?.length === 3
    && isDeepStrictEqual(release.writes, [
      { path: `runs/.reconciliation-history/${run.id}-pre-submit-validation.json`, value: history },
      { path: `runs/${run.id}.json`, value: run },
      { path: 'runs/libtv-video-owner.json', value: releasedOwner }
    ]), 'prior reconciliation release transaction changed');
  const owner = await readJson(join(root, 'runs/libtv-video-owner.json'));
  ensure(owner.status === 'RELEASED' && SAFE.test(owner.runId ?? ''), 'prior reconciled owner not released');
  if (owner.runId === run.id) {
    ensure(isDeepStrictEqual(owner, releasedOwner), 'prior reconciled owner not released');
    return;
  }
  const next = await readJson(join(root, 'runs', `${owner.runId}.json`));
  if (next.status === 'RECONCILED_NOT_SUBMITTED') {
    ensure(next.id === owner.runId && SAFE.test(next.paidApprovalId ?? '')
      && SAFE.test(next.nodeKey ?? '') && SAFE.test(next.canvasPreparationRunId ?? '')
      && SHA.test(next.fingerprint?.sha256 ?? '') && next.nodeKey === next.preparedNodeKey
      && Date.parse(next.createdAt) >= Date.parse(r.reconciledAt)
      && Date.parse(next.reconciliation?.reconciledAt) >= Date.parse(next.createdAt),
    'successor owner needs a later verified unsubmitted run');
    const approval = await readJson(join(root, 'reviews', `${next.paidApprovalId}.json`));
    ensure(approval.id === next.paidApprovalId && approval.kind === 'paid_generation_approval'
      && approval.actor === 'human' && approval.decision === 'approved' && approval.executor === 'libtv'
      && approval.segmentId === next.segmentId && approval.maxPaidAttempts === 1
      && approval.consumedByRunId === next.id && approval.consumedAt === next.createdAt
      && approval.preparedNodeKey === next.preparedNodeKey
      && approval.canvasPreparationRunId === next.canvasPreparationRunId
      && isDeepStrictEqual(approval.fingerprint, next.fingerprint),
    'successor unsubmitted owner needs its exact consumed human paid approval');
    // The mutable pointer already names this run, so its own complete check
    // terminates at the exact release above. This grants no additional scope.
    await verifiedUnsubmittedScope(root, next, approvedAt);
    return;
  }
  const terminalAt = next.status === 'SUCCESS' ? next.completedAt : next.updatedAt;
  ensure(next.id === owner.runId && next.kind === 'libtv_video'
    && ['SUCCESS', 'FAILED'].includes(next.status) && next.taskId
    && SAFE.test(next.paidApprovalId ?? '') && SAFE.test(next.nodeKey ?? '')
    && SAFE.test(next.canvasPreparationRunId ?? '') && SHA.test(next.fingerprint?.sha256 ?? '')
    && next.nodeKey === next.preparedNodeKey
    && Date.parse(next.createdAt) >= Date.parse(r.reconciledAt)
    && Date.parse(terminalAt) >= Date.parse(next.createdAt)
    && Date.parse(approvedAt) >= Date.parse(terminalAt)
    && (next.status === 'SUCCESS' ? owner.releasedAt === terminalAt : owner.updatedAt === terminalAt),
  'successor owner needs a later terminal submitted run');
  await verifiedTerminalPublication(root, next, approvedAt, owner);
}

async function verifiedTerminalPublication(root, next, approvedAt, owner) {
  const terminalAt = next.status === 'SUCCESS' ? next.completedAt : next.updatedAt;
  ensure(SAFE.test(next.id ?? '') && next.kind === 'libtv_video'
    && ['SUCCESS', 'FAILED'].includes(next.status) && next.taskId
    && SAFE.test(next.paidApprovalId ?? '') && SAFE.test(next.nodeKey ?? '')
    && SAFE.test(next.canvasPreparationRunId ?? '') && SHA.test(next.fingerprint?.sha256 ?? '')
    && next.nodeKey === next.preparedNodeKey
    && Date.parse(terminalAt) >= Date.parse(next.createdAt) && Date.parse(approvedAt) >= Date.parse(terminalAt)
    && owner?.status === 'RELEASED' && owner.runId === next.id
    && (next.status === 'SUCCESS' ? owner.releasedAt === terminalAt : owner.updatedAt === terminalAt),
  'successor needs its exact terminal submitted run');
  const approval = await readJson(join(root, 'reviews', `${next.paidApprovalId}.json`));
  ensure(approval.id === next.paidApprovalId && approval.kind === 'paid_generation_approval'
    && approval.actor === 'human' && approval.decision === 'approved' && approval.executor === 'libtv'
    && approval.segmentId === next.segmentId && approval.maxPaidAttempts === 1
    && approval.consumedByRunId === next.id && approval.consumedAt === next.createdAt
    && approval.preparedNodeKey === next.preparedNodeKey
    && approval.canvasPreparationRunId === next.canvasPreparationRunId
    && isDeepStrictEqual(approval.fingerprint, next.fingerprint),
  'successor owner needs its exact consumed human paid approval');
  const terminalIds = (next.status === 'SUCCESS' ? ['success', 'download-resume'] : ['failure'])
    .map(kind => `libtv-video-${kind}-${next.id}`);
  const terminals = (await Promise.all(terminalIds.map(async id => ({ id,
    value: await readJson(join(root, '.transactions', `${id}.json`))
      .catch(error => error.code === 'ENOENT' ? null : Promise.reject(error))
  })))).filter(entry => entry.value);
  ensure(terminals.length === 1, 'successor owner needs one terminal release transaction');
  const { id: terminalId, value: terminal } = terminals[0];
  ensure(terminal.id === terminalId && terminal.status === 'COMPLETE'
    && Number.isFinite(Date.parse(terminal.completedAt ?? terminal.recoveredAt))
    && terminal.writes?.filter(w => w.path === `runs/${next.id}.json`).length === 1
    && terminal.writes.filter(w => w.path === 'runs/libtv-video-owner.json').length === 1
    && isDeepStrictEqual(terminal.writes.find(w => w.path === 'runs/libtv-video-owner.json').value, owner),
  'successor owner terminal transaction changed');
  const terminalRun = terminal.writes.find(w => w.path === `runs/${next.id}.json`).value;
  if (!isDeepStrictEqual(terminalRun, next)) {
    // The official post-generation audit only adds auditPackage and updates
    // updatedAt. Validate that exact publication, retaining all terminal data.
    const { auditPackage, updatedAt: auditUpdatedAt, ...auditedCore } = next;
    const { updatedAt: terminalUpdatedAt, ...terminalCore } = terminalRun;
    ensure(next.status === 'SUCCESS' && !terminalRun.auditPackage
      && isDeepStrictEqual(auditedCore, terminalCore) && SAFE.test(auditPackage?.id ?? '')
      && auditPackage.reportPath === `reviews/video-audits/${auditPackage.id}/report.json`
      && Date.parse(auditUpdatedAt) >= Date.parse(terminalUpdatedAt)
      && Date.parse(auditUpdatedAt) <= Date.parse(approvedAt), 'successor terminal data changed beyond post-generation audit');
    const reportFile = await evidence(root, { path: auditPackage.reportPath, sha256: auditPackage.reportSha256 });
    const report = await readJson(reportFile.path);
    ensure(report.kind === 'video_audit_package' && report.id === auditPackage.id
      && report.videoRunId === next.id && report.segmentId === next.segmentId
      && next.outputs?.length === 1 && report.videoPath === next.outputs[0].path
      && report.videoSha256 === next.outputs[0].sha256
      && Date.parse(report.createdAt) >= Date.parse(terminalAt)
      && Date.parse(report.createdAt) <= Date.parse(auditUpdatedAt)
      && isDeepStrictEqual(auditPackage, { id: report.id, machineDecision: report.machineDecision,
        triggeredVetoes: report.triggeredVetoes, reportPath: auditPackage.reportPath, reportSha256: reportFile.sha256 }),
    'successor post-generation audit evidence changed');
  }
}

async function verifyRetryAuthorization(root, human, authorization, record, oldHuman, run, approval) {
  ensure(human.explicitAdditionalAttempt === true && !record.retryPredecessor && !oldHuman.retryPredecessor
    && isDeepStrictEqual(record.target, human.target) && isDeepStrictEqual(oldHuman.target, human.target)
    && human.retryPredecessor?.continuationId === record.id && human.retryPredecessor.runId === run.id
    && authorization.path !== record.authorization.path && authorization.sha256 !== record.authorization.sha256
    && human.quote.trim() !== oldHuman.quote.trim()
    && isDeepStrictEqual(human.source, oldHuman.source) && isDeepStrictEqual(human.images, oldHuman.images),
  'same-target retry needs one original predecessor, new authorization and unchanged inputs');
  const receiptFile = await evidence(root, human.receivedMessageEvidence);
  const receipt = await readJson(receiptFile.path);
  ensure(receipt.kind === 'received_user_message_evidence_v1' && receipt.actor === 'human'
    && receipt.quote === human.quote && Number.isFinite(Date.parse(receipt.receivedAt))
    && Date.parse(receipt.receivedAt) <= Date.parse(human.approvedAt)
    && human.receivedMessageEvidence.path !== authorization.path
    && human.receivedMessageEvidence.path !== record.authorization.path,
  'independent received user message evidence required');
  ensure(run.status === 'RECONCILED_NOT_SUBMITTED'
    && Date.parse(human.approvedAt) >= Date.parse(run.reconciliation?.reconciledAt)
    && approval.executor === 'libtv' && approval.segmentId === run.segmentId
    && approval.consumedByRunId === run.id && approval.consumedAt === run.createdAt
    && Date.parse(receipt.receivedAt) > Date.parse(approval.consumedAt),
  'new retry message must follow consumption and verification of the exact unsubmitted predecessor');
}

// Another independently authorized target may follow a completed attempt. A
// single explicitly authorized retry may reuse a proved unsubmitted target;
// the consumed predecessor grant is never restored or made renewable.
async function priorScopesConsumed(root, ledger, human, authorization, currentRecordId = null) {
  let predecessor = null;
  const scopes = await records(root, AREA), allRuns = await records(root, 'runs');
  for (const { value: record, path } of scopes) {
    validateRecord(record, path);
    if (record.id === currentRecordId) continue;
    const target = record.target;
    const isPredecessor = human.retryPredecessor?.continuationId === record.id;
    if (isPredecessor) ensure(!predecessor && !record.retryPredecessor
      && isDeepStrictEqual(target, human.target), 'retry predecessor must be one original exact target');
    else ensure(target?.fingerprint?.sha256 !== human.target.fingerprint.sha256
        && target?.nodeKey !== human.target.nodeKey
        && target?.canvasPreparationRunId !== human.target.canvasPreparationRunId,
      'an exact-node continuation already exists for this target; do not renew it');
    ensure(record.authorization?.path !== authorization.path && record.authorization?.sha256 !== authorization.sha256,
      'independent authorization evidence required');
    const auth = await evidence(root, record.authorization), oldHuman = await readJson(auth.path);
    validateHuman(oldHuman, human.projectId);
    ensure((record.version === 2) === isException(oldHuman)
      && record.historicalFailureCount === oldHuman.historicalFailureCount
      && isDeepStrictEqual(target, oldHuman.target) && isDeepStrictEqual(record.source, oldHuman.source)
      && isDeepStrictEqual(record.images, oldHuman.images)
      && isDeepStrictEqual(record.retryPredecessor, oldHuman.retryPredecessor)
      && isDeepStrictEqual(record.explicitAdditionalAttempt, oldHuman.explicitAdditionalAttempt)
      && isDeepStrictEqual(record.receivedMessageEvidence, oldHuman.retryPredecessor ? oldHuman.receivedMessageEvidence : undefined),
    'prior scope differs from archived authorization');
    const archived = await readJson(join(root, 'versions/exact-node-continuations', `${record.id}.ledger.json`));
    ensure(hash(archived) === record.preservedLedgerSha256 && archived.events?.length === record.historicalFailureCount
      && archived.events.length <= ledger.events.length
      && isDeepStrictEqual(archived.events, ledger.events.slice(0, archived.events.length)),
    'prior failure history must remain an unchanged prefix');
    let runs = allRuns.filter(({ value }) =>
      ['libtv_video', 'runninghub_video'].includes(value.kind) && matches(value, target));
    const successors = scopes.filter(({ value }) => value.retryPredecessor?.continuationId === record.id);
    ensure(successors.length <= 1 && !(record.retryPredecessor && successors.length),
      'historical retry scopes must form only one original-to-successor pair');
    if (successors.length) {
      const successor = successors[0].value;
      ensure(!record.retryPredecessor && isDeepStrictEqual(target, successor.target),
        'historical retry successor must preserve the exact original target');
      runs = runs.filter(({ value }) => value.id === successor.retryPredecessor.runId);
    }
    if (record.retryPredecessor) {
      const originals = scopes.filter(({ value }) => value.id === record.retryPredecessor.continuationId);
      ensure(originals.length === 1 && !originals[0].value.retryPredecessor
        && isDeepStrictEqual(originals[0].value.target, target), 'historical retry predecessor scope changed');
      const original = originals[0].value;
      const originalAuth = await evidence(root, original.authorization), originalHuman = await readJson(originalAuth.path);
      validateHuman(originalHuman, human.projectId);
      const previousRuns = runs.filter(({ value }) => value.id === record.retryPredecessor.runId);
      ensure(previousRuns.length === 1, 'historical retry needs its unique original run');
      const previousRun = previousRuns[0].value;
      const previousApproval = await readJson(join(root, 'reviews', `${previousRun.paidApprovalId}.json`));
      await verifyRetryAuthorization(root, oldHuman, record.authorization, original, originalHuman, previousRun, previousApproval);
      runs = runs.filter(({ value }) => value.id !== previousRun.id);
    }
    ensure(runs.length === 1, 'prior scope must have exactly one consumed terminal run');
    const { value: run, path: runPath } = runs[0];
    ensure(SAFE.test(run.id ?? '') && runPath === `runs/${run.id}.json`
      && isDeepStrictEqual(run.fingerprint, target.fingerprint)
      && run.preparedNodeKey === target.nodeKey && run.canvasPreparationRunId === target.canvasPreparationRunId
      && SAFE.test(run.paidApprovalId ?? ''), 'prior scope is unclaimed, nonterminal or uncertain; reconcile it first');
    const approval = await readJson(join(root, 'reviews', `${run.paidApprovalId}.json`));
    ensure(approval.id === run.paidApprovalId && approval.kind === 'paid_generation_approval'
      && approval.actor === 'human' && approval.decision === 'approved' && approval.maxPaidAttempts === 1
      && approval.consumedByRunId === run.id && Number.isFinite(Date.parse(approval.consumedAt))
      && Date.parse(approval.createdAt) >= Date.parse(record.recordedAt)
      && Date.parse(human.approvedAt) > Date.parse(approval.consumedAt)
      && isDeepStrictEqual(approval.fingerprint, target.fingerprint)
      && approval.preparedNodeKey === target.nodeKey && approval.canvasPreparationRunId === target.canvasPreparationRunId,
    'prior run needs its exact consumed human paid approval');
    if (run.status === 'RECONCILED_NOT_SUBMITTED') {
      await verifiedUnsubmittedScope(root, run, human.approvedAt);
    } else {
      ensure(['SUCCESS', 'FAILED'].includes(run.status) && run.taskId,
        'prior scope is unclaimed, nonterminal or uncertain; reconcile it first');
      if (record.retryPredecessor) {
        const terminalAt = run.status === 'SUCCESS' ? run.completedAt : run.updatedAt;
        await verifiedTerminalPublication(root, run, human.approvedAt, { status: 'RELEASED', runId: run.id,
          ...(run.status === 'SUCCESS' ? { releasedAt: terminalAt } : { updatedAt: terminalAt }) });
      }
      if (!(record.retryPredecessor && run.status === 'SUCCESS')) {
        ensure(archived.events.length < ledger.events.length && ledger.events.slice(archived.events.length).some(event =>
          event.id === `generation-failure-${run.id}` && event.segmentId === run.segmentId),
        'prior terminal output must have a preserved failure event');
      }
    }
    if (successors.length) ensure(run.status === 'RECONCILED_NOT_SUBMITTED', 'historical original run must remain verified unsubmitted');
    if (isPredecessor) {
      await verifyRetryAuthorization(root, human, authorization, record, oldHuman, run, approval);
      predecessor = { run, approval };
    }
    const archivedPolicy = await readJson(join(root, 'versions/exact-node-continuations', `${record.id}.policy.json`));
    const policy = await readJson(join(root, record.priorPolicy?.path ?? 'reviews/remake-v2-generation-policy.json'))
      .catch(e => e.code === 'ENOENT' ? null : Promise.reject(e));
    if (record.priorPolicy !== null) await evidence(root, record.priorPolicy);
    ensure(isDeepStrictEqual(archivedPolicy, policy), 'prior policy evidence changed');
  }
  ensure(!human.retryPredecessor || predecessor, 'declared retry predecessor scope is missing');
  return predecessor;
}

// Called after real free canvas preparation. The failure ledger and policy
// remain unchanged; a narrow, archived exception is checked only for this node.
export async function recordExactNodeContinuation(root, input, options = {}) {
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const authFile = await evidence(root, input.authorization);
    const human = await readJson(authFile.path);
    const ledger = await readJson(join(root, 'runs/generation-failure-ledger.json'));
    const prep = await context(root, ledger, human);
    const predecessor = await priorScopesConsumed(root, ledger, human, input.authorization);
    await noAttempt(root, human, new Date().toISOString(), { operation: 'record' }, predecessor);
    const policyPath = 'reviews/remake-v2-generation-policy.json';
    const policy = await readJson(join(root, policyPath)).catch(e => e.code === 'ENOENT' ? null : Promise.reject(e));
    let priorPolicy = null;
    if (isException(human)) ensure(policy === null, 'missing-policy exception requires an actually missing policy');
    else {
      const policyFile = await inspectArtifactFile(root, policyPath);
      ensure(policy.projectId === human.projectId && policy.actor === 'human' && policy.decision === 'approved'
        && policy.qualityFailurePolicy?.maxFailedGeneratedOutputs === 2, 'prior approved terminal policy required');
      priorPolicy = { path: policyPath, sha256: policyFile.sha256 };
    }
    const id = options.id ?? `exact-node-continuation-${randomUUID()}`;
    ensure(SAFE.test(id), 'safe record ID required');
    const record = { id, kind: KIND, version: isException(human) ? 2 : 1, actor: 'human', decision: 'approved', projectId: human.projectId,
      authorization: input.authorization, target: structuredClone(human.target), preparation: prep,
      source: human.source, images: human.images, preservedLedgerSha256: hash(ledger),
      priorPolicy,
      historicalFailureCount: human.historicalFailureCount, maxAdditionalPaidAttempts: 1, priorFailuresResolved: false,
      ...(predecessor ? { retryPredecessor: structuredClone(human.retryPredecessor), explicitAdditionalAttempt: true,
        receivedMessageEvidence: structuredClone(human.receivedMessageEvidence) } : {}),
      finalNodeSubmissionApproved: false, recordedAt: new Date().toISOString() };
    await commitJsonTransaction(root, id, [
      { path: join(root, 'versions/exact-node-continuations', `${id}.ledger.json`), value: ledger },
      { path: join(root, 'versions/exact-node-continuations', `${id}.policy.json`), value: policy },
      { path: join(root, AREA, `${id}.json`), value: record }
    ], options.transactionOptions);
    return record;
  });
}

// Does not lock: callers performing claim already hold the project lock. Once
// their atomic claim publishes a run, every later check rejects this scope.
export async function allowExactNodeContinuation(root, ledger, fingerprint, options = {}) {
  if (!['TERMINATED_FAILURE_LIMIT_EXCEEDED', 'AWAITING_HUMAN_REVIEW_AFTER_REWORK'].includes(ledger.status)) return false;
  const all = await records(root, AREA);
  if (!all.length) return false;
  const candidates = all.filter(({ value }) => value.target?.fingerprint?.sha256 === fingerprint.sha256);
  ensure(candidates.length > 0, 'only the exact target fingerprint may continue');
  const leaves = candidates.filter(({ value }) => !candidates.some(({ value: other }) =>
    other.retryPredecessor?.continuationId === value.id));
  ensure(candidates.length <= 2 && leaves.length === 1
    && (candidates.length === 1 ? !leaves[0].value.retryPredecessor : leaves[0].value.retryPredecessor),
  'ambiguous exact-node continuation');
  const { value: record, path: recordPath } = leaves[0];
  validateRecord(record, recordPath);
  ensure(record.kind === KIND && record.actor === 'human' && record.decision === 'approved'
    && record.priorFailuresResolved === false && record.finalNodeSubmissionApproved === false
    && (record.version === 2 ? Number.isInteger(record.historicalFailureCount) && record.historicalFailureCount > 0 : record.historicalFailureCount === 2)
    && record.maxAdditionalPaidAttempts === 1
    && isDeepStrictEqual(record.target.fingerprint, fingerprint), 'only the exact target fingerprint may continue');
  const auth = await evidence(root, record.authorization), human = await readJson(auth.path);
  ensure((record.version === 2) === isException(human) && record.historicalFailureCount === human.historicalFailureCount,
    'exception version or failure count changed');
  ensure(isDeepStrictEqual(record.target, human.target) && isDeepStrictEqual(record.source, human.source)
    && isDeepStrictEqual(record.images, human.images)
    && isDeepStrictEqual(record.retryPredecessor, human.retryPredecessor)
    && isDeepStrictEqual(record.explicitAdditionalAttempt, human.explicitAdditionalAttempt)
    && isDeepStrictEqual(record.receivedMessageEvidence, human.retryPredecessor ? human.receivedMessageEvidence : undefined),
  'scope record differs from authorization');
  ensure(hash(ledger) === record.preservedLedgerSha256
    && isDeepStrictEqual(await readJson(join(root, 'runs/generation-failure-ledger.json')), ledger), 'failure ledger changed');
  ensure(hash(await readJson(join(root, 'versions/exact-node-continuations', `${record.id}.ledger.json`))) === record.preservedLedgerSha256,
    'archived failure history changed');
  if (record.priorPolicy !== null) await evidence(root, record.priorPolicy);
  const archivedPolicy = await readJson(join(root, 'versions/exact-node-continuations', `${record.id}.policy.json`));
  const currentPolicy = await readJson(join(root, record.priorPolicy?.path ?? 'reviews/remake-v2-generation-policy.json'))
    .catch(e => e.code === 'ENOENT' ? null : Promise.reject(e));
  ensure(isDeepStrictEqual(archivedPolicy, currentPolicy), 'archived policy changed');
  ensure(isDeepStrictEqual(await context(root, ledger, human), record.preparation), 'preparation bytes changed');
  const predecessor = human.retryPredecessor || all.some(({ value }) => value.retryPredecessor)
    ? await priorScopesConsumed(root, ledger, human, record.authorization, record.id) : null;
  await noAttempt(root, human, record.recordedAt, options, predecessor);
  return true;
}
