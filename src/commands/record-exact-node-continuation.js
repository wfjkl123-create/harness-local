import { resolve } from 'node:path';
import { option } from './args.js';
import { readJson } from '../storage/json-store.js';
import { recordExactNodeContinuation } from '../services/exact-node-continuation-service.js';

export async function runRecordExactNodeContinuation(args, options = {}) {
  return recordExactNodeContinuation(resolve(option(args, 'project')),
    await readJson(resolve(option(args, 'input'))), options);
}
