import { isDeepStrictEqual } from 'node:util';
import { join } from 'node:path';
import { readJson } from '../storage/json-store.js';
import { sha256File } from '../storage/checksum.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';
import { resolveProjectInput } from '../commands/project-input.js';
import { prepareExecutionLedgerAppend } from './execution-ledger-service.js';

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const SHA = /^[a-f0-9]{64}$/;
function requireMatch(condition, message) {
  if (!condition) throw new Error(`exact-node recovery: ${message}`);
}
async function evidence(root, binding) {
  requireMatch(binding && SHA.test(binding.sha256), 'evidence SHA is required');
  const path = resolveProjectInput(root, binding.path);
  requireMatch(await sha256File(path) === binding.sha256, 'evidence checksum mismatch');
  return readJson(path);
}

// Adopts already-completed CLI evidence only. No runner, submission, new claim,
// restored approval or network operation is available through this service.
export async function recoverExactLibTvNodeResult(root, { runId, receipt }) {
  requireMatch(SAFE_ID.test(runId), 'unsafe run ID');
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const runPath = join(root, 'runs', `${runId}.json`);
    const run = await readJson(runPath);
    const ownerPath = join(root, 'runs', 'libtv-video-owner.json');
    const owner = await readJson(ownerPath);
    requireMatch(run.kind === 'libtv_video' && run.status === 'UNCERTAIN', 'requires original UNCERTAIN video run');
    requireMatch(owner.runId === runId && owner.status === 'UNCERTAIN', 'owner mismatch');
    requireMatch(run.taskId === null && (run.outputs ?? []).length === 0, 'original run already has task or outputs');
    requireMatch(!(run.commands ?? []).some(c => c.args?.includes('--run')), 'original executor already invoked generation');
    const creates = (run.commands ?? []).filter(c => c.args?.[0] === 'node' && c.args.includes('create'));
    const transport = run.commands ?? [];
    const failedBeforeCreate = creates.length === 0 && transport.length > 0
      && transport.every((c, i) => c.executable === 'libtv' && c.args?.[0] === 'upload'
        && c.exitCode === (i === transport.length - 1 ? 1 : 0));
    requireMatch(run.nodeKey === null && ((creates.length === 1 && creates[0].exitCode === 1)
      || failedBeforeCreate), 'requires failed duplicate create or upload-only failure without submitted task');
    const approval = await readJson(join(root, 'reviews', `${encodeURIComponent(run.paidApprovalId)}.json`));
    requireMatch(approval.kind === 'paid_generation_approval' && approval.maxPaidAttempts === 1
      && approval.consumedByRunId === runId && approval.actor === 'human' && approval.decision === 'approved'
      && approval.executor === 'libtv' && approval.libtvProjectUuid === run.projectUuid && approval.nodeName === run.nodeName
      && isDeepStrictEqual(approval.fingerprint, run.fingerprint), 'requires consumed original one-attempt approval');
    const prepared = await evidence(root, receipt.preparedEvidence);
    const invocation = await evidence(root, receipt.invocationEvidence);
    const terminal = await evidence(root, receipt.terminalEvidence);
    const ready = prepared.run;
    requireMatch(ready?.kind === 'libtv_canvas_preparation', 'prepared run kind mismatch');
    requireMatch(ready.status === 'READY_FOR_USER_CANVAS_GENERATION' && ready.paidGenerationTriggered === false
      && Array.isArray(ready.verification?.diffs) && ready.verification.diffs.length === 0, 'prepared node was not verified ready');
    const nodeKey = ready.nodeKey;
    requireMatch(/^[a-f0-9-]{36}$/i.test(nodeKey ?? ''), 'invalid prepared node identity');
    requireMatch(prepared.projectUuid === run.projectUuid && prepared.nodeName === run.nodeName
      && ready.projectUuid === run.projectUuid && ready.nodeName === run.nodeName
      && prepared.fingerprint?.sha256 === run.fingerprint.sha256
      && ready.fingerprint?.sha256 === run.fingerprint.sha256
      && isDeepStrictEqual(prepared.fingerprint, run.fingerprint) && isDeepStrictEqual(ready.fingerprint, run.fingerprint), 'prepared node fingerprint/project/name mismatch');
    requireMatch(invocation.kind === 'exact_node_live_invocation_observation_v1' && invocation.actor === 'system'
      && invocation.originalRunId === runId && invocation.paidApprovalId === run.paidApprovalId
      && invocation.fingerprintSha256 === run.fingerprint.sha256 && invocation.nodeKey === nodeKey
      && invocation.invocationCount === 1 && invocation.executable === 'libtv' && invocation.exitCode === 0
      && invocation.status === 'CLI_TERMINAL_SUCCESS', 'single completed invocation evidence mismatch');
    const allowedArgs = [
      ['node', nodeKey, '-p', run.projectUuid, '--run'],
      ['node', '-p', run.projectUuid, nodeKey, '--run']
    ];
    requireMatch(allowedArgs.some(args => JSON.stringify(args) === JSON.stringify(invocation.args)), 'invocation command mismatch');
    requireMatch(invocation.terminalResultPath === receipt.terminalEvidence.path, 'invocation terminal path mismatch');
    requireMatch(terminal.nodeKey === nodeKey && terminal.nodeType === 'video' && /^\d+$/.test(terminal.taskId ?? ''), 'terminal node/type/task mismatch');
    requireMatch(terminal.status === 2 && terminal.data?.taskInfo?.status === 2
      && terminal.data.taskInfo.taskId === terminal.taskId, 'terminal is not confirmed success');
    requireMatch(terminal.data.name === run.nodeName && terminal.data.type === 'video'
      && terminal.data.action === 'video_generate' && Array.isArray(terminal.data.url)
      && terminal.data.url.length === 1 && /^https:\/\//.test(terminal.data.url[0]), 'terminal output identity/URL missing');
    const snapshot = ready.verification.snapshot;
    const params = terminal.data.params;
    for (const key of ['model', 'modeType']) requireMatch(params?.[key] === snapshot?.[key], `terminal ${key} drift`);
    for (const key of ['ratio', 'resolution', 'duration', 'enableSound']) {
      requireMatch(params.settings?.[key] === snapshot.settings?.[key], `terminal setting ${key} drift`);
    }
    const request = run.fingerprint.generationContract?.request;
    requireMatch(params.count === snapshot.settings.count && params.count === request?.count, 'terminal count drift');
    requireMatch(params.advancedSettings?.search_enabled === request?.searchEnabled
      && params.advancedSettings?.autoCompliance === (request?.autoCompliance ? 1 : 0), 'terminal advanced setting drift');
    const expectedPrompt = prepared.canvasPrompt.replace(/\{\{Node "([^"]+)"\}\}/g, (_, label) => {
      const item = snapshot.mixedList.find(media => media.label === label);
      requireMatch(Boolean(item?.nodeId), 'unresolved prepared prompt media');
      return `{{Node ${item.nodeId}}}`;
    });
    requireMatch(params.prompt === expectedPrompt, 'terminal prompt drift');
    const media = [...(params.imageList ?? []), ...(params.videoList ?? []), ...(params.audioList ?? [])];
    requireMatch(media.length === snapshot.mixedList.length
      && media.every((item, i) => item.nodeId === snapshot.mixedList[i].nodeId), 'terminal media drift');
    for (const [orderKey, expected] of [
      ['mixedListOrder', snapshot.mixedList.map(item => item.nodeId)],
      ['imageListOrder', (params.imageList ?? []).map(item => item.nodeId)]
    ]) {
      requireMatch(Array.isArray(params[orderKey]) && isDeepStrictEqual(params[orderKey], expected), `terminal ${orderKey} drift`);
    }
    for (const item of Object.values(run.fingerprint.inputMedia ?? {}).flat()) {
      requireMatch(await sha256File(resolveProjectInput(root, item.path)) === item.sha256, 'canonical input checksum drift');
    }
    const now = new Date().toISOString();
    const snapshotPath = join(root, 'runs', `${runId}.before-exact-node-recovery.json`);
    const recovered = {
      ...run, status: 'INTERRUPTED_DOWNLOAD', nodeKey, taskId: terminal.taskId,
      commands: [...run.commands, { executable: 'libtv', args: invocation.args, exitCode: 0 }],
      generatedAt: now, updatedAt: now,
      recovery: { actor: 'system', decision: 'adopt_same_approved_exact_node_terminal', evidence: receipt,
        originalRunSnapshotPath: `runs/${runId}.before-exact-node-recovery.json`,
        paidApprovalRestored: false, newPaidAttempt: false, automaticRetryAllowed: false, recoveredAt: now }
    };
    const ledger = await prepareExecutionLedgerAppend(root, {
      type: 'generation.submitted', occurredAt: now, actor: { kind: 'system', id: null }, segmentId: run.segmentId,
      correlationId: runId, causationId: run.paidApprovalId,
      idempotencyKey: `generation.submitted:${runId}:${terminal.taskId}`,
      references: [{ kind: 'generation_run', id: runId, path: `runs/${runId}.json` }],
      facts: { runId, approvalId: run.paidApprovalId, taskId: terminal.taskId, nodeKey,
        fingerprintSha256: run.fingerprint.sha256, status: recovered.status, executor: 'libtv' }
    });
    await commitJsonTransaction(root, `libtv-exact-node-recovery-${runId}`, [
      { path: snapshotPath, value: run }, { path: runPath, value: recovered }, ...ledger.writes
    ]);
    return recovered;
  });
}
