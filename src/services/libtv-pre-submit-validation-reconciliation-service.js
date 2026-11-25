import { readFile, stat, realpath } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { inspectArtifactFile } from './artifact-file-service.js';
import { readJson } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';

const BINARY_SHA = '1abc924df7fb3d3428b890909c78241749136797d3c046c0b810653e9fbf6fdd';
const SOURCE_SHA = Object.freeze({
  source: '1d688556e5beba640d58fccb958d381dcc7f053f59232b11994f6a855bfe6664',
  complianceSource: '300e5960f40de4a201e6dfc4c8b86babb933834c061aeb36af5f24af11390648',
  thirdAssetSource: 'eb133ec4716763846c110b86b66732baa95bc43cc7cccd0b9950b392bc16884f',
  pollSource: '953d456e5cb2abe1d4cc3ac531006bd67192a8feee2598935ba17a5675418709',
  createSource: '7a4abf6fe1e8b341a78033a6180864e0fca4c1248ca5b7b1dcc0efb6a4cd7fbb'
});
const ERROR = '您有图片/视频/音频未通过Seedance2.0的合规检测，请前往素材库完成合规资产录入后再使用';
const STDERR = `校验失败:\n  - ${ERROR}\n`;
// One independently audited material-registration TLS failure, never arbitrary
// network stderr or a suffix-only match. Unknown variants remain UNCERTAIN.
const AUDITED_REGISTRATION_TLS_STDERR_SHA = '22a0499d3a8e36d150ca59113a7e852c7b4cda7770eaa0c2d19965165a93d87f';
function isAuditedValidationStderr(stderr) {
  if (stderr === STDERR) return true;
  if (typeof stderr !== 'string' || hash(stderr) !== AUDITED_REGISTRATION_TLS_STDERR_SHA
    || Buffer.byteLength(stderr) !== 2665 || !stderr.endsWith(STDERR)
    || stderr.split(STDERR).length !== 2) return false;
  const prefix = stderr.slice(0, -STDERR.length);
  return prefix.split('API Request Error: TypeError: fetch failed').length === 3
    && prefix.split('at async createThirdAssetCli ').length === 3
    && prefix.split('at async runSeedanceComplianceCheckCli ').length === 3
    && prefix.split('Client network socket disconnected before secure TLS connection was established').length === 3
    && prefix.split("code: 'ECONNRESET'").length === 3
    && !prefix.includes('createGenerationTaskCli');
}

// CLI 1.2.0 is a separate, byte-pinned incident profile. It does not make
// arbitrary transport failures reconcilable or turn a registration check into
// proof about account billing. Older audited invocations retain their profile.
const CURRENT_PROFILE = Object.freeze({
  binarySha: '9ef5e5d1a9958922db93e4e4fc90b5e141ec47f56baf409334351eaec8463b67',
  runId: 'libtv-video-30ff2969-75af-4421-a94c-1f09d62c985d',
  nodeKey: 'v-OGYJIpCFbY',
  stderrSha: 'a5e7647073772767c84d4a398dafa0785b2b20b9f3f51f85c3af53fb0bbbc57c',
  sourceSha: {
    source: '4bbb1ddae65f6eb3b6e69d18444b6a2efd0e3485382eebebfa42b410ec2008f0',
    complianceSource: 'c621ea9b6d1d34a8e7957465c7ba6f530a2309bd8d30fc75a49e0b107827e62c',
    thirdAssetSource: '152fedfbb64fb9d1bcc5fe47047bd3bbea2b0f3b2ae86c25efffd2afda4b4915',
    pollSource: 'beaaacf29fd356b6c5b0aa666529048ff08b8ef5a847d06d98132aadafebbe27',
    createSource: '89be57a5355800664757910d2b498e33ac56161331fafc4949e657967d913aec',
    checkSource: '1db067265bb44cddbab504c8adb004f27593cb5093e8009b37d8b1a53d696e6e',
    callerSource: 'd9d2023b3687cdf8f0802d03c3d0d9b86ad2115751f3e327cb676f1d9ba8dcef',
    transportSource: '28bc43416f1caf963452709787123ac07f1fcd633e1a1537e3d32c527e762c97'
  },
  errors: [
    '您有图片未通过Seedance的合规检测，若为真人图片，请前往角色库进行真人资产录入后再使用',
    '未通过合规的节点：i1-3f271f223c（i-ZzwtVNe08K）、i2-3f271f223c（i-8aMFC8MzCM）'
  ]
});

// A separate exact invocation of the same audited CLI: registration of the
// fourth G03 image failed before task creation. This is not a network-error
// wildcard and does not establish whether any account billing occurred.
const G03_REGISTRATION_PROFILE = Object.freeze({
  ...CURRENT_PROFILE,
  runId: 'libtv-video-a1c71b52-af62-4db7-ae81-806690eb450a',
  nodeKey: 'v-V1zRsw7lEe',
  stderrSha: 'e55368313dbff2f871463b6176f1e0a27cbdb3484863c6f996bda4eaa40194a9',
  errors: [
    CURRENT_PROFILE.errors[0],
    '未通过合规的节点：i4-84af12c2fa（i-lvbGwsDmgt）'
  ]
});

// Airport's exact three-image registration failure is independently bound to
// its original run and stderr bytes. Other network failures remain uncertain.
const AIRPORT_REGISTRATION_PROFILE = Object.freeze({
  ...CURRENT_PROFILE,
  runId: 'libtv-video-037d307b-e5c1-4ffc-9702-686c9ec8a72a',
  nodeKey: 'v-K8ewanqqRt',
  stderrSha: '440d7650ca60f8ca3c108e30c07a15ab72ce9058fc42058cd9cbb48a4c56cf5e',
  errors: [
    CURRENT_PROFILE.errors[0],
    '未通过合规的节点：i3-e88b3718f1（i-ETmLD0heqD）、i5-e88b3718f1（i-3YOPmkEaCs）、i7-e88b3718f1（i-KWxDqKEHQU）'
  ]
});

// The later airport attempt also lost the compliance polling connection. Its
// exact validate exit is audited separately; no other run, stderr or task is
// accepted, and the single-attempt approval remains consumed.
const AIRPORT_POLL_RESET_PROFILE = Object.freeze({
  ...CURRENT_PROFILE,
  runId: 'libtv-video-adb7f27c-efe9-4eba-bba3-4f46cf37a8ac',
  nodeKey: 'v-Xd9VYpcOZG',
  stderrSha: '29abdd6c07fc8e14b477d561b6c6977a32724406f6c2dafb1a3eb6dbc706bf85',
  errors: [
    CURRENT_PROFILE.errors[0],
    '未通过合规的节点：i3-884a5febde（i-TVZnwTU86t）、i5-884a5febde（i-lRTqxbu0Ra）、i7-884a5febde（i-UYTGNSakyX）、i1-884a5febde（i-REMWIv6987）、i2-884a5febde（i-ZBzw0BLP8m）、i4-884a5febde（i-2N4sBxEEhS）、i6-884a5febde（i-A6rgkoS8UA）、i8-884a5febde（i-bEQjSq4oiy）'
  ]
});

// Fresh airport attempt: six registration resets and an exact validate exit.
// Bind this invocation independently of the earlier polling-reset incident.
const AIRPORT_SIX_REGISTRATION_RESET_PROFILE = Object.freeze({
  ...CURRENT_PROFILE,
  runId: 'libtv-video-21afc587-50dc-473b-a197-6a19a53938b6',
  nodeKey: 'v-Xd9VYpcOZG',
  stderrSha: 'fce7060f82884167902827c4a4b78f9d3dc958036d3bb704c76ee2f7e1d95bc3',
  errors: [
    CURRENT_PROFILE.errors[0],
    '未通过合规的节点：i2-884a5febde（i-ZBzw0BLP8m）、i3-884a5febde（i-TVZnwTU86t）、i4-884a5febde（i-2N4sBxEEhS）、i5-884a5febde（i-lRTqxbu0Ra）、i7-884a5febde（i-UYTGNSakyX）、i8-884a5febde（i-bEQjSq4oiy）'
  ]
});

// G05's exact compliance-poll reset was audited separately. Only this original
// invocation and stderr are accepted; its consumed approval is never restored.
const G05_POLL_RESET_PROFILE = Object.freeze({
  ...CURRENT_PROFILE,
  runId: 'libtv-video-cdb414c9-1748-4200-8d42-c58eb583136f',
  nodeKey: 'v-jdBbWL6fNe',
  stderrSha: '1021f1025adac3b2ffbd776637c6217a2bd40bcf33d9539837ec5d20143188a7',
  errors: [
    CURRENT_PROFILE.errors[0],
    '未通过合规的节点：i1-1afd4d9598（i-izmgr1xE0b）、i2-1afd4d9598（i-slScDGhn7R）'
  ]
});

// G06's original three-image registration/check reset is independently audited.
// Pin the exact invocation and diagnostic; no other network failure is released.
const G06_REGISTRATION_CHECK_RESET_PROFILE = Object.freeze({
  ...CURRENT_PROFILE,
  runId: 'libtv-video-066fe4ec-49de-49d7-81e5-0852442476b1',
  nodeKey: 'v-xwk3WpGpTv',
  stderrSha: '95b554148f040737fd1426e6e80a01c4bdb8fca91fef49b596d2fe25d13b7f8f',
  errors: [
    CURRENT_PROFILE.errors[0],
    '未通过合规的节点：i2-1615af10ad（i-vyjuKOs5qY）、i1-1615af10ad（i-V0J4Xa6K6B）、i3-1615af10ad（i-i3BCoWqDuS）'
  ]
});

function auditedProfile(binarySha, runId, nodeKey) {
  if (binarySha === BINARY_SHA && /^[a-f0-9-]{36}$/i.test(nodeKey)) {
    return { binarySha: BINARY_SHA, sourceSha: SOURCE_SHA, errors: [ERROR], acceptsStderr: isAuditedValidationStderr };
  }
  if (binarySha === CURRENT_PROFILE.binarySha && runId === CURRENT_PROFILE.runId && nodeKey === CURRENT_PROFILE.nodeKey) {
    return { ...CURRENT_PROFILE, acceptsStderr: stderr => typeof stderr === 'string'
      && Buffer.byteLength(stderr) === 1646 && hash(stderr) === CURRENT_PROFILE.stderrSha };
  }
  if (binarySha === G03_REGISTRATION_PROFILE.binarySha && runId === G03_REGISTRATION_PROFILE.runId
    && nodeKey === G03_REGISTRATION_PROFILE.nodeKey) {
    return { ...G03_REGISTRATION_PROFILE, acceptsStderr: stderr => typeof stderr === 'string'
      && Buffer.byteLength(stderr) === 1262 && hash(stderr) === G03_REGISTRATION_PROFILE.stderrSha };
  }
  if (binarySha === AIRPORT_REGISTRATION_PROFILE.binarySha && runId === AIRPORT_REGISTRATION_PROFILE.runId
    && nodeKey === AIRPORT_REGISTRATION_PROFILE.nodeKey) {
    return { ...AIRPORT_REGISTRATION_PROFILE, acceptsStderr: stderr => typeof stderr === 'string'
      && Buffer.byteLength(stderr) === 3446 && hash(stderr) === AIRPORT_REGISTRATION_PROFILE.stderrSha };
  }
  if (binarySha === AIRPORT_POLL_RESET_PROFILE.binarySha && runId === AIRPORT_POLL_RESET_PROFILE.runId
    && nodeKey === AIRPORT_POLL_RESET_PROFILE.nodeKey) {
    return { ...AIRPORT_POLL_RESET_PROFILE, acceptsStderr: stderr => typeof stderr === 'string'
      && Buffer.byteLength(stderr) === 4724 && hash(stderr) === AIRPORT_POLL_RESET_PROFILE.stderrSha };
  }
  if (binarySha === G05_POLL_RESET_PROFILE.binarySha && runId === G05_POLL_RESET_PROFILE.runId
    && nodeKey === G05_POLL_RESET_PROFILE.nodeKey) {
    return { ...G05_POLL_RESET_PROFILE, acceptsStderr: stderr => typeof stderr === 'string'
      && Buffer.byteLength(stderr) === 1346 && hash(stderr) === G05_POLL_RESET_PROFILE.stderrSha };
  }
  if (binarySha === AIRPORT_SIX_REGISTRATION_RESET_PROFILE.binarySha && runId === AIRPORT_SIX_REGISTRATION_RESET_PROFILE.runId
    && nodeKey === AIRPORT_SIX_REGISTRATION_RESET_PROFILE.nodeKey) {
    return { ...AIRPORT_SIX_REGISTRATION_RESET_PROFILE, acceptsStderr: stderr => typeof stderr === 'string'
      && Buffer.byteLength(stderr) === 6722 && hash(stderr) === AIRPORT_SIX_REGISTRATION_RESET_PROFILE.stderrSha };
  }
  if (binarySha === G06_REGISTRATION_CHECK_RESET_PROFILE.binarySha && runId === G06_REGISTRATION_CHECK_RESET_PROFILE.runId
    && nodeKey === G06_REGISTRATION_CHECK_RESET_PROFILE.nodeKey) {
    return { ...G06_REGISTRATION_CHECK_RESET_PROFILE, acceptsStderr: stderr => typeof stderr === 'string'
      && Buffer.byteLength(stderr) === 2438 && hash(stderr) === G06_REGISTRATION_CHECK_RESET_PROFILE.stderrSha };
  }
  throw new Error('official CLI binary/incident is not the audited version');
}

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const requireValue = (value, message) => { if (!value) throw new Error(message); };
const safeId = value => /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value ?? '');

async function readVerifiedBinary(path) {
  const actual = await realpath(path);
  const metadata = await stat(actual);
  requireValue(metadata.isFile(), 'official CLI binary must be a file');
  const bytes = await readFile(actual);
  const sha256 = hash(bytes);
  requireValue([BINARY_SHA, CURRENT_PROFILE.binarySha].includes(sha256), 'official CLI binary is not the audited version');
  return { actual, bytes, sha256, mtimeMs: metadata.mtimeMs, ctimeMs: metadata.ctimeMs };
}

// Shared read-only semantic validation prevents an archived no-task result from
// becoming trusted merely because edited evidence has been given fresh hashes.
export async function verifyPreSubmitValidationEvidence(root, { input, run, runBytes, binarySha, binary }) {
  const runId = run.id, nodeKey = run.nodeKey;
  const profile = auditedProfile(binarySha, runId, nodeKey);
  const invocations = (run.commands ?? []).filter(c => c.args?.some(a => a === '--run' || a === '-r'));
  requireValue(invocations.length === 1 && invocations[0].executable === 'libtv' && invocations[0].exitCode === 1
    && isDeepStrictEqual(invocations[0].args, ['node', nodeKey, '-p', run.projectUuid, '--run']), 'requires one exact failed official CLI invocation');
  const bound = {};
  for (const key of ['diagnostic', ...Object.keys(profile.sourceSha), 'proof', 'independentReview']) {
    const binding = input.evidence?.[key];
    requireValue(binding && /^[a-f0-9]{64}$/.test(binding.sha256 ?? ''), `missing evidence: ${key}`);
    const file = await inspectArtifactFile(root, binding.path);
    requireValue(file.sha256 === binding.sha256, `evidence SHA mismatch: ${key}`);
    bound[key] = { path: binding.path, sha256: file.sha256, bytes: await readFile(file.path) };
  }
  const diagnostic = JSON.parse(bound.diagnostic.bytes);
  requireValue(run.cliFailureDiagnostic?.path === bound.diagnostic.path
    && run.cliFailureDiagnostic.sha256 === bound.diagnostic.sha256
    && run.cliFailureDiagnostic.commandIndex === run.commands.indexOf(invocations[0])
    && bound.diagnostic.path === `runs/.libtv-diagnostics/${runId}/cli-failure-${run.commands.length}.json`
    && diagnostic.runId === runId && diagnostic.fingerprintSha256 === run.fingerprint.sha256
    && diagnostic.kind === 'libtv_cli_failure_diagnostics_v1' && diagnostic.command === 'node'
    && diagnostic.exitCode === 1 && diagnostic.stdout === '' && diagnostic.stdoutBytes === 0
    && profile.acceptsStderr(diagnostic.stderr) && diagnostic.stderrBytes === Buffer.byteLength(diagnostic.stderr), 'original validation diagnostic mismatch');
  if (binary) {
  const runAt = Date.parse(run.createdAt);
  requireValue(binary.sha256 === profile.binarySha && Number.isFinite(runAt)
    && Number.isFinite(binary.mtimeMs) && Number.isFinite(binary.ctimeMs)
    && binary.mtimeMs <= runAt && binary.ctimeMs <= runAt, 'binary provenance does not predate old invocation');
  }
  for (const [key, sha] of Object.entries(profile.sourceSha)) {
    requireValue(bound[key].sha256 === sha && (!binary || binary.bytes.includes(bound[key].bytes)), `audited binary/source mismatch: ${key}`);
  }
  const proof = JSON.parse(bound.proof.bytes), independent = JSON.parse(bound.independentReview.bytes);
  requireValue(proof.kind === 'official_cli_offline_control_flow_evidence' && proof.binarySha256 === profile.binarySha
    && proof.binarySourceExcerptSha256 === profile.sourceSha.source && proof.originalDiagnosticSha256 === bound.diagnostic.sha256
    && proof.diagnosticMatchesExactValidateBranch === true && proof.errorLiteralOccurrences === 1
    && proof.networkCallsDuringCheck === 0 && proof.generationRunsDuringCheck === 0
    && proof.offlineChecks?.length === 2
    && proof.offlineChecks.some(c => c.complianceAllPassed === false && c.createFunctionCalls === 0 && c.result?.step === 'validate' && isDeepStrictEqual(c.result.errors, profile.errors))
    && proof.offlineChecks.some(c => c.complianceAllPassed === true && c.createFunctionCalls === 1 && c.result?.step === 'submit'), 'offline control-flow proof mismatch');
  requireValue(independent.kind === 'official_cli_control_flow_independent_review_v1' && independent.verdict === 'PASS'
    && independent.run?.path === `runs/${runId}.json` && independent.run.nodeKey === nodeKey
    && independent.run.sha256 === hash(runBytes)
    && independent.diagnostic?.sha256 === bound.diagnostic.sha256
    && independent.binary?.sha256 === profile.binarySha && independent.suppliedSource?.sha256 === profile.sourceSha.source
    && ['strict_before_submit', 'compliance_is_not_generation', 'caller_format_exit_and_retry', 'transport_retry'].every(name => independent.checks?.some(c => c.name === name && c.pass === true)), 'independent source/run binding mismatch');
  return bound;
}

// Dependency injection is for isolated offline tests only. CLI uses the default verifier;
// no command-line argument, evidence field or environment variable can replace the allowlist.
export function createPreSubmitValidationReconciler({ inspectBinary = readVerifiedBinary } = {}) {
  return async function reconcile(root, { runId, nodeKey, note, inputPath }) {
    requireValue(safeId(runId) && /^(?:[a-f0-9-]{36}|v-[A-Za-z0-9]{10})$/i.test(nodeKey ?? ''), 'invalid reconciliation identity');
    requireValue(typeof note === 'string' && note.trim(), 'reconciliation note required');
    return withProjectLock(root, async () => {
      await recoverJsonTransactions(root);
      const inputFile = await inspectArtifactFile(root, inputPath);
      const input = await readJson(inputFile.path);
      requireValue(input.kind === 'libtv_verified_pre_submit_validation_failure_v1'
        && input.runId === runId && input.nodeKey === nodeKey, 'reconciliation input identity mismatch');
      const runPath = join(root, 'runs', `${runId}.json`), ownerPath = join(root, 'runs', 'libtv-video-owner.json');
      const run = await readJson(runPath), owner = await readJson(ownerPath);
      requireValue(run.id === runId && run.kind === 'libtv_video' && run.status === 'UNCERTAIN'
        && run.nodeKey === nodeKey && run.preparedNodeKey === nodeKey && run.taskId === null
        && (run.outputs ?? []).length === 0, 'requires matching uncertain no-task/no-output run');
      requireValue(owner.status === 'UNCERTAIN' && owner.runId === runId, 'uncertain owner mismatch');
      const invocations = (run.commands ?? []).filter(c => c.args?.some(a => a === '--run' || a === '-r'));
      requireValue(invocations.length === 1 && invocations[0].executable === 'libtv' && invocations[0].exitCode === 1
        && isDeepStrictEqual(invocations[0].args, ['node', nodeKey, '-p', run.projectUuid, '--run']), 'requires one exact failed official CLI invocation');
      requireValue(safeId(run.canvasPreparationRunId) && safeId(run.paidApprovalId), 'unsafe run binding');
      const prepared = await readJson(join(root, 'runs', `${run.canvasPreparationRunId}.json`));
      requireValue(['libtv_canvas_preparation', 'libtv_canvas_readback_verification'].includes(prepared.kind)
        && prepared.id === run.canvasPreparationRunId && prepared.status === 'READY_FOR_USER_CANVAS_GENERATION'
        && prepared.nodeKey === nodeKey && prepared.nodeName === run.nodeName && prepared.projectUuid === run.projectUuid
        && prepared.segmentId === run.segmentId && prepared.paidGenerationTriggered === false
        && prepared.taskId == null && (prepared.outputs ?? []).length === 0
        && /^[a-f0-9]{64}$/.test(run.fingerprint?.sha256 ?? '')
        && isDeepStrictEqual(prepared.fingerprint, run.fingerprint)
        && Array.isArray(prepared.verification?.diffs) && prepared.verification.diffs.length === 0, 'prepared node/fingerprint mismatch');
      const approval = await readJson(join(root, 'reviews', `${encodeURIComponent(run.paidApprovalId)}.json`));
      requireValue(approval.kind === 'paid_generation_approval' && approval.actor === 'human' && approval.decision === 'approved'
        && approval.executor === 'libtv' && approval.segmentId === run.segmentId
        && approval.consumedByRunId === runId && approval.maxPaidAttempts === 1
        && approval.preparedNodeKey === nodeKey && approval.canvasPreparationRunId === run.canvasPreparationRunId
        && isDeepStrictEqual(approval.fingerprint, run.fingerprint), 'consumed exact single-attempt approval mismatch');
      const binary = await inspectBinary(input.binaryPath);
      const bound = await verifyPreSubmitValidationEvidence(root, {
        input, run, runBytes: await readFile(runPath), binarySha: binary.sha256, binary
      });
      const reconciledAt = new Date().toISOString();
      const reconciled = { ...run, status: 'RECONCILED_NOT_SUBMITTED', updatedAt: reconciledAt, reconciliation: {
        actor: 'system', decision: 'verified_pre_submit_validation_failure', note: note.trim(), reconciledAt,
        inputPath, inputSha256: inputFile.sha256, evidence: Object.fromEntries(Object.entries(bound).map(([key, b]) => [key, { path: b.path, sha256: b.sha256 }])),
        binarySha256: binary.sha256, nodeKey, taskId: null, outputCount: 0,
        paidApprovalRestored: false, automaticRetryAllowed: false, billingVerified: false,
        limits: ['Historical executable hash was not captured at invocation; current audited binary predates run by mtime and ctime.', 'Material compliance registration may have external side effects; separate manual tasks and billing are not established.']
      } };
      await commitJsonTransaction(root, `libtv-pre-submit-validation-reconcile-${runId}`, [
        { path: join(root, 'runs', '.reconciliation-history', `${runId}-pre-submit-validation.json`), value: { run, owner } },
        { path: runPath, value: reconciled },
        { path: ownerPath, value: { status: 'RELEASED', runId, releasedAt: reconciledAt } }
      ]);
      return reconciled;
    });
  };
}

export const reconcileVerifiedLibTvPreSubmitValidationFailure = createPreSubmitValidationReconciler();
