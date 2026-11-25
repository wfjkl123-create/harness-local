import { resolve } from 'node:path';
import { option } from './args.js';
import { readScopedJson } from '../services/context-evidence-service.js';
import { prepareImageContext, inspectImageContext, claimImageContext, recordImageContextResult, buildImageContextHandoff } from '../services/image-context-service.js';

export async function runImageContext(args) {
  const root = resolve(option(args, 'project'));
  const action = option(args, 'action', { required: false }) ?? 'inspect';
  if (action === 'prepare') {
    const { value } = await readScopedJson(root, option(args, 'input'), { maxBytes: 64 * 1024 });
    return prepareImageContext(root, value);
  }
  const id = option(args, 'id');
  if (action === 'inspect') return inspectImageContext(root, id);
  if (action === 'handoff') return buildImageContextHandoff(root, id);
  if (action === 'claim') return claimImageContext(root, id, { fingerprint: option(args, 'fingerprint') });
  if (action === 'record') {
    const { value } = await readScopedJson(root, option(args, 'input'), { maxBytes: 64 * 1024 });
    return recordImageContextResult(root, id, value);
  }
  throw new Error('image-context action must be prepare, inspect, handoff, claim or record');
}
