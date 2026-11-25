import { resolve } from 'node:path';
import { option } from './args.js';
import { prepareMechanicalLibTvCanvas } from '../services/mechanical-asset-prompt-service.js';

/** Prepares only a LibTV review canvas; it never adds --run or submits video generation. */
export function runPrepareMechanicalLibTvCanvas(args) {
  return prepareMechanicalLibTvCanvas(resolve(option(args, 'project')), {
    projectUuid: option(args, 'libtv-project')
  });
}
