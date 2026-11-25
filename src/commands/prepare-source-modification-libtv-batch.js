import { resolve } from 'node:path';
import { option } from './args.js';
import { prepareSourceModificationCanvasBatch } from '../services/source-modification-canvas-batch-service.js';

export function runPrepareSourceModificationLibTvBatch(args, options = {}) {
  const root = resolve(option(args, 'project'));
  const projectUuid = option(args, 'libtv-project');
  const suppliedUnitIds = Array.from({ length: 8 }, (_, index) => option(args, `unit-${String(index + 1).padStart(3, '0')}`, { required: false }))
    .filter(Boolean);
  const unitIds = suppliedUnitIds.length > 0
    ? suppliedUnitIds
    : ['segment-001-unit-001', 'segment-001-unit-002', 'segment-001-unit-003', 'segment-001-unit-004'];
  const nodeNames = Object.fromEntries(unitIds.map((unitId, index) => [
    unitId,
    option(args, `node-${String(index + 1).padStart(3, '0')}`)
  ]));
  return prepareSourceModificationCanvasBatch(root, {
    projectUuid,
    nodeNames,
    unitIds,
    model: option(args, 'model', { required: false })
  }, {
    ...options,
    reuseExistingSources: options.reuseExistingSources === true || args.includes('--reuse-existing-sources'),
    reuseExistingImages: options.reuseExistingImages === true || args.includes('--reuse-existing-images') || args.includes('--reuse-existing-sources'),
    reuseExistingControls: options.reuseExistingControls === true || args.includes('--reuse-existing-controls') || args.includes('--reuse-existing-sources')
  });
}
