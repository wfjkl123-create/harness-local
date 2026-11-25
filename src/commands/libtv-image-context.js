import { resolve } from 'node:path';
import { option } from './args.js';
import { prepareLibTvImageContext, executeLibTvImageContext, reconcileLibTvImageContext } from '../services/libtv-image-context-service.js';

export async function runLibTvImageContext(args) {
  const root = resolve(option(args, 'project'));
  const id = option(args, 'id');
  const action = option(args, 'action');
  if (action === 'prepare') return prepareLibTvImageContext(root, id);
  const threadId = option(args, 'thread-id', { required: false });
  const journalIds = option(args, 'journal-ids', { required: false })?.split(',') ?? [id];
  if (action === 'reconcile') return reconcileLibTvImageContext(root, id, { threadId, journalIds });
  if (action !== 'execute') throw new Error('LibTV image context action must be prepare, execute or reconcile');
  return executeLibTvImageContext(root, id, { allowPaidImage: args.includes('--allow-paid-image'), threadId, journalIds,
    onStage: async stage => process.stderr.write(`${JSON.stringify(stage)}\n`) });
}
