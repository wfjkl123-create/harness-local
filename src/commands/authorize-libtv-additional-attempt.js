import { resolve } from 'node:path';
import { option } from './args.js';
import { readJson } from '../storage/json-store.js';
import { resolveProjectInput } from './project-input.js';
import { authorizeLibTvAdditionalAttempt } from '../services/libtv-additional-attempt-service.js';

export async function runAuthorizeLibTvAdditionalAttempt(args) {
  const root = resolve(option(args, 'project'));
  const input = await readJson(resolveProjectInput(root, option(args, 'input')));
  return authorizeLibTvAdditionalAttempt(root, input);
}
