import { resolve } from 'node:path';
import { option } from './args.js';
import { createMultiStateInputContract } from '../services/multi-state-character-input-contract-service.js';

export async function runMultiStateCharacterInputContract(args) {
  return createMultiStateInputContract(resolve(option(args, 'project')), {
    id: option(args, 'id'), segmentId: option(args, 'segment'), apply: args.includes('--apply')
  });
}
