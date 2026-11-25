import { resolve } from 'node:path';
import { option } from './args.js';
import { readJson } from '../storage/json-store.js';
import { createStoryPlan } from '../services/story-plan-service.js';
import { reviseStoryPlan } from '../services/story-plan-revision-service.js';
import { inspectArtifactFile } from '../services/artifact-file-service.js';

export async function runStoryPlan(args) {
  const root = resolve(option(args, 'project'));
  if (args[0] === 'revise') {
    const changes = await inspectArtifactFile(root, option(args, 'changes'));
    return reviseStoryPlan(root, { fromId: option(args, 'from'), changes: await readJson(changes.path) });
  }
  const inspected = await inspectArtifactFile(root, option(args, 'input'));
  const input = await readJson(inspected.path);
  return createStoryPlan(root, input);
}
