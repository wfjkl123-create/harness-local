import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { join, resolve, relative, isAbsolute } from 'node:path';
import { readJson } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';
import { sha256File } from '../storage/checksum.js';
const SAFE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const identifier = value => { if (!SAFE.test(value ?? '')) throw new Error('invalid terminal-retry identifier'); return value; };
const record = (root, area, value) => join(root, area, `${identifier(value)}.json`);
function evidencePath(root, value) {
  if (typeof value !== 'string' || isAbsolute(value)) throw new Error('terminal-retry evidence must be project relative');
  const path = resolve(root, value), rel = relative(root, path);
  if (!rel || rel === '..' || rel.startsWith('../')) throw new Error('terminal-retry evidence escapes project');
  return path;
}
export function isExactTerminalComplianceTask(node, exception) {
  const task = node?.data?.taskInfo;
  const taskIds = [];
  const collect = value => {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (['taskId', 'task_id'].includes(key) && child !== null && child !== undefined && child !== '') taskIds.push(child);
      else collect(child);
    }
  };
  collect(node);
  return Boolean(exception && node?.nodeKey === exception.nodeKey && task?.taskId === exception.taskId
    && taskIds.length === 1 && taskIds[0] === exception.taskId && task.status === 3 && task.loading === false && Array.isArray(node?.data?.url) && node.data.url.length === 0
    && (exception.kind === 'changed_control_terminal_task'
      ? typeof task.failedReason === 'string' && task.failedReason.trim() !== ''
      : task.failedReason?.includes('真人形象') && task.failedReason?.includes('合规校验'))
    && hash(node.data.params) === exception.paramsSha256);
}
async function validate(root, grant, approval, owner) {
  if (grant.kind === 'libtv_changed_control_terminal_retry') return validateChangedControl(root, grant, approval, owner);
  const prior = await readJson(record(root, 'runs', grant.priorRunId));
  const oldApproval = await readJson(record(root, 'reviews', prior.paidApprovalId));
  if (grant.kind !== 'libtv_terminal_compliance_retry' || grant.actor !== 'human' || grant.decision !== 'approved'
    || grant.consumedByRunId || grant.maxAdditionalAttempts !== 1 || prior.status !== 'FAILED'
    || (prior.outputs ?? []).length || prior.nodeKey !== grant.preparedNodeKey
    || !isDeepStrictEqual(owner, grant.priorOwnerSnapshot) || owner?.status !== 'RELEASED' || owner.runId !== prior.id
    || hash(prior) !== grant.priorRunSha256 || hash(oldApproval) !== grant.priorApprovalSha256
    || oldApproval.consumedByRunId !== prior.id || oldApproval.maxPaidAttempts !== 1
    || approval.id === oldApproval.id || approval.id !== grant.paidApprovalId
    || approval.kind !== 'paid_generation_approval' || approval.actor !== 'human' || approval.decision !== 'approved'
    || approval.executor !== 'libtv' || approval.maxPaidAttempts !== 1 || approval.consumedByRunId
    || !isDeepStrictEqual(approval.fingerprint, prior.fingerprint)
    || approval.fingerprint.sha256 !== grant.fingerprintSha256
    || !approval.note?.includes('我已审阅，批准再次提交') || !approval.note.includes(grant.preparedNodeKey)
    || !approval.note.includes(grant.fingerprintSha256)) throw new Error('terminal compliance retry requires new exact human approval and unchanged released failed run');
  for (const item of grant.evidence) if (await sha256File(evidencePath(root, item.path)) !== item.sha256) throw new Error('terminal retry evidence SHA changed');
  const byRole = Object.fromEntries(grant.evidence.map(item => [item.role, item.path]));
  const terminal = await readJson(evidencePath(root, byRole.terminal));
  const post = await readJson(evidencePath(root, byRole.postCompliance));
  const failure = await readJson(evidencePath(root, byRole.failureReceipt));
  const remediation = await readJson(evidencePath(root, byRole.remediation));
  const index = await readJson(evidencePath(root, byRole.complianceIndex));
  const ui = await readFile(evidencePath(root, byRole.complianceUi), 'utf8');
  if (failure.rootCauseKey !== 'platform_reference_real_person_compliance_rejection' || failure.runId !== prior.id
    || failure.platformTaskId !== prior.terminalFailure?.taskId || failure.nodeKey !== grant.preparedNodeKey
    || failure.outputCount !== 0 || failure.fingerprint !== grant.fingerprintSha256
    || !isExactTerminalComplianceTask(terminal, grant.exception) || !isExactTerminalComplianceTask(post, grant.exception)
    || remediation.status !== 'REFERENCE_COMPLIANCE_COMPLETED' || remediation.personImagesChanged !== false
    || remediation.firstNodeParamsUnchanged !== true || remediation.firstPersonAssetIdUnchanged !== true
    || remediation.nodeResolution !== '480p' || post.data.params.settings?.resolution !== '480p'
    || !isDeepStrictEqual(terminal.data.params, post.data.params)) throw new Error('terminal retry is limited to corrected reference compliance with unchanged 480p request');
  const first = post.data.params.imageList?.[0];
  const certified = index.find(item => item.nodeId === first?.nodeId);
  if (!first || !certified || !isDeepStrictEqual(certified.url, [first.url])
    || certified.asset !== first.assetId || !certified.checkedAt || !certified.complianceFields?.portraitAssetId
    || !ui.includes(first.label) || !ui.includes('素材内容已合规，可用于Seedance视频生成')) {
    throw new Error('first identity URL and explicit compliance PASS evidence required');
  }
  return grant.exception;
}
export async function authorizeLibTvTerminalComplianceRetry(root, input) {
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const approval = await readJson(record(root, 'reviews', input.paidApprovalId));
    const prior = await readJson(record(root, 'runs', input.priorRunId));
    const oldApproval = await readJson(record(root, 'reviews', prior.paidApprovalId));
    const owner = await readJson(join(root, 'runs', 'libtv-video-owner.json'));
    const terminal = await readJson(evidencePath(root, input.evidence?.terminal));
    const evidence = [];
    for (const role of ['terminal', 'postCompliance', 'failureReceipt', 'remediation', 'complianceIndex', 'complianceUi']) {
      const path = input.evidence?.[role]; evidence.push({ role, path, sha256: await sha256File(evidencePath(root, path)) });
    }
    const grant = { id: `libtv-terminal-retry-${randomUUID()}`, kind: 'libtv_terminal_compliance_retry', actor: 'human', decision: 'approved',
      priorRunId: prior.id, priorRunSha256: hash(prior), priorApprovalSha256: hash(oldApproval), priorOwnerSnapshot: owner,
      paidApprovalId: approval.id, preparedNodeKey: input.preparedNodeKey, canvasPreparationRunId: input.canvasPreparationRunId,
      fingerprintSha256: approval.fingerprint?.sha256, maxAdditionalAttempts: 1, evidence,
      exception: { nodeKey: input.preparedNodeKey, taskId: prior.terminalFailure?.taskId, paramsSha256: hash(terminal.data?.params) },
      createdAt: new Date().toISOString() };
    await validate(root, grant, approval, owner);
    await commitJsonTransaction(root, `libtv-terminal-retry-${randomUUID()}`, [{ path: record(root, 'reviews', grant.id), value: grant }]);
    return grant;
  });
}
export async function verifyLibTvTerminalRetryGrant(root, input, approval) {
  const grant = await readJson(record(root, 'reviews', input.terminalRetryGrantId));
  if (grant.preparedNodeKey !== input.preparedNodeKey || grant.canvasPreparationRunId !== input.canvasPreparationRunId) throw new Error('terminal retry exact node preparation changed');
  const owner = await readJson(join(root, 'runs', 'libtv-video-owner.json'));
  return validate(root, grant, approval, owner);
}
export async function terminalRetryClaimWrites(root, { input, approval, runId, now }) {
  await verifyLibTvTerminalRetryGrant(root, input, approval);
  const path = record(root, 'reviews', input.terminalRetryGrantId), grant = await readJson(path);
  return [{ path, value: { ...grant, consumedByRunId: runId, consumedAt: now } }];
}

function sortedValue(value) {
  if (Array.isArray(value)) return value.map(sortedValue);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, sortedValue(value[key])]));
  return value;
}
async function validateChangedControl(root, grant, approval, owner) {
  const check = (ok, message) => { if (!ok) throw new Error(`changed-control terminal retry: ${message}`); };
  const prior = await readJson(record(root, 'runs', grant.priorRunId));
  const oldApproval = await readJson(record(root, 'reviews', prior.paidApprovalId));
  check(grant.actor === 'human' && grant.decision === 'approved' && !grant.consumedByRunId && grant.maxAdditionalAttempts === 1
    && prior.kind === 'libtv_video' && prior.status === 'FAILED' && prior.outputs?.length === 0
    && prior.nodeKey === grant.preparedNodeKey && prior.terminalFailure?.taskId === grant.priorTaskId
    && hash(prior) === grant.priorRunSha256 && hash(oldApproval) === grant.priorApprovalSha256
    && isDeepStrictEqual(owner, grant.priorOwnerSnapshot) && owner?.status === 'RELEASED' && owner.runId === prior.id,
  'unchanged released failed prior run required');
  check(oldApproval.kind === 'paid_generation_approval' && oldApproval.actor === 'human' && oldApproval.decision === 'approved'
    && oldApproval.consumedByRunId === prior.id && oldApproval.maxPaidAttempts === 1
    && oldApproval.fingerprint?.sha256 === prior.fingerprint?.sha256
    && approval.id !== oldApproval.id && approval.id === grant.paidApprovalId
    && approval.kind === 'paid_generation_approval' && approval.actor === 'human' && approval.decision === 'approved'
    && approval.executor === 'libtv' && approval.maxPaidAttempts === 1 && !approval.consumedByRunId
    && approval.fingerprint?.sha256 === grant.fingerprintSha256 && /^[a-f0-9]{64}$/.test(grant.fingerprintSha256)
    && grant.fingerprintSha256 !== prior.fingerprint.sha256
    && approval.note?.includes(grant.preparedNodeKey) && approval.note.includes(grant.fingerprintSha256)
    && approval.note.includes(grant.reviewedFingerprintSha256), 'new exact one-attempt human approval required');
  check(Array.isArray(grant.evidence) && grant.evidence.length === 3 && new Set(grant.evidence.map(x=>x.role)).size === 3, 'three distinct evidence roles required');
  const bound = {};
  for (const item of grant.evidence) {
    check(await sha256File(evidencePath(root, item.path)) === item.sha256, 'evidence SHA changed');
    bound[item.role] = await readJson(evidencePath(root,item.path));
  }
  const { terminal, reviewedSnapshot: snapshot, humanAuthorization: human } = bound;
  check(snapshot?.kind === 'canvas_review_snapshot' && snapshot.nodeKey === grant.preparedNodeKey
    && snapshot.fingerprint === grant.reviewedFingerprintSha256
    && hash(sortedValue({nodeKey:snapshot.nodeKey,params:snapshot.params,media:snapshot.media})) === snapshot.fingerprint
    && isDeepStrictEqual(snapshot.params, terminal?.data?.params), 'reviewed snapshot fingerprint or current params changed');
  check(human?.actor === 'human' && human.decision === 'approved' && human.nodeKey === grant.preparedNodeKey
    && human.reviewedFingerprint === snapshot.fingerprint && human.maxPaidAttempts === 1
    && typeof human.userStatement === 'string' && human.userStatement.includes('批准') && human.userStatement.includes('一次'), 'explicit current human authorization required');
  check(grant.exception?.kind === 'changed_control_terminal_task' && grant.currentTaskId === grant.exception.taskId
    && isExactTerminalComplianceTask(terminal, grant.exception), 'current terminal task must independently match failed no-output readback');
  // The node may contain another failed task. It is evidence of the current
  // terminal state only; never attribute it to the old executor invocation.
  check(grant.currentTaskAttributedToPriorRun === (grant.currentTaskId === grant.priorTaskId), 'current task provenance changed');
  const old = prior.fingerprint.generationContract, next = approval.fingerprint.generationContract, params = snapshot.params;
  check(old?.model === 'Wan 3.0' && next?.model === old.model && old.modeType === 'frames2video' && next.modeType === 'mixed2video'
    && params.model === next.model && params.modeType === next.modeType
    && old.projectUuid === next.projectUuid && prior.projectUuid === next.projectUuid
    && isDeepStrictEqual(old.request,next.request) && next.request?.count === 1 && next.request.resolution?.toLowerCase() === '480p'
    && params.count === 1 && params.settings?.resolution?.toLowerCase() === '480p'
    && params.settings.duration === next.request.duration && params.settings.ratio === next.request.ratio
    && params.settings.enableSound === 'on' && next.request.enableSound === true
    && isDeepStrictEqual(prior.fingerprint.inputMedia, approval.fingerprint.inputMedia), 'only reviewed Wan frames-to-mixed control change with unchanged input media and request allowed');
  check(Array.isArray(snapshot.media) && snapshot.media.length > 0, 'reviewed media hashes required');
  for (const media of snapshot.media) check(await sha256File(evidencePath(root,media.path)) === media.sha256, 'reviewed media SHA changed');
  return grant.exception;
}

export async function authorizeLibTvChangedControlTerminalRetry(root, input) {
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const approval = await readJson(record(root,'reviews',input.paidApprovalId));
    const prior = await readJson(record(root,'runs',input.priorRunId));
    const oldApproval = await readJson(record(root,'reviews',prior.paidApprovalId));
    const owner = await readJson(join(root,'runs','libtv-video-owner.json'));
    const terminal = await readJson(evidencePath(root,input.evidence?.terminal));
    const snapshot = await readJson(evidencePath(root,input.evidence?.reviewedSnapshot));
    const evidence = [];
    for (const role of ['terminal','reviewedSnapshot','humanAuthorization']) {
      const path = input.evidence?.[role]; evidence.push({role,path,sha256:await sha256File(evidencePath(root,path))});
    }
    const currentTaskId = terminal.data?.taskInfo?.taskId, priorTaskId = prior.terminalFailure?.taskId;
    const grant = {id:`libtv-changed-control-retry-${randomUUID()}`,kind:'libtv_changed_control_terminal_retry',actor:'human',decision:'approved',
      priorRunId:prior.id,priorRunSha256:hash(prior),priorApprovalSha256:hash(oldApproval),priorOwnerSnapshot:owner,
      priorTaskId,currentTaskId,currentTaskAttributedToPriorRun:currentTaskId === priorTaskId,
      paidApprovalId:approval.id,preparedNodeKey:input.preparedNodeKey,canvasPreparationRunId:input.canvasPreparationRunId,
      fingerprintSha256:approval.fingerprint?.sha256,reviewedFingerprintSha256:snapshot.fingerprint,maxAdditionalAttempts:1,evidence,
      exception:{kind:'changed_control_terminal_task',nodeKey:input.preparedNodeKey,taskId:currentTaskId,paramsSha256:hash(terminal.data?.params)},
      createdAt:new Date().toISOString()};
    await validateChangedControl(root,grant,approval,owner);
    await commitJsonTransaction(root,`libtv-changed-control-retry-${randomUUID()}`,[{path:record(root,'reviews',grant.id),value:grant}]);
    return grant;
  });
}
