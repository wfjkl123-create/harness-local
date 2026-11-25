import { resolve } from 'node:path';
import { option } from './args.js';
import { quarantineSourceFactSchema } from '../services/source-fact-schema-quarantine-service.js';

export async function runQuarantineSourceFactSchema(args) {
  return quarantineSourceFactSchema(resolve(option(args, 'project')), option(args, 'artifact'));
}
