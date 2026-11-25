import { resolve } from 'node:path';
import { option } from './args.js';
import { resolveProjectInput } from './project-input.js';
import { readJson } from '../storage/json-store.js';
import { adoptLibTvManualCanvasGeneration } from '../services/libtv-manual-canvas-adoption-service.js';

export async function runAdoptLibTvManualCanvasGeneration(args, options = {}) {
  const root = resolve(option(args, 'project'));
  const input = await readJson(resolveProjectInput(root, option(args, 'input')));
  return adoptLibTvManualCanvasGeneration(root, input, options);
}
