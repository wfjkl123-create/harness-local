import { join, resolve, relative, isAbsolute } from 'node:path';
import { sha256File, sha256Text } from '../storage/checksum.js';
import { readJson } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';
import { prepareExecutionLedgerAppend } from './execution-ledger-service.js';

const SHA = /^[a-f0-9]{64}$/;
function requireThat(condition, message) { if (!condition) throw new Error(message); }
function local(root, path) {
  requireThat(typeof path === 'string' && path.length > 0, 'evidence path required');
  const abs = resolve(root, path), rel = relative(resolve(root), abs);
  requireThat(rel && !rel.startsWith('..') && !isAbsolute(rel), 'evidence must remain inside project');
  return abs;
}
async function boundFile(root, binding) {
  requireThat(SHA.test(binding?.sha256 ?? ''), 'binding sha256 required');
  const path = local(root, binding.path);
  requireThat(await sha256File(path) === binding.sha256, `evidence digest changed: ${binding.path}`);
  return path;
}

// Deliberately does not unblock the generic video failure gate or accept an asset.
export async function resolveImageGenerationFailure(root, input, options = {}) {
  const supported = new Set(['id', 'failureEventId', 'failedOutputSha256', 'failedControlRouteFingerprint', 'method', 'continuationImageIndices', 'authorization', 'correctedImage', 'pixelReviews', 'producerId']);
  requireThat(input && typeof input === 'object' && !Array.isArray(input) && Object.keys(input).every(key => supported.has(key)), 'unsupported resolution input field');
  requireThat(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,191}$/.test(input?.id ?? ''), 'resolution id required');
  requireThat(JSON.stringify(input.continuationImageIndices) === '[4,5,6]', 'only remaining images 04-06 may continue');
  requireThat(input.method === 'deterministic_local_mask_color', 'only authorized deterministic local method supported');
  requireThat(SHA.test(input.failedOutputSha256 ?? '') && SHA.test(input.failedControlRouteFingerprint ?? ''), 'failed fingerprint required');
  const inputSha256 = sha256Text(JSON.stringify(input));
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const ledgerPath = join(root, 'runs/generation-failure-ledger.json');
    const ledger = await readJson(ledgerPath), latest = ledger.events?.at(-1);
    requireThat(latest?.id === input.failureEventId && latest.outputSha256 === input.failedOutputSha256
      && latest.controlRouteFingerprint === input.failedControlRouteFingerprint
      && latest.failureType === 'third_party_asset_audit_fail', 'must bind latest actual image failure');
    requireThat(ledger.events.length === 2 && latest.failedOutputCount === 2, 'must preserve exact two observed failures');
    const authorizationPath = await boundFile(root, input.authorization);
    const authorization = await readJson(authorizationPath);
    requireThat(authorization.kind === 'image_failure_resolution_authorization' && authorization.actor === 'human'
      && authorization.decision === 'approved' && authorization.projectId === ledger.projectId
      && authorization.failureEventId === latest.id && authorization.failedOutputSha256 === latest.outputSha256
      && authorization.failedControlRouteFingerprint === latest.controlRouteFingerprint
      && authorization.method === input.method && authorization.previousMaxFailedGeneratedOutputs === 2
      && authorization.maxFailedGeneratedOutputs === 3 && authorization.videoAuthorized === false
      && authorization.finalAssetsAccepted === false
      && JSON.stringify(authorization.continuationImageIndices) === '[4,5,6]'
      && typeof authorization.userQuote === 'string' && authorization.userQuote.trim().length > 0,
    'exact human image-only 2-to-3 authorization required');
    requireThat(Number.isFinite(Date.parse(authorization.approvedAt)) && Date.parse(authorization.approvedAt) >= Date.parse(latest.recordedAt), 'authorization must follow latest failure');
    const policy = await readJson(join(root, 'reviews/remake-v2-generation-policy.json'));
    requireThat(policy.kind === 'project_generation_policy' && policy.decision === 'approved' && policy.actor === 'human'
      && policy.projectId === ledger.projectId && policy.qualityFailurePolicy?.maxFailedGeneratedOutputs === 3
      && policy.qualityFailurePolicy?.automaticPaidRetryAllowed === false
      && policy.approvalEvidence === input.authorization.path, 'approved current policy cap3 must bind authorization');
    requireThat(ledger.events.length < policy.qualityFailurePolicy.maxFailedGeneratedOutputs, 'failure cap exhausted');
    await boundFile(root, input.correctedImage);
    requireThat(input.correctedImage.sha256 !== latest.outputSha256, 'corrected bytes must differ from failed output');
    requireThat(Array.isArray(input.pixelReviews) && input.pixelReviews.length >= 2, 'two independent pixel reviews required');
    const reviewers = new Set();
    for (const binding of input.pixelReviews) {
      const report = await readJson(await boundFile(root, binding));
      requireThat(report.kind === 'image_actual_pixel_review' && report.decision === 'PASS'
        && report.correctedImageSha256 === input.correctedImage.sha256
        && report.actualPixelsViewed === true && Array.isArray(report.observedRegions) && report.observedRegions.length > 0
        && report.observedRegions.every(v => typeof v === 'string' && v.trim())
        && typeof report.reviewerId === 'string' && report.reviewerId.trim()
        && report.reviewerId !== input.producerId, 'review must inspect actual corrected pixels and bind corrected digest');
      reviewers.add(report.reviewerId);
    }
    requireThat(typeof input.producerId === 'string' && input.producerId.trim() && reviewers.size >= 2, 'distinct independent reviewers required');
    const receiptRel = `runs/image-failure-resolutions/${input.id}.json`, receiptPath = join(root, receiptRel);
    const prior = await readJson(receiptPath).catch(e => e.code === 'ENOENT' ? null : Promise.reject(e));
    if (prior) {
      requireThat(prior.inputSha256 === inputSha256 && latest.imageResolution?.receiptSha256 === await sha256File(receiptPath), 'immutable resolution id already exists or projection changed');
      return prior;
    }
    requireThat(ledger.status === 'TERMINATED_FAILURE_LIMIT_EXCEEDED' && !latest.imageResolution, 'latest terminal image failure must be unresolved');
    const receipt = { schemaVersion: 1, kind: 'image_generation_failure_resolution', id: input.id, projectId: ledger.projectId,
      inputSha256, ...input, status: 'VERIFIED_RESOLVED_IMAGE_ONLY', failedOutputCount: ledger.events.length,
      maxFailedGeneratedOutputs: 3, remainingFailureTolerance: 1, videoAuthorized: false, finalAssetsAccepted: false,
      genericFailureGateUnblocked: false, recordedAt: new Date().toISOString() };
    const receiptSha256 = sha256Text(`${JSON.stringify(receipt, null, 2)}\n`);
    const updated = { ...ledger, imageContinuation: { status: receipt.status, receiptPath: receiptRel, receiptSha256,
      allowedImageIndices: [4,5,6], failedOutputCount: 2, maxFailedGeneratedOutputs: 3, videoAuthorized: false },
      events: [...ledger.events.slice(0,-1), { ...latest, imageResolution: { status: receipt.status, receiptPath: receiptRel, receiptSha256 } }],
      updatedAt: receipt.recordedAt };
    const execution = await prepareExecutionLedgerAppend(root, {
      type: 'generation_remediation.approved', occurredAt: receipt.recordedAt, actor: { kind: 'human', id: null },
      segmentId: latest.segmentId ?? null, correlationId: input.id, causationId: latest.id,
      idempotencyKey: `generation_remediation.approved:${input.id}`,
      references: [{ kind: 'image_failure_resolution', id: input.id, path: receiptRel, sha256: receiptSha256 },
        { kind: 'human_authorization', id: input.id, path: input.authorization.path, sha256: input.authorization.sha256 },
        { kind: 'corrected_image', id: input.id, path: input.correctedImage.path, sha256: input.correctedImage.sha256 }],
      facts: { remediationId: input.id, failureEventId: latest.id, rootCauseKey: latest.rootCauseKey,
        scope: 'remaining_static_images_04_06_only', resolutionStatus: receipt.status, failedOutputCount: 2,
        maxFailedGeneratedOutputs: 3, videoAuthorized: false, finalAssetsAccepted: false, genericFailureGateUnblocked: false }
    });
    await commitJsonTransaction(root, `image-resolution-${input.id}`, [{ path: receiptPath, value: receipt }, { path: ledgerPath, value: updated }, ...execution.writes], options.transactionOptions);
    return receipt;
  });
}

// Called immediately before each original, unsubmitted image unit; this is not
// authority to retry a paid task or to submit video. All evidence is re-read.
export async function assertImageContinuationAllowed(root, index) {
  requireThat(Number.isInteger(index) && [4,5,6].includes(index), 'image continuation is only original units04-06');
  const ledger = await readJson(join(root, 'runs/generation-failure-ledger.json'));
  const projection = ledger.imageContinuation, latest = ledger.events?.at(-1);
  requireThat(projection?.status === 'VERIFIED_RESOLVED_IMAGE_ONLY'
    && projection.videoAuthorized === false && projection.allowedImageIndices?.includes(index)
    && latest?.imageResolution?.receiptPath === projection.receiptPath
    && latest?.imageResolution?.receiptSha256 === projection.receiptSha256,
  'verified image-only continuation receipt required');
  const receiptPath = await boundFile(root, {path:projection.receiptPath,sha256:projection.receiptSha256});
  const receipt = await readJson(receiptPath);
  requireThat(receipt.kind === 'image_generation_failure_resolution' && receipt.status === projection.status
    && receipt.projectId === ledger.projectId && receipt.failureEventId === latest.id
    && receipt.videoAuthorized === false && receipt.finalAssetsAccepted === false,
  'receipt does not bind latest scoped image failure');
  // Reuse the exact validation path, including human authorization, all pixel
  // report hashes, corrected bytes, current policy, failure count and receipt.
  const keys = ['id', 'failureEventId', 'failedOutputSha256', 'failedControlRouteFingerprint', 'method',
    'continuationImageIndices', 'authorization', 'correctedImage', 'pixelReviews', 'producerId'];
  const input = Object.fromEntries(keys.map(key => [key,receipt[key]]));
  await resolveImageGenerationFailure(root, input);
  return {allowed:true, imageIndex:index, originalUnsubmittedUnitOnly:true, automaticPaidRetryAllowed:false,
    videoAuthorized:false, finalAssetsAccepted:false, receiptPath:projection.receiptPath,receiptSha256:projection.receiptSha256};
}
