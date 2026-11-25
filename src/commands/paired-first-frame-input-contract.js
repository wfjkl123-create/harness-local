import { resolve } from 'node:path';
import { option } from './args.js';
import { readJson } from '../storage/json-store.js';
import { createPairedFirstFrameInputContract } from '../services/paired-first-frame-input-contract-service.js';

export async function runPairedFirstFrameInputContract(args) {
  const input = option(args, 'input', { required: false });
  if (input) return createPairedFirstFrameInputContract(resolve(option(args, 'project')), {
    ...await readJson(resolve(input)), apply: args.includes('--apply')
  });
  return createPairedFirstFrameInputContract(resolve(option(args, 'project')), {
    id: option(args, 'id'),
    segmentId: option(args, 'segment'),
    castAssetId: option(args, 'cast-asset'),
    productAssetId: option(args, 'product-asset'),
    firstFrameAssetId: option(args, 'first-frame-asset'),
    apply: args.includes('--apply')
  });
}
