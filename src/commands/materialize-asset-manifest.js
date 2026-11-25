import { resolve } from 'node:path';
import { readJson } from '../storage/json-store.js';
import { option } from './args.js';
import { materializeApprovedAssetManifest } from '../services/asset-manifest-materialization-service.js';

export async function runMaterializeAssetManifest(args) {
  const supplementalPath = option(args, 'supplemental-bindings', { required: false });
  const responsibilityPath = option(args, 'responsibility-bindings', { required: false });
  return materializeApprovedAssetManifest(resolve(option(args, 'project')), option(args, 'segment'), {
    revise: args.includes('--revise'),
    axisEvidenceAssetId: option(args, 'axis-evidence-asset', { required: false }),
    ...(responsibilityPath ? { responsibilityBindings: await readJson(resolve(responsibilityPath)) } : {}),
    ...(supplementalPath ? { supplementalBindings: await readJson(resolve(supplementalPath)) } : {})
  });
}
