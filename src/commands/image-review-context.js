import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import { option } from './args.js';
import { inspectArtifactFile } from '../services/artifact-file-service.js';
import { prepareImageReviewContext } from '../services/image-review-context-service.js';

export async function runImageReviewContext(args) {
  const root = resolve(option(args, 'project'));
  const input = await inspectArtifactFile(root, option(args, 'input'));
  return prepareImageReviewContext(root, JSON.parse(await readFile(input.path, 'utf8')));
}
