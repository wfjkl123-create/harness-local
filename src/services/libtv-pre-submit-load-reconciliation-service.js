import { access, readFile, realpath, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { inspectArtifactFile } from './artifact-file-service.js';
import { readJson } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';

// One audited initial-load failure, separate from material-registration or
// validation failures. No arbitrary network error or confirmation flag matches.
const PROFILE = Object.freeze({
  runId: 'libtv-video-cfde7cd0-ebe5-4f86-85d6-0d3977d84563',
  nodeKey: 'v-K8ewanqqRt',
  runSha: 'f74f848c5fe027d58acaf682525e0d8ef31e9a44aed0e0e06abdb857df408635',
  binarySha: '9ef5e5d1a9958922db93e4e4fc90b5e141ec47f56baf409334351eaec8463b67',
  diagnosticSha: 'd219936ff7b56b3a91f7ee84cad6260f6b793b6076afff695f5681c52c7a4996',
  stderrSha: 'daaee3bde80af56b61d5ed896975f53be90b667ea65f1e02f30c7a574c22d3cb',
  reviewSha: '25dcb87ce5d75bdc9f03d3c4edfb3ea66e232d9e73b8001dca9ea51e90dbd09f',
  sourceSha: Object.freeze({
    requestJson: '28bc43416f1caf963452709787123ac07f1fcd633e1a1537e3d32c527e762c97',
    getProjectDetail: '40845e8959ecee595017b457471f2f0704930f0edc11e464e4fce95eb2fb8acf',
    getCanvasDetail: '394907f9615d578154524eee31f35c3920cc8553e56043ab8cbc139325acfce5',
    failEnvelope: '27305a01025c9b0a47a5a9be42821bc36a8f18c79dd7e512deb11fd92041036f',
    printApiError: 'eda556303f7b4baf0dc7c74ec7347e5f438e7f55435a2627151b2a4003b8db70',
    formatApiErrorTraceSuffix: 'fa4e9e1a19fa017d264560b41957fcc4a793d9e1966f2fc8b918a58f468ec43b',
    refetchCanvasAndRunNode: 'f9a1a6d7ce2ebfbfb5a702d0426cbe8b730ac094050e1b4628205fc62545de2f',
    executeNodeDefaultSubcommand: 'f1159a2c0a888c8ccbdaa803c4422206ad4ca9c07520c1604148546d388a499e',
    libtvRequest: '8870b4083cca0d6b0e8823600b86840bf8c4ea2935e43a88f02e38fd8d33cf5d',
    printRunNodeFailure: '983897263284a1a23064f99fdb2bd17f8ddc9317d7d83458fe89905c9db9979d',
    executeCanvasNodeRunFromDetail: 'd9d2023b3687cdf8f0802d03c3d0d9b86ad2115751f3e327cb676f1d9ba8dcef',
    runGenerationNode: '4bbb1ddae65f6eb3b6e69d18444b6a2efd0e3485382eebebfa42b410ec2008f0',
    generationCreatePath: 'a56688165407dcf5f7db1ffbeaf1d909882b8892f9045bf4968b59c4efde4e36',
    videoHandlerConfig: 'fa0f01b8fa8ae2c5d89dec0f790f8fbbbe42a387713ff1e633491e144ad7b0ba',
    canvasNodeRunHandlers: '118e80507b67e609315908f3484ee74f4f66f80dc014691cd4e129359dec9cf2',
    runNode8: 'ee204d4b900948d8dca292ee57600570cf9abc7fe0984df2339faffa7b942bb9'
  })
});
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const requireValue = (value, message) => { if (!value) throw new Error(`pre-submit load reconciliation: ${message}`); };
const safeId = value => /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value ?? '');

async function readVerifiedBinary(path) {
  const actual = await realpath(path), metadata = await stat(actual);
  requireValue(metadata.isFile(), 'official CLI binary must be a file');
  const bytes = await readFile(actual);
  requireValue(hash(bytes) === PROFILE.binarySha, 'official CLI binary is not the audited version');
  return { actual, bytes, sha256: hash(bytes), mtimeMs: metadata.mtimeMs, ctimeMs: metadata.ctimeMs };
}

export async function verifyPreSubmitLoadEvidence(root, { input, run, runBytes, binary }) {
  requireValue(run.id === PROFILE.runId && run.nodeKey === PROFILE.nodeKey && hash(runBytes) === PROFILE.runSha,
    'original exact run bytes mismatch');
  const bound = {};
  for (const key of ['diagnostic', 'independentReview', ...Object.keys(PROFILE.sourceSha)]) {
    const binding = input.evidence?.[key];
    requireValue(binding && /^[a-f0-9]{64}$/.test(binding.sha256 ?? ''), `missing evidence: ${key}`);
    const file = await inspectArtifactFile(root, binding.path);
    requireValue(file.sha256 === binding.sha256, `evidence SHA mismatch: ${key}`);
    bound[key] = { path: binding.path, sha256: file.sha256, bytes: await readFile(file.path) };
  }
  const diagnostic = JSON.parse(bound.diagnostic.bytes);
  requireValue(bound.diagnostic.sha256 === PROFILE.diagnosticSha
    && bound.diagnostic.path === `runs/.libtv-diagnostics/${run.id}/cli-failure-19.json`
    && run.cliFailureDiagnostic?.path === bound.diagnostic.path
    && run.cliFailureDiagnostic.sha256 === bound.diagnostic.sha256 && run.cliFailureDiagnostic.commandIndex === 18
    && diagnostic.kind === 'libtv_cli_failure_diagnostics_v1' && diagnostic.runId === run.id
    && diagnostic.fingerprintSha256 === run.fingerprint.sha256 && diagnostic.command === 'node'
    && diagnostic.exitCode === 1 && diagnostic.stdout === '' && diagnostic.stdoutBytes === 0
    && hash(diagnostic.stderr) === PROFILE.stderrSha && diagnostic.stderrBytes === 1062
    && Buffer.byteLength(diagnostic.stderr) === 1062, 'original exact load diagnostic mismatch');
  requireValue(binary.sha256 === PROFILE.binarySha && binary.bytes instanceof Uint8Array
    && Number.isFinite(binary.mtimeMs) && Number.isFinite(binary.ctimeMs)
    && binary.mtimeMs <= Date.parse(run.createdAt) && binary.ctimeMs <= Date.parse(run.createdAt),
    'audited binary provenance mismatch');
  const binaryBytes = Buffer.from(binary.bytes);
  for (const [key, expectedSha] of Object.entries(PROFILE.sourceSha)) {
    requireValue(bound[key].sha256 === expectedSha && binaryBytes.includes(bound[key].bytes), `audited binary/source mismatch: ${key}`);
  }
  requireValue(bound.independentReview.sha256 === PROFILE.reviewSha, 'original independent review SHA mismatch');
  const review = JSON.parse(bound.independentReview.bytes);
  requireValue(review.kind === 'official_cli_initial_canvas_load_failure_independent_review_v1'
    && review.verdict === 'PASS_STRICTLY_BEFORE_TASK_CREATION_FOR_AUDITED_BINARY_BRANCH'
    && review.run?.id === run.id && review.run.path === `runs/${run.id}.json` && review.run.sha256 === hash(runBytes)
    && review.run.nodeKey === run.nodeKey && review.run.fingerprintSha256 === run.fingerprint.sha256
    && review.diagnostic?.path === bound.diagnostic.path && review.diagnostic.sha256 === PROFILE.diagnosticSha
    && review.diagnostic.stderrSha256 === PROFILE.stderrSha && review.diagnostic.stdoutBytes === 0
    && review.binary?.sha256 === PROFILE.binarySha && review.binary.predatesInvocation === true,
    'independent run/diagnostic/binary binding mismatch');
  for (const [key, expectedSha] of Object.entries(PROFILE.sourceSha)) {
    const source = review.sourceBindings?.[key];
    requireValue(source?.sha256 === expectedSha && source.bytes === bound[key].bytes.length
      && (source.excerpt === undefined || hash(source.excerpt) === expectedSha), `independent source binding mismatch: ${key}`);
  }
  const controls = review.offlineControls;
  requireValue(Array.isArray(controls) && controls.length === 2, 'load control count mismatch');
  for (const [index, expected] of [
    { mode: 'load_failure', downstreamExecuteCalls: 0, downstreamNodeResolutionCalls: 0, exitCode: 1 },
    { mode: 'load_success_positive_control', downstreamExecuteCalls: 1, downstreamNodeResolutionCalls: 1, exitCode: 0 }
  ].entries()) {
    const control = controls[index];
    requireValue(Object.entries(expected).every(([key, value]) => control?.[key] === value)
      && control.updateCommandCalls === 0 && control.realNetworkCalls === 0 && control.realGenerationRuns === 0
      && isDeepStrictEqual(control.simulatedRequests, [{ url: `https://api.liblib.tv/api/canvas/project/detail?uuid=${run.projectUuid}`, method: 'GET' }])
      && (index === 0 ? control.errors?.at(-1) === '拉取画布失败 [-1]: request fail' : isDeepStrictEqual(control.errors, [])),
      `load control ${index} mismatch`);
  }
  return bound;
}

// Dependency injection is limited to isolated offline tests. The CLI supplies
// no replacement verifier, and evidence cannot select another incident profile.
export function createPreSubmitLoadReconciler({ inspectBinary = readVerifiedBinary } = {}) {
  return async function reconcile(root, { runId, nodeKey, note, inputPath }) {
    requireValue(runId === PROFILE.runId && nodeKey === PROFILE.nodeKey, 'exact incident identity required');
    requireValue(typeof note === 'string' && note.trim(), 'reconciliation note required');
    return withProjectLock(root, async () => {
      await recoverJsonTransactions(root);
      const inputFile = await inspectArtifactFile(root, inputPath), input = await readJson(inputFile.path);
      requireValue(input.kind === 'libtv_verified_pre_submit_load_failure_v1'
        && input.runId === runId && input.nodeKey === nodeKey, 'input identity mismatch');
      const runPath = join(root, 'runs', `${runId}.json`), ownerPath = join(root, 'runs', 'libtv-video-owner.json');
      const runBytes = await readFile(runPath), run = JSON.parse(runBytes), owner = await readJson(ownerPath);
      requireValue(run.kind === 'libtv_video' && run.id === runId && run.status === 'UNCERTAIN'
        && run.nodeKey === nodeKey && run.preparedNodeKey === nodeKey && run.taskId === null
        && Array.isArray(run.outputs) && run.outputs.length === 0, 'uncertain no-task/no-output run required');
      requireValue(owner.status === 'UNCERTAIN' && owner.runId === runId, 'uncertain owner mismatch');
      const invocations = (run.commands ?? []).filter(c => c.args?.some(a => a === '--run' || a === '-r'));
      requireValue(invocations.length === 1 && invocations[0].executable === 'libtv' && invocations[0].exitCode === 1
        && isDeepStrictEqual(invocations[0].args, ['node', nodeKey, '-p', run.projectUuid, '--run']), 'exact single failed invocation required');
      requireValue(safeId(run.canvasPreparationRunId) && safeId(run.paidApprovalId), 'unsafe run binding');
      const prepared = await readJson(join(root, 'runs', `${run.canvasPreparationRunId}.json`));
      requireValue(['libtv_canvas_preparation', 'libtv_canvas_readback_verification'].includes(prepared.kind)
        && prepared.id === run.canvasPreparationRunId && prepared.status === 'READY_FOR_USER_CANVAS_GENERATION'
        && prepared.nodeKey === nodeKey && prepared.nodeName === run.nodeName && prepared.projectUuid === run.projectUuid
        && prepared.segmentId === run.segmentId && prepared.paidGenerationTriggered === false
        && prepared.taskId == null && (prepared.outputs ?? []).length === 0
        && /^[a-f0-9]{64}$/.test(run.fingerprint?.sha256 ?? '') && isDeepStrictEqual(prepared.fingerprint, run.fingerprint)
        && isDeepStrictEqual(prepared.verification?.diffs, []), 'prepared node/fingerprint mismatch');
      const approval = await readJson(join(root, 'reviews', `${encodeURIComponent(run.paidApprovalId)}.json`));
      requireValue(approval.id === run.paidApprovalId && approval.kind === 'paid_generation_approval' && approval.actor === 'human' && approval.decision === 'approved'
        && approval.executor === 'libtv' && approval.segmentId === run.segmentId
        && approval.libtvProjectUuid === run.projectUuid && approval.nodeName === run.nodeName
        && approval.consumedByRunId === runId && approval.maxPaidAttempts === 1
        && approval.preparedNodeKey === nodeKey && approval.canvasPreparationRunId === run.canvasPreparationRunId
        && isDeepStrictEqual(approval.fingerprint, run.fingerprint), 'consumed exact one-attempt approval mismatch');
      const binary = await inspectBinary(input.binaryPath);
      const bound = await verifyPreSubmitLoadEvidence(root, { input, run, runBytes, binary });
      const archivePath = join(root, 'runs', '.reconciliation-history', `${runId}-pre-submit-load.json`);
      try { await access(archivePath); throw new Error('pre-submit load reconciliation: archive already exists'); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
      const reconciledAt = new Date().toISOString();
      const reconciled = { ...run, status: 'RECONCILED_NOT_SUBMITTED', updatedAt: reconciledAt, reconciliation: {
        actor: 'system', decision: 'verified_pre_submit_load_failure', note: note.trim(), reconciledAt,
        inputPath, inputSha256: inputFile.sha256,
        evidence: Object.fromEntries(Object.entries(bound).map(([key, value]) => [key, { path: value.path, sha256: value.sha256 }])),
        binarySha256: binary.sha256, nodeKey, taskId: null, outputCount: 0,
        paidApprovalRestored: false, automaticRetryAllowed: false, billingVerified: false,
        limits: ['Historical executable hash was not captured at invocation; current audited binary predates the invocation by mtime and ctime.', 'Proof covers only this initial canvas-load failure; separate manual tasks, account billing and future network reliability are not established.']
      } };
      await commitJsonTransaction(root, `libtv-pre-submit-load-reconcile-${runId}`, [
        { path: archivePath, value: { run, owner } },
        { path: runPath, value: reconciled },
        { path: ownerPath, value: { status: 'RELEASED', runId, releasedAt: reconciledAt } }
      ]);
      return reconciled;
    });
  };
}

export const reconcileVerifiedLibTvPreSubmitLoadFailure = createPreSubmitLoadReconciler();
