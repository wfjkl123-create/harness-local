import { resolve, join } from 'node:path';
import { option } from './args.js';
import { readJson } from '../storage/json-store.js';
import { assertProjectState } from '../domain/project-state.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';
import { randomUUID } from 'node:crypto';

export async function runReviewPolicy(args) {
  const root = resolve(option(args, 'project'));
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const path = join(root, 'project-state.json');
    const state = assertProjectState(await readJson(path));
    if (state.workflowVersion !== 2) throw new Error('merged review requires workflowVersion 2');
    if (state.reviewPolicyVersion === 3) return { reviewPolicyVersion: 3, reused: true };
    const snapshot = structuredClone(state);
    state.reviewPolicyVersion = 3;
    state.updatedAt = new Date().toISOString();
    await commitJsonTransaction(root, `review-policy-${randomUUID()}`, [
      { path: join(root, 'versions', `review-policy-${randomUUID()}.json`), value: snapshot },
      { path, value: state }
    ]);
    return { reviewPolicyVersion: 3, changedArtifacts: 0, paidAuthorizationsChanged: false };
  });
}
