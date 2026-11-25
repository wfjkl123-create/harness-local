import { resolve } from 'node:path';
import { option } from './args.js';
import { prepareLibTvVideoCanvas } from '../services/libtv-video-generation-service.js';
import { inspectSourceModificationExecutionPackage, sourceModificationModeType, sourceModificationPackageModel } from '../services/source-modification-execution-service.js';

/**
 * Uploads and creates a reviewable source-edit node only. It never runs it.
 * Without --model it follows the compiled package (Seedance 2.0 VIP mixed2video
 * by default; Seedance 2.5 videoEdit2video only when the unit chose it).
 */
export async function runPrepareSourceModificationLibTvCanvas(args, options = {}) {
  const root = resolve(option(args, 'project'));
  const executionUnitId = option(args, 'execution-unit');
  const projectUuid = option(args, 'libtv-project');
  const nodeName = option(args, 'node-name');
  const model = option(args, 'model', { required: false }) ?? await sourceModificationPackageModel(root, executionUnitId);
  sourceModificationModeType(model);
  return prepareLibTvVideoCanvas(root, { segmentId: executionUnitId, projectUuid, nodeName, model }, {
    ...options,
    inspect: (_root, requestedUnitId, inspectOptions) => inspectSourceModificationExecutionPackage(root, requestedUnitId, inspectOptions)
  });
}
