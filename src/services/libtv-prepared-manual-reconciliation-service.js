// Reconciles evidence without remote operations or restored paid approval.
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { inspectArtifactFile } from './artifact-file-service.js';
import { readJson } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';

const requireValue = (condition, message) => { if (!condition) throw new Error(message); };
const safeId = value => /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value ?? '');

export async function reconcileVerifiedPreparedManualTask(root, { runId, note, inputPath }) {
  requireValue(safeId(runId) && typeof note === 'string' && note.trim(), 'safe run ID and note required');
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const inputFile = await inspectArtifactFile(root, inputPath);
    const input = await readJson(inputFile.path);
    requireValue(input.kind === 'verified_prepared_manual_canvas_success_v1' && input.originalRunId === runId
      && typeof input.expectedTaskId === 'string' && /^\d+$/.test(input.expectedTaskId),
      'prepared manual reconciliation input mismatch');
    const bindings = {};
    const boundJson = async (key, expectedPath) => {
      const binding = input.evidence?.[key];
      if (expectedPath) requireValue(binding?.path === expectedPath, `unexpected evidence path: ${key}`);
      const file = await inspectArtifactFile(root, binding?.path);
      requireValue(file.sha256 === binding.sha256, `evidence checksum mismatch: ${key}`);
      bindings[key] = { path: binding.path, sha256: file.sha256 };
      return JSON.parse(await readFile(file.path, 'utf8'));
    };
    const runPath = `runs/${runId}.json`;
    const run = await boundJson('run', runPath);
    const owner = await boundJson('owner', 'runs/libtv-video-owner.json');
    requireValue(run.id === runId && run.kind === 'libtv_video' && run.status === 'UNCERTAIN'
      && /^(?:[a-f0-9-]{36}|v-[A-Za-z0-9]{10})$/i.test(run.nodeKey ?? '')
      && run.nodeKey === run.preparedNodeKey && run.taskId === null && run.outputs?.length === 0
      && /^[a-f0-9]{64}$/.test(run.fingerprint?.sha256 ?? '') && safeId(run.paidApprovalId)
      && safeId(run.canvasPreparationRunId), 'original uncertain prepared-node run mismatch');
    requireValue(owner.status === 'UNCERTAIN' && owner.runId === runId, 'owner mismatch');
    const approval = await boundJson('approval', `reviews/${encodeURIComponent(run.paidApprovalId)}.json`);
    const prepared = await boundJson('prepared', `runs/${run.canvasPreparationRunId}.json`);
    requireValue(approval.kind === 'paid_generation_approval' && approval.actor === 'human'
      && approval.decision === 'approved' && approval.maxPaidAttempts === 1
      && approval.consumedByRunId === runId && approval.preparedNodeKey === run.nodeKey
      && approval.fingerprint?.sha256 === run.fingerprint.sha256, 'unchanged consumed approval required');
    requireValue(['libtv_canvas_preparation', 'libtv_canvas_readback_verification'].includes(prepared.kind)
      && prepared.id === run.canvasPreparationRunId && prepared.status === 'READY_FOR_USER_CANVAS_GENERATION'
      && prepared.nodeKey === run.nodeKey && prepared.nodeName === run.nodeName
      && prepared.projectUuid === run.projectUuid && prepared.segmentId === run.segmentId
      && prepared.fingerprint?.sha256 === run.fingerprint.sha256 && prepared.paidGenerationTriggered === false
      && prepared.taskId === null && prepared.verification?.diffs?.length === 0, 'verified original preparation required');
    const diagnostic = await boundJson('diagnostic', run.cliFailureDiagnostic?.path);
    requireValue(bindings.diagnostic.sha256 === run.cliFailureDiagnostic.sha256
      && diagnostic.kind === 'libtv_cli_failure_diagnostics_v1' && diagnostic.runId === runId
      && diagnostic.fingerprintSha256 === run.fingerprint.sha256 && diagnostic.exitCode === 1
      && diagnostic.stdout === '' && diagnostic.stdoutBytes === 0
      && diagnostic.failureClassification?.category === 'ASSET_REGISTRATION_NETWORK_FAILURE'
      && diagnostic.failureClassification.contentRejectionConfirmed === false
      && diagnostic.failureClassification.taskCreationConfirmed === false
      && /createThirdAssetCli/.test(diagnostic.stderr) && /runSeedanceComplianceCheckCli/.test(diagnostic.stderr)
      && /Proxy response \(503\) !== 200 when HTTP Tunneling/.test(diagnostic.stderr), 'original proxy registration failure required');
    const invocation = run.commands?.[run.cliFailureDiagnostic.commandIndex];
    const exactArgs = ['node', run.nodeKey, '-p', run.projectUuid, '--run'];
    requireValue(invocation?.executable === 'libtv' && invocation.exitCode === 1
      && isDeepStrictEqual(invocation.args, exactArgs)
      && run.commands.filter(c => c.args?.some(arg => arg === '--run' || arg === '-r')).length === 1,
      'exact single failed invocation required');
    const readback = await boundJson('readback');
    const node = readback.result, data = node?.data, task = data?.taskInfo, tracking = task?.tracking;
    requireValue(readback.kind === 'official_libtv_cli_readback_v1' && readback.executable === 'libtv'
      && readback.exitCode === 0 && readback.paidGenerationTriggered === false
      && isDeepStrictEqual(readback.args, exactArgs.slice(0, -1))
      && node.nodeKey === run.nodeKey && node.nodeType === 'video' && data.name === run.nodeName
      && task?.taskId === input.expectedTaskId && tracking?.originalTaskId === input.expectedTaskId
      && task.status === 2 && task.loading === false
      && tracking?.commonParams?.node_uuid === run.nodeKey && tracking.commonParams.project_uuid === run.projectUuid
      && tracking.commonParams.canvas_uuid === run.projectUuid
      && tracking.commonParams.entry_source === 'canvas'
      && Number.isInteger(tracking.submittedAtMs) && Number.isFinite(Date.parse(diagnostic.capturedAt))
      && Number.isFinite(Date.parse(readback.completedAt))
      && tracking.submittedAtMs > Date.parse(diagnostic.capturedAt)
      && tracking.submittedAtMs <= Date.parse(readback.completedAt)
      && Array.isArray(data.url) && data.url.length > 0
      && data.url.every(url => typeof url === 'string' && /^https:\/\/libtv-res\.liblib\.art\//.test(url)),
      'later successful task identity, timing and official readback required');
    const human = await boundJson('userStatement');
    requireValue(human.kind === 'recorded_user_manual_canvas_statement_v1' && human.recordedBy === 'assistant'
      && human.sourceType === 'current_user_message' && human.nodeKey === run.nodeKey
      && human.submissionOrigin === 'user_manual_canvas'
      && human.exactQuote === `另外，旧节点 ${run.nodeKey} 那次任务，是我在画布上手动点的生成（发这句前请先确认属实）。`
      && human.platformIndependentlyIdentifiesClicker === false, 'explicit user statement with provenance required');
    const at = new Date().toISOString();
    const reconciliation = { actor: 'system', decision: 'verified_prepared_node_later_manual_success',
      note: note.trim(), reconciledAt: at, inputPath, inputSha256: inputFile.sha256, evidence: bindings,
      paidApprovalRestored: false, automaticRetryAllowed: false, cliTaskConfirmed: false,
      manualOriginBasis: 'explicit_user_statement_plus_later_success', platformIndependentlyIdentifiesClicker: false };
    const reconciled = { ...run, status: 'RECONCILED_EXTERNAL_MANUAL_TASK', reconciliation,
      observedExternalTask: { nodeKey: run.nodeKey, taskId: task.taskId, status: 2,
        submissionOrigin: 'user_manual_canvas', attributedToCli: false, submittedAtMs: tracking.submittedAtMs,
        outputUrls: data.url, audiovisualAcceptanceVerified: false, billingAmountVerified: false }, updatedAt: at };
    const evidencePath = `evidence/reconciliations/${runId}-prepared-manual-success.json`;
    await commitJsonTransaction(root, `prepared-manual-success-${runId}`, [
      { path: join(root, evidencePath), value: { kind: 'prepared_manual_reconciliation_audit_v1',
        originalRun: run, originalOwner: owner, reconciliation, observedExternalTask: reconciled.observedExternalTask } },
      { path: join(root, runPath), value: reconciled },
      { path: join(root, 'runs/libtv-video-owner.json'), value: { status: 'RELEASED', runId, releasedAt: at,
        reconciliationDecision: reconciliation.decision, evidencePath } }
    ]);
    return reconciled;
  });
}
