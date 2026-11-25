import { resolve } from 'node:path';
import { option } from './args.js';
import { readJson } from '../storage/json-store.js';
import { resolveProjectInput } from './project-input.js';
import { recoverExactLibTvNodeResult } from '../services/libtv-exact-node-recovery-service.js';

export async function runRecoverExactLibTvNode(args) {
  const root = resolve(option(args, 'project'));
  const receipt = await readJson(resolveProjectInput(root, option(args, 'receipt')));
  return recoverExactLibTvNodeResult(root, { runId: option(args, 'run'), receipt });
}
