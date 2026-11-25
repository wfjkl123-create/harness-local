import { inspectArtifactFile } from './artifact-file-service.js';
import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { join } from 'node:path';
import { readJson } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';

export async function reconcileCreatedLibTvVideoWithoutTask(root, {
  runId, nodeKey, note, evidencePath, evidenceSha256
}) {
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const runPath = join(root, 'runs', `${runId}.json`);
    const ownerPath = join(root, 'runs', 'libtv-video-owner.json');
    const run = await readJson(runPath);
    const owner = await readJson(ownerPath);
    if (run.kind !== 'libtv_video' || run.status !== 'UNCERTAIN') {
      throw new Error('only an UNCERTAIN LibTV video run can use created-node reconciliation');
    }
    if (run.nodeKey !== nodeKey || typeof run.nodeName !== 'string' || run.nodeName.trim() === '') {
      throw new Error('LibTV video reconciliation node identity does not match the uncertain run');
    }
    if (run.taskId !== null || (run.outputs ?? []).length !== 0) {
      throw new Error('created-node reconciliation requires no taskId and no generated outputs');
    }
    const createCommand = (run.commands ?? []).find(command => command.args?.[0] === 'node' && command.args.includes('create'));
    const runCommand = (run.commands ?? []).find(command => command.args?.[0] === 'node' && command.args.at(-1) === '--run');
    let verifiedPreparedNode = false;
    if (!createCommand && run.preparedNodeKey === nodeKey
      && /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(run.canvasPreparationRunId ?? '')) {
      const prepared = await readJson(join(root, 'runs', `${run.canvasPreparationRunId}.json`));
      verifiedPreparedNode = ['libtv_canvas_preparation', 'libtv_canvas_readback_verification'].includes(prepared.kind)
        && prepared.id === run.canvasPreparationRunId
        && prepared.status === 'READY_FOR_USER_CANVAS_GENERATION'
        && prepared.nodeKey === nodeKey && prepared.nodeName === run.nodeName
        && prepared.projectUuid === run.projectUuid && prepared.segmentId === run.segmentId
        && prepared.paidGenerationTriggered === false
        && prepared.taskId == null && (prepared.outputs ?? []).length === 0
        && /^[a-f0-9]{64}$/.test(run.fingerprint?.sha256 ?? '')
        && prepared.fingerprint?.sha256 === run.fingerprint.sha256
        && Array.isArray(prepared.verification?.diffs) && prepared.verification.diffs.length === 0
        && (run.commands ?? []).filter(command => command.args?.[0] === 'node'
          && command.args.some(arg => arg === '--run' || arg === '-r')).length === 1
        && isDeepStrictEqual(runCommand?.args, ['node', nodeKey, '-p', run.projectUuid, '--run']);
    }
    if ((createCommand?.exitCode !== 0 && !verifiedPreparedNode)
      || runCommand?.exitCode === 0 || !Number.isInteger(runCommand?.exitCode)) {
      throw new Error('created-node reconciliation requires a successful node create and a failed node run command');
    }
    if (owner.status !== 'UNCERTAIN' || owner.runId !== runId) {
      throw new Error('LibTV video reconciliation ownership does not match');
    }
    const approvalPath = join(root, 'reviews', `${encodeURIComponent(run.paidApprovalId)}.json`);
    const approval = await readJson(approvalPath);
    if (approval.kind !== 'paid_generation_approval' || approval.consumedByRunId !== runId || approval.maxPaidAttempts !== 1) {
      throw new Error('LibTV video reconciliation requires the consumed one-attempt paid approval');
    }
    const reconciledAt = new Date().toISOString();
    const reconciled = {
      ...run,
      status: 'RECONCILED_NOT_SUBMITTED',
      reconciliation: {
        actor: 'human',
        decision: 'confirmed_node_created_without_task',
        note: note.trim(),
        evidencePath,
        evidenceSha256,
        nodeKey,
        taskId: null,
        outputCount: 0,
        paidApprovalRestored: false,
        automaticRetryAllowed: false,
        reconciledAt
      },
      updatedAt: reconciledAt
    };
    await commitJsonTransaction(root, `libtv-video-reconcile-${runId}`, [
      { path: runPath, value: reconciled },
      { path: ownerPath, value: { status: 'RELEASED', runId, releasedAt: reconciledAt } }
    ]);
    return reconciled;
  });
}


export async function reconcileExternalManualTaskAfterFailedCli(root, { runId, note, inputPath }) {
  const requireValue = (ok, message) => { if (!ok) throw new Error(message); };
  requireValue(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(runId ?? '') && typeof note === 'string' && note.trim(), 'safe run ID and reconciliation note required');
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const inputFile = await inspectArtifactFile(root, inputPath);
    const input = JSON.parse(await readFile(inputFile.path, 'utf8'));
    requireValue(input.kind === 'external_manual_task_after_failed_cli_v1' && input.originalRunId === runId
      && /^[a-f0-9-]{36}$/i.test(input.nodeKey ?? '') && /^\d+$/.test(input.taskId ?? ''), 'invalid external manual task reconciliation input');
    const bound = {};
    for (const key of ['invocation','terminal','stderr','readback','humanConfirmation']) {
      const binding = input.evidence?.[key];
      const file = await inspectArtifactFile(root, binding?.path);
      requireValue(file.sha256 === binding.sha256, `external manual evidence SHA mismatch: ${key}`);
      bound[key] = { ...binding, bytes: await readFile(file.path, 'utf8') };
    }
    const invocation = JSON.parse(bound.invocation.bytes), readback = JSON.parse(bound.readback.bytes), human = JSON.parse(bound.humanConfirmation.bytes);
    const runPath = join(root,'runs',`${runId}.json`), ownerPath = join(root,'runs','libtv-video-owner.json');
    const run = await readJson(runPath), owner = await readJson(ownerPath);
    requireValue(run.kind === 'libtv_video' && run.status === 'UNCERTAIN' && /^[a-f0-9]{64}$/.test(run.fingerprint?.sha256 ?? '') && run.nodeKey === null && run.taskId === null && (run.outputs ?? []).length === 0,
      'external manual reconciliation requires original uncertain no-task/no-output CLI run');
    requireValue(owner.status === 'UNCERTAIN' && owner.runId === runId, 'external manual reconciliation ownership mismatch');
    const approval = await readJson(join(root,'reviews',`${encodeURIComponent(run.paidApprovalId)}.json`));
    requireValue(approval.kind === 'paid_generation_approval' && approval.actor === 'human' && approval.decision === 'approved'
      && approval.consumedByRunId === runId && approval.maxPaidAttempts === 1 && approval.fingerprint?.sha256 === run.fingerprint?.sha256,
      'external manual reconciliation requires unchanged consumed approval');
    const exactArgs = ['node',input.nodeKey,'-p',run.projectUuid,'--run'];
    requireValue(invocation.kind === 'exact_node_live_invocation_observation_v1' && invocation.actor === 'system'
      && invocation.originalRunId === runId && invocation.paidApprovalId === run.paidApprovalId
      && invocation.fingerprintSha256 === run.fingerprint.sha256 && invocation.nodeKey === input.nodeKey
      && invocation.invocationCount === 1 && invocation.executable === 'libtv' && isDeepStrictEqual(invocation.args,exactArgs)
      && invocation.exitCode === 1 && invocation.status === 'UNKNOWN_OR_FAILED_NO_RETRY'
      && invocation.terminalResultPath === bound.terminal.path, 'exact failed CLI invocation evidence mismatch');
    requireValue(bound.terminal.bytes.trim() === '' && /ECONNRESET/.test(bound.stderr.bytes)
      && /(?:TLS|secure TLS|api\.liblib\.tv)/i.test(bound.stderr.bytes)
      && /runSeedanceComplianceCheckCli/.test(bound.stderr.bytes) && /createThirdAssetCli/.test(bound.stderr.bytes),
      'CLI evidence must show failed compliance transport with no confirmed stdout task');
    const commands = run.commands ?? [];
    requireValue([4,5].includes(commands.length) && commands.slice(0,4).every((c,i) => c.executable === 'libtv'
      && c.args?.[0] === 'upload' && c.args[c.args.indexOf('-p')+1] === run.projectUuid
      && c.args[c.args.indexOf('-t')+1] === (i<3?'image':'video') && c.exitCode === (i<3?0:1))
      && (commands.length === 4 || (commands[4].executable === 'libtv' && commands[4].exitCode === 1 && isDeepStrictEqual(commands[4].args,exactArgs))),
      'original CLI upload side effects/failure sequence mismatch');
    const data = readback.data, task = data?.taskInfo;
    requireValue(readback.nodeKey === input.nodeKey && data?.name === run.nodeName && task?.taskId === input.taskId && task.status === 2
      && task.tracking?.commonParams?.node_uuid === input.nodeKey && task.tracking.commonParams.project_uuid === run.projectUuid
      && Array.isArray(data.url) && data.url.some(url => typeof url === 'string' && /^https?:\/\//.test(url))
      && Number.isFinite(Date.parse(invocation.completedAt)) && Number.isInteger(task.tracking.submittedAtMs)
      && task.tracking.submittedAtMs > Date.parse(invocation.completedAt), 'external successful task identity/timing mismatch');
    requireValue(human.kind === 'external_manual_generation_confirmation_v1' && human.actor === 'human' && human.decision === 'confirmed'
      && human.originalRunId === runId && human.nodeKey === input.nodeKey && human.taskId === input.taskId
      && human.submissionOrigin === 'user_manual_canvas' && typeof human.userStatement === 'string' && human.userStatement.trim(),
      'exact human manual-submission confirmation required');
    const reconciledAt = new Date().toISOString();
    const reconciliation = {actor:'human',decision:'confirmed_external_manual_task_after_failed_cli',note:note.trim(),reconciledAt,
      inputPath,inputSha256:inputFile.sha256,evidence:Object.fromEntries(Object.entries(bound).map(([key,value])=>[key,{path:value.path,sha256:value.sha256}])),
      successfulImageUploadCount:3,failedDepthUploadPreserved:true,paidApprovalRestored:false,automaticRetryAllowed:false,cliTaskConfirmed:false};
    const reconciled = {...run,status:'RECONCILED_EXTERNAL_MANUAL_TASK',reconciliation,
      observedExternalTask:{nodeKey:input.nodeKey,taskId:input.taskId,status:2,submissionOrigin:'user_manual_canvas',attributedToCli:false,
        submittedAtMs:task.tracking.submittedAtMs,outputUrls:data.url,readbackPath:bound.readback.path,readbackSha256:bound.readback.sha256,
        billingModeObserved:task.tracking.commonParams.billing_mode ?? null,billingAmountVerified:false},updatedAt:reconciledAt};
    await commitJsonTransaction(root,`libtv-video-external-manual-reconcile-${runId}`,[{path:runPath,value:reconciled},
      {path:ownerPath,value:{status:'RELEASED',runId,releasedAt:reconciledAt,reconciliationDecision:reconciliation.decision}}]);
    return reconciled;
  });
}

// Reconcile only terminal JSON durably captured by this executor's failed --run.
// This is a system observation, never a human review or permission to retry.
export async function reconcileVerifiedLibTvTerminalFailure(root, { runId, nodeKey, taskId, note }) {
  const requireValue = (ok, message) => { if (!ok) throw new Error(message); };
  requireValue(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(runId ?? '')
    && /^(?:[a-f0-9-]{36}|v-[A-Za-z0-9]{10})$/i.test(nodeKey ?? '') && /^\d+$/.test(taskId ?? '')
    && typeof note === 'string' && note.trim(), 'safe run, node, task IDs and reconciliation note required');
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const runPath = join(root, 'runs', `${runId}.json`), ownerPath = join(root, 'runs', 'libtv-video-owner.json');
    const run = await readJson(runPath), owner = await readJson(ownerPath);
    requireValue(run.id === runId && run.kind === 'libtv_video' && run.status === 'UNCERTAIN'
      && run.nodeKey === nodeKey && run.taskId === null && Array.isArray(run.outputs) && run.outputs.length === 0
      && /^[a-f0-9]{64}$/.test(run.fingerprint?.sha256 ?? ''), 'terminal failure run identity/state mismatch');
    requireValue(owner.status === 'UNCERTAIN' && owner.runId === runId, 'terminal failure ownership mismatch');
    const approval = await readJson(join(root, 'reviews', `${encodeURIComponent(run.paidApprovalId)}.json`));
    requireValue(approval.kind === 'paid_generation_approval' && approval.actor === 'human' && approval.decision === 'approved'
      && approval.consumedByRunId === runId && approval.maxPaidAttempts === 1
      && approval.fingerprint?.sha256 === run.fingerprint.sha256, 'terminal failure consumed approval mismatch');
    const binding = run.cliFailureDiagnostic;
    requireValue(Number.isInteger(binding?.commandIndex) && binding.commandIndex >= 0, 'terminal failure diagnostic binding required');
    const command = run.commands?.[binding.commandIndex];
    requireValue(command?.executable === 'libtv' && command.exitCode === 1
      && isDeepStrictEqual(command.args, ['node', nodeKey, '-p', run.projectUuid, '--run'])
      && run.commands.filter(c => c.args?.includes('--run')).length === 1, 'terminal failure exact single run command mismatch');
    const file = await inspectArtifactFile(root, binding.path);
    requireValue(file.sha256 === binding.sha256, 'terminal failure diagnostic SHA mismatch');
    const diagnostic = JSON.parse(await readFile(file.path, 'utf8'));
    requireValue(diagnostic.kind === 'libtv_cli_failure_diagnostics_v1' && diagnostic.runId === runId
      && diagnostic.fingerprintSha256 === run.fingerprint.sha256 && diagnostic.command === 'node'
      && diagnostic.exitCode === 1 && typeof diagnostic.stdout === 'string', 'terminal failure diagnostic identity mismatch');
    const result = JSON.parse(diagnostic.stdout), task = result.data?.taskInfo;
    requireValue(result.nodeKey === nodeKey && result.nodeType === 'video' && result.taskId === taskId && result.status === 3
      && result.data?.type === 'video' && result.data.name === run.nodeName
      && task?.taskId === taskId && task.status === 3 && task.loading === false && task.progressPercent === 100
      && Array.isArray(result.data.url) && result.data.url.length === 0
      && typeof task.failedReason === 'string' && task.failedReason.trim(), 'terminal failure stdout identity/status/output mismatch');
    const reconciledAt = new Date().toISOString();
    const reconciliation = { actor: 'system', decision: 'verified_terminal_failure', note: note.trim(), reconciledAt,
      evidencePath: binding.path, evidenceSha256: file.sha256, commandIndex: binding.commandIndex,
      paidApprovalRestored: false, automaticRetryAllowed: false, billingAmountVerified: false, refundVerified: false };
    const reconciled = { ...run, status: 'FAILED', taskId,
      terminalFailure: { nodeKey, taskId, failureReason: task.failedReason.trim(), status: 3 },
      reconciliation, updatedAt: reconciledAt };
    await commitJsonTransaction(root, `libtv-video-verified-terminal-${runId}`, [
      { path: runPath, value: reconciled },
      { path: ownerPath, value: { status: 'RELEASED', runId, releasedAt: reconciledAt, reconciliationDecision: reconciliation.decision } }
    ]);
    return reconciled;
  });
}
