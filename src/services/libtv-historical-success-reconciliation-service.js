import { access, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual as equal } from 'node:util';
import { inspectArtifactFile } from './artifact-file-service.js';
import { canonicalLibTvPromptTransport } from './libtv-video-generation-service.js';
import { readJson } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';

const safeId = x => /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(x ?? '');
const check = (x, message) => { if (!x) throw new Error(`historical success reconciliation: ${message}`); };
function validDiagnosticStderr(diagnostic) {
  const { stderr, stderrBytes, redaction } = diagnostic;
  if (typeof stderr !== 'string' || !Number.isSafeInteger(stderrBytes) || stderrBytes < 0) return false;
  if (redaction === 'known secrets plus full credential-bearing lines; max8192characters per stream') {
    // The writer counts RAW bytes before redaction, newline normalization and
    // truncation. Safe-text bytes cannot reconstruct that count (replacement
    // may expand a short line). Original run-bound SHA authenticates this file.
    return stderr.length <= 8192 && (stderrBytes > 0 || stderr === '');
  }
  return redaction == null && stderrBytes === Buffer.byteLength(stderr);
}

// Local terminal bookkeeping only. No runner, network, adoption, restored approval,
// current-node mutation or generated asset registration exists on this path.
export async function reconcileVerifiedHistoricalLibTvSuccess(root, { runId, note, inputPath }) {
  check(safeId(runId) && typeof note === 'string' && note.trim(), 'invalid run or note');
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const inputFile = await inspectArtifactFile(root, inputPath), input = await readJson(inputFile.path);
    check(input.kind === 'libtv_verified_historical_success_v1' && input.runId === runId
      && /^\d+$/.test(input.taskId ?? ''), 'receipt identity mismatch');
    const runPath = join(root, 'runs', `${runId}.json`), ownerPath = join(root, 'runs', 'libtv-video-owner.json');
    const run = await readJson(runPath), owner = await readJson(ownerPath);
    check(run.id === runId && run.kind === 'libtv_video' && run.status === 'UNCERTAIN'
      && run.taskId === null && run.outputs?.length === 0 && run.preparedNodeKey === run.nodeKey
      && /^[a-f0-9-]{36}$/i.test(run.nodeKey ?? ''), 'requires untouched uncertain submitted run');
    check(owner.status === 'UNCERTAIN' && owner.runId === runId, 'owner mismatch');
    check(safeId(run.paidApprovalId) && safeId(run.canvasPreparationRunId), 'unsafe original bindings');
    const invocation = run.commands.filter(c => c.args?.some(a => ['--run', '-r'].includes(a)));
    check(invocation.length === 1 && invocation[0].executable === 'libtv' && invocation[0].exitCode === 1
      && run.commands.at(-1) === invocation[0]
      && equal(invocation[0].args, ['node', run.nodeKey, '-p', run.projectUuid, '--run']), 'requires one original failed invocation');
    const approval = await readJson(join(root, 'reviews', `${encodeURIComponent(run.paidApprovalId)}.json`));
    check(approval.kind === 'paid_generation_approval' && approval.actor === 'human' && approval.decision === 'approved'
      && approval.executor === 'libtv' && approval.maxPaidAttempts === 1 && approval.consumedByRunId === runId
      && approval.preparedNodeKey === run.nodeKey && approval.canvasPreparationRunId === run.canvasPreparationRunId
      && approval.libtvProjectUuid === run.projectUuid && approval.nodeName === run.nodeName
      && approval.segmentId === run.segmentId && equal(approval.fingerprint, run.fingerprint), 'consumed approval mismatch');
    const bound = {}, values = {};
    for (const key of ['diagnostic', 'inflight', 'attempt', 'response', 'prepared', 'creation']) {
      const b = input.evidence?.[key];
      check(b && /^[a-f0-9]{64}$/.test(b.sha256 ?? ''), `missing evidence ${key}`);
      const f = await inspectArtifactFile(root, b.path);
      check(f.sha256 === b.sha256, `evidence SHA mismatch ${key}`);
      bound[key] = { path: b.path, sha256: b.sha256 };
      values[key] = await readJson(f.path);
    }
    const { diagnostic, inflight, attempt, response, prepared, creation } = values;
    check(run.cliFailureDiagnostic?.path === bound.diagnostic.path && run.cliFailureDiagnostic.sha256 === bound.diagnostic.sha256
      && run.cliFailureDiagnostic.commandIndex === run.commands.indexOf(invocation[0])
      && diagnostic.kind === 'libtv_cli_failure_diagnostics_v1' && diagnostic.runId === runId
      && diagnostic.fingerprintSha256 === run.fingerprint.sha256 && diagnostic.command === 'node'
      && diagnostic.exitCode === 1 && diagnostic.stdout === '' && diagnostic.stdoutBytes === 0
      && validDiagnosticStderr(diagnostic), 'original diagnostic mismatch');
    check(bound.prepared.path === `runs/${run.canvasPreparationRunId}.json`
      && prepared.id === run.canvasPreparationRunId && ['libtv_canvas_preparation', 'libtv_canvas_readback_verification'].includes(prepared.kind)
      && prepared.status === 'READY_FOR_USER_CANVAS_GENERATION' && prepared.paidGenerationTriggered === false
      && prepared.taskId == null && (prepared.outputs ?? []).length === 0
      && prepared.projectUuid === run.projectUuid && prepared.nodeKey === run.nodeKey && prepared.nodeName === run.nodeName
      && prepared.segmentId === run.segmentId && equal(prepared.fingerprint, run.fingerprint)
      && equal(prepared.verification?.diffs, []) && equal(approval.preparedNodeBindingEvidence?.snapshot, prepared.verification.snapshot), 'prepared binding mismatch');
    check(safeId(creation.id) && bound.creation.path === `runs/${creation.id}.json`
      && (creation.id === prepared.id || prepared.reusedMediaFromPreparationRunId === creation.id)
      && creation.kind === 'libtv_canvas_preparation' && creation.status === 'READY_FOR_USER_CANVAS_GENERATION'
      && creation.paidGenerationTriggered === false && creation.taskId === null && (creation.outputs ?? []).length === 0
      && creation.nodeKey === run.nodeKey && creation.nodeName === run.nodeName && creation.projectUuid === run.projectUuid
      && equal(creation.fingerprint, run.fingerprint) && equal(creation.verification?.diffs, [])
      && equal(creation.verification.snapshot, prepared.verification.snapshot), 'original creation mismatch');
    const data = inflight.data, params = data?.params, snapshot = prepared.verification.snapshot;
    check(inflight.nodeKey === run.nodeKey && inflight.nodeType === 'video' && inflight.name === run.nodeName
      && data?.name === run.nodeName && data.type === 'video' && data.action === 'video_generate'
      && data.taskInfo?.taskId === input.taskId && data.taskInfo.status === 1 && data.taskInfo.loading === true, 'original inflight task/node mismatch');
    const creates = creation.commands.filter(c => c.args?.[0] === 'node' && c.args.includes('create'));
    check(creates.length === 1 && creates[0].executable === 'libtv' && creates[0].exitCode === 0
      && !creation.commands.some(c => c.args?.includes('--run')), 'creation invocation mismatch');
    let prompt = creates[0].args[creates[0].args.indexOf('--prompt') + 1];
    check(creates[0].args.includes('--prompt') && typeof prompt === 'string', 'original prompt missing');
    for (const m of snapshot.mixedList) prompt = prompt.split(`{{Node "${m.label}"}}`).join(`{{Node ${m.nodeId}}}`);
    check(canonicalLibTvPromptTransport(prompt) === canonicalLibTvPromptTransport(params.prompt), 'inflight prompt drift');
    for (const key of ['model', 'modeType']) check(params[key] === snapshot[key], `inflight ${key} drift`);
    for (const key of ['ratio', 'resolution', 'duration', 'enableSound']) check(params.settings?.[key] === snapshot.settings[key], `inflight setting ${key} drift`);
    const request = run.fingerprint.generationContract.request;
    check(params.count === request.count && params.count === snapshot.settings.count
      && params.advancedSettings.search_enabled === request.searchEnabled
      && params.advancedSettings.autoCompliance === (request.autoCompliance ? 1 : 0), 'inflight generation settings drift');
    const mixed = [...(params.imageList ?? []), ...(params.videoList ?? []), ...(params.audioList ?? [])];
    check(equal(mixed.map(m => ({label: m.label, mediaType: params.imageList.includes(m) ? 'image' : params.audioList.includes(m) ? 'audio' : 'video', nodeId: m.nodeId})), snapshot.mixedList)
      && equal(params.mixedListOrder, mixed.map(m => m.nodeId))
      && equal(params.imageListOrder, params.imageList.map(m => m.nodeId))
      && equal(params.audioListOrder, params.audioList.map(m => m.nodeId)), 'inflight media drift');
    for (const item of Object.values(run.fingerprint.inputMedia).flat()) {
      check((await inspectArtifactFile(root, item.path)).sha256 === item.sha256, 'canonical media hash mismatch');
    }
    for (const [path, expected] of [[run.fingerprint.packagePath, run.fingerprint.packageSha256], [run.fingerprint.promptPath, run.fingerprint.promptSha256]]) {
      check((await inspectArtifactFile(root, path)).sha256 === expected, 'canonical package/prompt hash mismatch');
    }
    check(attempt.taskId === input.taskId && attempt.url === 'https://api.liblib.tv/api/task/generation/progress'
      && attempt.method === 'POST' && typeof attempt.authorization === 'string' && attempt.authorization.trim()
      && attempt.attempts === 1 && attempt.automaticRetry === false && attempt.status === 'RESPONSE_RECEIVED'
      && attempt.httpStatus === 200 && attempt.responseSha256 === bound.response.sha256
      && typeof attempt.responseFile === 'string' && await realpath(attempt.responseFile) === (await inspectArtifactFile(root, bound.response.path)).path
      && Number.isFinite(Date.parse(attempt.startedAt)) && Date.parse(attempt.finishedAt) >= Date.parse(attempt.startedAt), 'authorized single query marker mismatch');
    check(response.code === 0 && response.data?.progresses?.length === 1, 'platform response not exact single success');
    const terminal = response.data.progresses[0];
    check(terminal.taskId === input.taskId && terminal.status === 2 && terminal.progressPercent === 100
      && Number.isFinite(terminal.startTimeMs) && terminal.startTimeMs >= Date.parse(run.createdAt)
      && Number.isFinite(terminal.endTimeMs) && terminal.endTimeMs >= terminal.startTimeMs
      && terminal.endTimeMs <= Date.parse(attempt.finishedAt), 'terminal task/status/time mismatch');
    const videos = JSON.parse(terminal.taskResult).videos;
    check(videos?.length === 1 && typeof videos[0].previewPath === 'string'
      && /^https:\/\/libtv-res\.liblib\.art\/sd-gen-save-img\/genius_playground\/video\/[^/]+\/[a-f0-9]{64}\.mp4$/.test(videos[0].previewPath), 'terminal video result missing');
    const historyPath = join(root, 'runs', '.reconciliation-history', `${runId}-historical-success.json`);
    await access(historyPath).then(() => { throw new Error('historical success snapshot already exists'); }, e => { if (e.code !== 'ENOENT') throw e; });
    const now = new Date().toISOString();
    const reconciled = { ...run, status: 'RECONCILED_TERMINAL_SUCCESS', taskId: input.taskId, updatedAt: now,
      reconciliation: { actor: 'system', decision: 'verified_historical_success_bookkeeping_only', note: note.trim(), reconciledAt: now,
        inputPath, inputSha256: inputFile.sha256, evidence: bound, nodeKey: run.nodeKey, taskId: input.taskId,
        terminalStatus: 2, progressPercent: 100, startTimeMs: terminal.startTimeMs, endTimeMs: terminal.endTimeMs,
        resultFilename: videos[0].previewPath.split('/').at(-1), adopted: false, audiovisualAcceptance: false,
        paidApprovalRestored: false, automaticRetryAllowed: false, billingVerified: false } };
    await commitJsonTransaction(root, `libtv-historical-success-${runId}`, [
      { path: historyPath, value: { run, owner } }, { path: runPath, value: reconciled },
      { path: ownerPath, value: { status: 'RELEASED', runId, releasedAt: now } }
    ]);
    return reconciled;
  });
}
