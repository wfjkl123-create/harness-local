import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { join } from 'node:path';
import { inspectArtifactFile } from './artifact-file-service.js';
import { libTvReadbackModelName } from './libtv-video-generation-service.js';
import { prepareExecutionLedgerAppend } from './execution-ledger-service.js';
import { readJson } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const NODE_KEY = /^(?:[a-f0-9-]{36}|v-[A-Za-z0-9]{10})$/i;
const SHA = /^[a-f0-9]{64}$/;

function requireMatch(condition, message) {
  if (!condition) throw new Error(`interrupted LibTV submission reconciliation: ${message}`);
}

// Local bookkeeping only. There is deliberately no runner, network call,
// generation command, approval restoration or additional paid claim here.
export async function reconcileVerifiedInterruptedLibTvSubmission(root, { runId, note, inputPath }) {
  return reconcileReadback(root, { runId, note, inputPath }, false);
}

// Observing an existing terminal failure is bookkeeping, not a new submission
// or human acceptance. Keep this mode separate from success/replacement consent.
export async function reconcileVerifiedObservedLibTvFailure(root, { runId, note, inputPath }) {
  return reconcileReadback(root, { runId, note, inputPath }, true);
}

async function reconcileReadback(root, { runId, note, inputPath }, terminalFailure) {
  requireMatch(SAFE_ID.test(runId) && typeof note === 'string' && note.trim(), 'safe run ID and note required');
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const inputFile = await inspectArtifactFile(root, inputPath);
    const input = await readJson(inputFile.path);
    requireMatch(input.kind === (terminalFailure ? 'libtv_verified_observed_terminal_failure_v1' : 'libtv_verified_interrupted_submission_v1')
      && input.originalRunId === runId && /^\d+$/.test(input.expectedTaskId ?? ''),
    'receipt identity mismatch');

    const bindings = {};
    const boundJson = async (key, expectedPath) => {
      const binding = input.evidence?.[key];
      if (expectedPath) requireMatch(binding?.path === expectedPath, `unexpected evidence path: ${key}`);
      const file = await inspectArtifactFile(root, binding?.path);
      requireMatch(SHA.test(binding?.sha256 ?? '') && file.sha256 === binding.sha256,
        `evidence checksum mismatch: ${key}`);
      bindings[key] = { path: binding.path, sha256: file.sha256 };
      return readJson(file.path);
    };

    const runPath = `runs/${runId}.json`;
    const ownerPath = 'runs/libtv-video-owner.json';
    const run = await boundJson('run', runPath);
    const owner = await boundJson('owner', ownerPath);
    const knownReplacedTask = terminalFailure && run.status === 'UNCERTAIN'
      && run.taskId === input.expectedTaskId
      && run.reconciliation?.decision === 'verified_stuck_submission_authorized_replacement'
      && run.reconciliation.taskId === run.taskId && run.reconciliation.nodeKey === run.nodeKey
      && run.reconciliation.paidApprovalRestored === false
      && run.reconciliation.automaticRetryAllowed === false;
    requireMatch(run.id === runId && run.kind === 'libtv_video'
      && ((run.status === 'SUBMITTING' && run.taskId === null) || knownReplacedTask)
      && NODE_KEY.test(run.nodeKey ?? '') && run.nodeKey === run.preparedNodeKey
      && run.outputs?.length === 0
      && SHA.test(run.fingerprint?.sha256 ?? '') && SAFE_ID.test(run.paidApprovalId)
      && SAFE_ID.test(run.canvasPreparationRunId), 'original interrupted prepared-node run mismatch');
    requireMatch(!(run.commands ?? []).some(command => command.args?.some(arg => ['--run', '-r'].includes(arg))),
      'a completed CLI invocation must use its existing terminal reconciliation path');
    if (knownReplacedTask) {
      requireMatch(SAFE_ID.test(owner.runId ?? '') && ['ACTIVE', 'UNCERTAIN', 'RELEASED'].includes(owner.status)
        && (owner.runId !== runId || owner.status === 'RELEASED'), 'replaced task must not own an active claim');
      const priorInput = await boundJson('priorReconciliation', run.reconciliation.inputPath);
      requireMatch(bindings.priorReconciliation.sha256 === run.reconciliation.inputSha256
        && priorInput.kind === 'libtv_verified_interrupted_submission_v1'
        && priorInput.originalRunId === runId && priorInput.expectedTaskId === run.taskId
        && priorInput.disposition === 'AUTHORIZED_REPLACEMENT', 'prior replacement receipt mismatch');
      const history = await boundJson('history', `runs/.reconciliation-history/${runId}-interrupted-submission.json`);
      requireMatch(history.run?.id === runId && history.run.status === 'SUBMITTING' && history.run.taskId === null
        && history.run.nodeKey === run.nodeKey && history.run.paidApprovalId === run.paidApprovalId
        && history.run.canvasPreparationRunId === run.canvasPreparationRunId
        && isDeepStrictEqual(history.run.fingerprint, run.fingerprint)
        && history.owner?.runId === runId && history.owner.status === 'ACTIVE', 'prior interrupted-run history mismatch');
    } else {
      requireMatch(owner.status === 'ACTIVE' && owner.runId === runId, 'active owner mismatch');
    }

    const approval = await boundJson('approval', `reviews/${encodeURIComponent(run.paidApprovalId)}.json`);
    const prepared = await boundJson('prepared', `runs/${run.canvasPreparationRunId}.json`);
    requireMatch(approval.kind === 'paid_generation_approval' && approval.actor === 'human'
      && approval.decision === 'approved' && approval.executor === 'libtv' && approval.maxPaidAttempts === 1
      && approval.consumedByRunId === runId && approval.preparedNodeKey === run.nodeKey
      && approval.canvasPreparationRunId === run.canvasPreparationRunId
      && approval.libtvProjectUuid === run.projectUuid && approval.nodeName === run.nodeName
      && approval.segmentId === run.segmentId && isDeepStrictEqual(approval.fingerprint, run.fingerprint)
      && isDeepStrictEqual(approval.preparedNodeBindingEvidence?.snapshot, prepared.verification?.snapshot),
    'unchanged consumed and prepared approval required');
    requireMatch(['libtv_canvas_preparation', 'libtv_canvas_readback_verification'].includes(prepared.kind)
      && prepared.id === run.canvasPreparationRunId && prepared.status === 'READY_FOR_USER_CANVAS_GENERATION'
      && prepared.nodeKey === run.nodeKey && prepared.nodeName === run.nodeName
      && prepared.projectUuid === run.projectUuid && prepared.segmentId === run.segmentId
      && prepared.paidGenerationTriggered === false && prepared.taskId == null && (prepared.outputs ?? []).length === 0
      && isDeepStrictEqual(prepared.fingerprint, run.fingerprint)
      && isDeepStrictEqual(prepared.verification?.diffs, []), 'verified original preparation required');

    const authorizedReplacement = input.disposition === 'AUTHORIZED_REPLACEMENT';
    const paidApprovalSubmission = input.confirmationMode === 'PAID_APPROVAL_SUBMISSION';
    requireMatch(!terminalFailure || (input.disposition === undefined && input.confirmationMode === undefined),
      'failure observation cannot carry replacement or success confirmation');
    requireMatch(input.disposition === undefined || authorizedReplacement, 'unknown interrupted-submission disposition');
    requireMatch(input.confirmationMode === undefined || paidApprovalSubmission, 'unknown interrupted-submission confirmation mode');
    requireMatch(!(authorizedReplacement && paidApprovalSubmission), 'replacement requires separate human task confirmation');
    const readback = await boundJson('readback');
    requireMatch(readback.kind === 'official_libtv_cli_readback_v1' && readback.executable === 'libtv'
      && readback.exitCode === 0 && readback.paidGenerationTriggered === false
      && isDeepStrictEqual(readback.args, ['node', run.nodeKey, '-p', run.projectUuid])
      && Number.isFinite(Date.parse(readback.completedAt))
      && Date.parse(readback.completedAt) >= Date.parse(run.createdAt)
      && (!terminalFailure || Date.parse(readback.completedAt) >= Date.parse(run.updatedAt)), 'official read-only node evidence required');
    const node = readback.result;
    const data = node?.data;
    const task = data?.taskInfo;
    requireMatch(node?.nodeKey === run.nodeKey && node.nodeType === 'video'
      && data?.name === run.nodeName && data.type === 'video' && data.action === 'video_generate'
      && task?.taskId === input.expectedTaskId && (terminalFailure || task.progressPercent === 100)
      && Array.isArray(data.url), 'task identity and progress required');
    if (terminalFailure) {
      requireMatch(task.status === 3 && task.loading === false && data.url.length === 0
        && typeof task.failedReason === 'string' && task.failedReason.trim(),
      'terminal failure with no output and a provider reason required');
    } else if (authorizedReplacement) {
      requireMatch(task.status === 6 && task.loading === true && data.url.length === 0,
        'authorized replacement requires a still-pending task with no output');
    } else {
      requireMatch(task.status === 2 && task.loading === false && data.url.length === 1
        && /^https:\/\//.test(data.url[0]), 'successful task identity and output required');
    }

    let human = null;
    if (paidApprovalSubmission || terminalFailure) {
      requireMatch(typeof approval.note === 'string' && approval.note.includes(run.nodeKey)
        && approval.note.includes(run.fingerprint.sha256)
        && Number.isFinite(Date.parse(approval.createdAt))
        && Date.parse(approval.createdAt) <= Date.parse(run.createdAt),
      'exact node and fingerprint paid approval must predate submission');
    } else {
      human = await boundJson('humanConfirmation');
      requireMatch(human.kind === 'human_libtv_interrupted_submission_confirmation_v1'
        && human.actor === 'human' && human.decision === 'confirmed' && human.originalRunId === runId
        && human.nodeKey === run.nodeKey && human.taskId === input.expectedTaskId
        && typeof human.exactQuote === 'string' && human.exactQuote.trim()
        && typeof human.requestQuote === 'string' && human.requestQuote.includes(input.expectedTaskId)
        && Number.isFinite(Date.parse(human.confirmedAt))
        && Date.parse(human.confirmedAt) >= Date.parse(run.createdAt),
      'explicit human task confirmation required');
    }
    if (authorizedReplacement) {
      const replacement = await boundJson('replacementAuthorization');
      requireMatch(replacement.kind === 'human_libtv_stuck_submission_replacement_authorization_v1'
        && replacement.actor === 'human' && replacement.decision === 'approved'
        && replacement.originalRunId === runId && replacement.nodeKey === run.nodeKey
        && replacement.taskId === input.expectedTaskId && replacement.exactQuote === '批准重新生成一次'
        && replacement.maxAdditionalAttempts === 1 && replacement.acceptPossiblePriorCharge === true
        && replacement.automaticRetryAllowed === false
        && Number.isFinite(Date.parse(replacement.authorizedAt))
        && Date.parse(replacement.authorizedAt) >= Date.parse(human.confirmedAt)
        && Number.isFinite(Date.parse(replacement.recordedAt))
        && Date.parse(replacement.recordedAt) >= Date.parse(readback.completedAt),
      'explicit informed one-time replacement authorization required');
    }

    const snapshot = prepared.verification.snapshot;
    const params = data.params;
    requireMatch((terminalFailure ? libTvReadbackModelName(params?.model) : params?.model) === snapshot.model
      && params.modeType === snapshot.modeType,
      'terminal model or mode drift');
    const request = run.fingerprint.generationContract?.request;
    for (const key of ['ratio', 'resolution', 'duration', 'enableSound']) {
      const approvedValue = key === 'enableSound' ? (request?.enableSound ? 'on' : 'off') : request?.[key];
      requireMatch(params.settings?.[key] === snapshot.settings?.[key] && params.settings?.[key] === approvedValue,
        `terminal setting drift: ${key}`);
    }
    requireMatch(params.count === request?.count && params.count === snapshot.settings.count
      && params.advancedSettings?.search_enabled === request?.searchEnabled
      && params.advancedSettings?.autoCompliance === (request?.autoCompliance ? 1 : 0),
    'terminal count or advanced settings drift');

    const images = run.fingerprint.inputMedia?.images;
    requireMatch(Array.isArray(images) && images.length > 0
      && run.fingerprint.inputMedia.videos?.length === 0 && run.fingerprint.inputMedia.audio?.length === 0
      && snapshot.mixedList.length === images.length
      && snapshot.mixedList.every((item, index) => item.mediaType === 'image'
        && item.nodeId === snapshot.imageListOrder[index]), 'only the original image-reference unit is supported');
    const media = [...(params.imageList ?? []), ...(params.videoList ?? []), ...(params.audioList ?? [])];
    requireMatch(media.length === snapshot.mixedList.length
      && media.every((item, index) => item.nodeId === snapshot.mixedList[index].nodeId
        && item.label === snapshot.mixedList[index].label && (params.videoList ?? []).length === 0
        && (params.audioList ?? []).length === 0)
      && isDeepStrictEqual(params.imageListOrder, snapshot.imageListOrder)
      && isDeepStrictEqual(params.mixedListOrder, snapshot.mixedList.map(item => item.nodeId)),
    'terminal media or order drift');

    const promptFile = await inspectArtifactFile(root, run.fingerprint.promptPath);
    requireMatch(promptFile.sha256 === run.fingerprint.promptSha256, 'canonical prompt checksum drift');
    const packageFile = await inspectArtifactFile(root, run.fingerprint.packagePath);
    requireMatch(packageFile.sha256 === run.fingerprint.packageSha256, 'canonical package checksum drift');
    const expectedPrompt = (await readFile(promptFile.path, 'utf8')).replace(/@图(\d+)/g, (match, number) => {
      const item = snapshot.mixedList[Number(number) - 1];
      requireMatch(Boolean(item?.nodeId), `unresolved prompt media: ${match}`);
      return `{{Node ${item.nodeId}}}`;
    });
    const transportTrimmedPrompt = expectedPrompt.endsWith('\n') ? expectedPrompt.slice(0, -1) : null;
    requireMatch(params.prompt === expectedPrompt || params.prompt === transportTrimmedPrompt,
      'terminal prompt drift beyond the CLI single-trailing-newline normalization');
    for (const item of images) {
      const file = await inspectArtifactFile(root, item.path);
      requireMatch(file.sha256 === item.sha256, `canonical media checksum drift: ${item.id}`);
    }

    const now = new Date().toISOString();
    const historyPath = `runs/.reconciliation-history/${runId}-${terminalFailure ? 'observed-terminal-failure' : 'interrupted-submission'}.json`;
    const reconciliation = {
      actor: terminalFailure ? 'system' : 'human',
      decision: terminalFailure ? 'verified_observed_terminal_failure'
        : authorizedReplacement ? 'verified_stuck_submission_authorized_replacement' : 'verified_interrupted_submission',
      note: note.trim(), reconciledAt: now,
      inputPath, inputSha256: inputFile.sha256, evidence: bindings,
      nodeKey: run.nodeKey, taskId: input.expectedTaskId,
      paidApprovalRestored: false, newPaidAttempt: false, automaticRetryAllowed: false,
      replacementAuthorizedSeparately: authorizedReplacement || (terminalFailure && run.reconciliation?.replacementAuthorizedSeparately === true),
      oldTaskOutcomeStillUnknown: authorizedReplacement,
      billingAmountVerified: false, refundVerified: false, audiovisualAcceptanceVerified: false
    };
    const recovered = {
      ...run, status: terminalFailure ? 'FAILED' : authorizedReplacement ? 'UNCERTAIN' : 'INTERRUPTED_DOWNLOAD', taskId: input.expectedTaskId,
      ...(terminalFailure ? { terminalFailure: { nodeKey: run.nodeKey, taskId: input.expectedTaskId,
        failureReason: task.failedReason.trim(), status: 3 } } : {}),
      reconciliation, recoveredAt: now, updatedAt: now
    };
    const ledger = await prepareExecutionLedgerAppend(root, {
      type: terminalFailure ? 'generation.failed' : 'generation.submitted', occurredAt: now,
      actor: { kind: 'system', id: null }, segmentId: run.segmentId,
      correlationId: run.id, causationId: run.paidApprovalId,
      idempotencyKey: `${terminalFailure ? 'generation.failed' : 'generation.submitted'}:${run.id}:${input.expectedTaskId}`,
      references: [{ kind: 'generation_run', id: run.id, path: runPath }],
      facts: {
        runId: run.id, approvalId: run.paidApprovalId, taskId: input.expectedTaskId,
        nodeKey: run.nodeKey, fingerprintSha256: run.fingerprint.sha256,
        status: recovered.status, executor: 'libtv', recoveredAfterHumanVerification: !terminalFailure,
        ...(terminalFailure ? { terminalFailureObserved: true } : {})
      }
    });
    await commitJsonTransaction(root, `libtv-${terminalFailure ? 'observed-terminal-failure' : 'interrupted-submission'}-${runId}`, [
      { path: join(root, historyPath), value: { run, owner } },
      { path: join(root, runPath), value: recovered },
      ...(terminalFailure && owner.runId === runId && owner.status === 'ACTIVE' ? [{ path: join(root, ownerPath), value: {
        ...owner, status: 'RELEASED', releasedAt: now, releaseReason: 'verified_observed_terminal_failure',
        reconciliationDecision: reconciliation.decision
      } }] : []),
      ...(authorizedReplacement ? [{ path: join(root, ownerPath), value: {
        ...owner, status: 'RELEASED', releasedAt: now,
        releaseReason: 'explicit_informed_replacement_authorization', oldTaskOutcomeStillUnknown: true
      } }] : []),
      ...ledger.writes
    ]);
    return recovered;
  });
}
