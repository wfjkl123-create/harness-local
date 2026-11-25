import { resolve } from 'node:path';
import { option } from './args.js';
import { importReviewedCanonical } from '../services/reviewed-canonical-import-service.js';

export async function runImportReviewedCanonical(args) {
  return importReviewedCanonical(resolve(option(args, 'project')), {
    sourceProject: resolve(option(args, 'source-project')), sha256: option(args, 'sha256'), apply: args.includes('--apply')
  });
}
