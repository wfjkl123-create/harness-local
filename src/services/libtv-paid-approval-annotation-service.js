import { randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { readJson } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';
import { inspectArtifactFile } from './artifact-file-service.js';
import { allowExactNodeContinuation } from './exact-node-continuation-service.js';

const ensure = (value, message) => { if (!value) throw new Error(`paid approval annotation: ${message}`); };

// Repair omitted descriptive identifiers on the SAME unused grant. This does
// not create, renew, consume, or restore permission and makes no external call.
export async function annotateLibTvPaidApprovalFromExactReply(root, input) {
  ensure(/^[A-Za-z0-9._-]+$/.test(input.paidApprovalId ?? ''), 'safe existing grant ID required');
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const file = await inspectArtifactFile(root, input.authorization?.path);
    ensure(/^[a-f0-9]{64}$/.test(input.authorization?.sha256 ?? '')
      && file.sha256 === input.authorization.sha256, 'human evidence checksum changed');
    const human = await readJson(file.path);
    const approvalPath = join(root, 'reviews', `${input.paidApprovalId}.json`);
    const original = await readJson(approvalPath);
    const target = human.target;
    ensure(human.kind === 'human_single_node_failure_exception_authorization_v1'
      && human.actor === 'human' && human.decision === 'approved'
      && human.quote === '批准这个节点，仅生成一次'
      && typeof human.sourceQuestionItemId === 'string' && human.sourceQuestionItemId.trim()
      && typeof human.scopeQuestion === 'string' && human.scopeQuestion.includes(target?.nodeKey)
      && human.scopeQuestion.includes(target?.fingerprintSha256), 'exact human node reply required');
    ensure(original.id === input.paidApprovalId && original.kind === 'paid_generation_approval'
      && original.actor === 'human' && original.decision === 'approved' && original.executor === 'libtv'
      && original.maxPaidAttempts === 1 && !original.consumedByRunId && !original.consumedAt
      && original.segmentId === target?.segmentId && isDeepStrictEqual(original.fingerprint, target?.fingerprint)
      && original.note?.includes(input.authorization.path) && original.note.includes(human.quote)
      && Date.parse(original.createdAt) >= Date.parse(human.approvedAt), 'same unused human grant and original evidence required');
    ensure((!original.preparedNodeKey || original.preparedNodeKey === target.nodeKey)
      && (!original.canvasPreparationRunId || original.canvasPreparationRunId === target.canvasPreparationRunId),
    'existing node binding differs');
    const ledger = await readJson(join(root, 'runs/generation-failure-ledger.json'));
    ensure(await allowExactNodeContinuation(root, ledger, original.fingerprint), 'registered exact continuation required');
    const continuationArea = join(root, 'reviews/exact-node-continuations');
    const entries = await readdir(continuationArea, { withFileTypes: true });
    const records = await Promise.all(entries
      .filter(entry => entry.isFile() && entry.name.endsWith('.json') && !entry.name.startsWith('._'))
      .map(entry => readJson(join(continuationArea, entry.name))));
    const matching = records.filter(record => record.target?.fingerprint?.sha256 === original.fingerprint.sha256);
    ensure(matching.length === 1
      && isDeepStrictEqual(matching[0].authorization, input.authorization)
      && isDeepStrictEqual(matching[0].target, target)
      && matching[0].projectId === human.projectId && human.projectId === ledger.projectId,
    'annotation must use the registered authorization, target and project');
    if (original.exactReplyAnnotation) {
      ensure(isDeepStrictEqual(original.exactReplyAnnotation.authorization, input.authorization), 'annotation evidence differs');
      return original;
    }
    const history = `reviews/.approval-annotation-history/${original.id}-${randomUUID()}.json`;
    const annotated = { ...original,
      note: `${original.note}\nExact approved node ${target.nodeKey}; fingerprint ${target.fingerprintSha256}.`,
      exactReplyAnnotation: { authorization: input.authorization, recordedAt: new Date().toISOString(), previousApprovalPath: history } };
    await commitJsonTransaction(root, `paid-approval-annotation-${randomUUID()}`, [
      { path: join(root, history), value: original }, { path: approvalPath, value: annotated }
    ]);
    return annotated;
  });
}
