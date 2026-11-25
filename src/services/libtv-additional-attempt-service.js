import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { readJson } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';

const SAFE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const SHA = /^[a-f0-9]{64}$/;
export const additionalAttemptSnapshotSha = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
function id(value) { if (!SAFE.test(value ?? '')) throw new Error('unsafe additional-attempt identifier'); return value; }
function path(root, value) { return join(root, 'reviews', `${id(value)}.json`); }

// This is informed consent for a different attempt, never reconciliation of
// whether the old attempt charged or submitted. Both old records stay intact.
export async function authorizeLibTvAdditionalAttempt(root, input) {
  if (input.acceptPossiblePriorCharge !== true || input.maxAdditionalAttempts !== 1
    || typeof input.note !== 'string' || !input.note.trim()
    || !SHA.test(input.rawRequestFingerprint ?? '')) throw new Error('explicit informed one-attempt consent is required');
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const owner = await readJson(join(root, 'runs', 'libtv-video-owner.json'));
    const oldRun = await readJson(join(root, 'runs', `${id(input.priorRunId)}.json`));
    const approval = await readJson(path(root, input.paidApprovalId));
    const prep = await readJson(join(root, 'runs', `${id(input.canvasPreparationRunId)}.json`));
    if (owner.status !== 'UNCERTAIN' || owner.runId !== oldRun.id || oldRun.status !== 'UNCERTAIN') {
      throw new Error('additional attempt requires the exact UNCERTAIN owner; ACTIVE cannot be superseded');
    }
    const oldApproval = await readJson(path(root, oldRun.paidApprovalId));
    if (oldApproval.consumedByRunId !== oldRun.id || oldApproval.maxPaidAttempts !== 1) throw new Error('old consumed approval evidence is missing');
    const newModel = approval.fingerprint?.generationContract?.model;
    if (!oldRun.fingerprint?.generationContract?.model || !(oldRun.nodeKey ?? oldRun.preparedNodeKey)) {
      throw new Error('prior uncertain model and node must be known before authorizing a different attempt');
    }
    if (approval.kind !== 'paid_generation_approval' || approval.actor !== 'human' || approval.decision !== 'approved'
      || approval.executor !== 'libtv' || approval.maxPaidAttempts !== 1 || approval.consumedByRunId
      || approval.id === oldApproval.id || approval.preparedNodeKey !== input.preparedNodeKey
      || approval.canvasPreparationRunId !== prep.id || prep.nodeKey !== input.preparedNodeKey
      || prep.status !== 'READY_FOR_USER_CANVAS_GENERATION' || prep.paidGenerationTriggered !== false
      || !isDeepStrictEqual(prep.fingerprint, approval.fingerprint)
      || prep.taskId || (prep.outputs ?? []).length || prep.verification?.diffs?.length !== 0
      || !prep.verification?.snapshot || !newModel
      || input.preparedNodeKey === (oldRun.nodeKey ?? oldRun.preparedNodeKey)
      || newModel === oldRun.fingerprint?.generationContract?.model
      || approval.fingerprint?.sha256 === oldRun.fingerprint?.sha256) {
      throw new Error('additional attempt requires a new unconsumed human approval for a different prepared node and model');
    }
    // The raw reviewed request is independently retained, not inferred from
    // generic consent or conflated with the Harness execution fingerprint.
    if (input.rawRequest?.nodeKey !== input.preparedNodeKey
      || input.rawRequest?.params?.model !== newModel
      || additionalAttemptSnapshotSha(input.rawRequest) !== input.rawRequestFingerprint) {
      throw new Error('reviewed raw request fingerprint mismatch');
    }
    const grantId = `libtv-additional-${oldRun.id}`;
    const grantPath = path(root, grantId);
    await readJson(grantPath).then(() => { throw new Error('this uncertain owner already has an additional-attempt grant'); }, error => {
      if (error.code !== 'ENOENT') throw error;
    });
    const grant = { id: grantId, kind: 'libtv_informed_additional_attempt', actor: 'human', decision: 'approved',
      priorRunId: oldRun.id, priorOwnerSnapshot: owner, priorRunSha256: additionalAttemptSnapshotSha(oldRun),
      priorApprovalId: oldApproval.id, priorApprovalSha256: additionalAttemptSnapshotSha(oldApproval),
      paidApprovalId: approval.id, harnessFingerprint: approval.fingerprint.sha256,
      preparedNodeKey: input.preparedNodeKey, canvasPreparationRunId: prep.id,
      preparedSnapshotSha256: additionalAttemptSnapshotSha(prep.verification.snapshot),
      rawRequestFingerprint: input.rawRequestFingerprint, rawRequest: input.rawRequest,
      acceptPossiblePriorCharge: true, maxAdditionalAttempts: 1, note: input.note.trim(), createdAt: new Date().toISOString() };
    await commitJsonTransaction(root, `libtv-additional-authorize-${grantId}`, [{ path: grantPath, value: grant }]);
    return grant;
  });
}

// Called inside the executor's existing project lock; returns transaction
// writes so grant consumption and the new paid claim cannot split.
export async function additionalAttemptClaimWrites(root, { owner, input, current, approval, runId, now }) {
  if (!input.additionalAttemptGrantId) throw new Error(`LibTV video already has an active or uncertain owner: ${owner.runId}`);
  const grantPath = path(root, input.additionalAttemptGrantId);
  const grant = await readJson(grantPath);
  const oldRun = await readJson(join(root, 'runs', `${id(owner.runId)}.json`));
  const oldApproval = await readJson(path(root, oldRun.paidApprovalId));
  const prep = await readJson(join(root, 'runs', `${id(input.canvasPreparationRunId)}.json`));
  if (owner.status !== 'UNCERTAIN' || oldRun.status !== 'UNCERTAIN'
    || grant.kind !== 'libtv_informed_additional_attempt' || grant.actor !== 'human' || grant.decision !== 'approved'
    || grant.consumedByRunId || grant.maxAdditionalAttempts !== 1 || grant.acceptPossiblePriorCharge !== true
    || !isDeepStrictEqual(owner, grant.priorOwnerSnapshot) || grant.priorRunId !== oldRun.id
    || grant.priorRunSha256 !== additionalAttemptSnapshotSha(oldRun)
    || grant.priorApprovalSha256 !== additionalAttemptSnapshotSha(oldApproval)
    || grant.paidApprovalId !== approval.id || grant.harnessFingerprint !== current.fingerprint.sha256
    || grant.preparedNodeKey !== input.preparedNodeKey || grant.canvasPreparationRunId !== input.canvasPreparationRunId
    || input.preparedNodeKey === (oldRun.nodeKey ?? oldRun.preparedNodeKey)
    || current.fingerprint.generationContract.model === oldRun.fingerprint?.generationContract?.model
    || grant.preparedSnapshotSha256 !== additionalAttemptSnapshotSha(prep.verification?.snapshot)
    || additionalAttemptSnapshotSha(grant.rawRequest) !== grant.rawRequestFingerprint) {
    throw new Error('informed additional-attempt grant changed, consumed, or does not bind this exact claim');
  }
  return [
    { path: grantPath, value: { ...grant, consumedByRunId: runId, consumedAt: now } },
    { path: join(root, 'runs', 'libtv-uncertain-owners', `${id(oldRun.id)}.json`), value: {
      ...owner, supersededForNewClaimBy: runId, additionalAttemptGrantId: grant.id,
      oldTaskOutcomeStillUnknown: true, archivedAt: now } }
  ];
}
