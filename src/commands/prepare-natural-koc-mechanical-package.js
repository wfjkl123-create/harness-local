import { resolve } from 'node:path';
import { readJson } from '../storage/json-store.js';
import { option } from './args.js';
import { prepareNaturalKocMechanicalPackage } from '../services/natural-koc-mechanical-package-service.js';

export async function runPrepareNaturalKocMechanicalPackage(args) {
  const overridePath = option(args, 'execution-requirement-overrides', { required: false });
  return prepareNaturalKocMechanicalPackage(resolve(option(args, 'project')), {
    manifestPath: option(args, 'input'),
    faceIdentityDescription: option(args, 'face-description', { required: false }),
    model: option(args, 'model', { required: false }),
    enableSound: option(args, 'enable-sound', { required: false }),
    executionRequirementOverrides: overridePath ? await readJson(resolve(overridePath)) : undefined
  });
}
