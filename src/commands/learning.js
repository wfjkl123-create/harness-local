import { resolve } from 'node:path';
import { option } from './args.js';
import { readScopedJson } from '../services/context-evidence-service.js';
import { learningDigest, recordLearningCase } from '../services/learning-case-service.js';
export async function runLearning(args) {
  const [action, ...rest] = args;
  const root = resolve(option(rest, 'project'));
  if (action === 'record') return recordLearningCase(root, (await readScopedJson(root, option(rest, 'input'))).value);
  if (action === 'digest') return learningDigest(root, {
    since: option(rest, 'since', { required: false }), until: option(rest, 'until', { required: false }),
    topic: option(rest, 'topic', { required: false }),
    limit: option(rest, 'limit', { required: false }) === undefined ? 200 : Number(option(rest, 'limit', { required: false }))
  });
  throw new Error('learning action must be record or digest');
}
