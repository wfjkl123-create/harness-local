import { resolve } from 'node:path';
import { option } from './args.js';
import { findProjectHistory, sha256OfFile } from '../services/project-history-service.js';

/** Lists earlier projects for a product code and/or the same reference video. Read-only. */
export async function runProjectHistory(args) {
  const productCode = option(args, 'product', { required: false });
  const reference = option(args, 'reference', { required: false });
  if (!productCode && !reference) throw new Error('--product or --reference is required');
  return findProjectHistory(resolve(option(args, 'projects-root', { required: false }) ?? 'projects'), {
    productCode,
    referenceSha256: reference ? await sha256OfFile(resolve(reference)) : undefined
  });
}
