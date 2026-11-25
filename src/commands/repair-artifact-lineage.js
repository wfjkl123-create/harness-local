import { repairSingleCompiledPromptMissingScope } from '../services/compiled-prompt-scope-repair-service.js';
import { resolve } from 'node:path';
import { option } from './args.js';
import { repairLegacyCrossScopeSupersession, repairCanonicalSourceCrossStageSupersession, repairCompiledPromptStageChain, repairMechanicalPromptScope, repairMissingAssetSupersession } from '../services/artifact-lineage-repair-service.js';

export async function runRepairArtifactLineage(args) {
  if (args.includes('--single-compiled-prompt-scope')) {
    if (args.some(arg => ['--missing-asset-supersession', '--mechanical-prompt-scope', '--compiled-prompt-chain', '--canonical-source-stage'].includes(arg))) {
      throw new Error('choose exactly one artifact lineage repair mode');
    }
    return repairSingleCompiledPromptMissingScope(resolve(option(args, 'project')), {
      inputPath: option(args, 'input'), note: option(args, 'note')
    });
  }
  if (args.includes('--missing-asset-supersession')) return repairMissingAssetSupersession(resolve(option(args, 'project')), {
    artifactId: option(args, 'artifact'),
    priorArtifactId: option(args, 'prior'),
    expectedArtifactSha256: option(args, 'artifact-sha'),
    expectedPriorSha256: option(args, 'prior-sha'),
    note: option(args, 'note')
  });
  if (args.includes('--mechanical-prompt-scope')) return repairMechanicalPromptScope(resolve(option(args, 'project')), {
    packageId: option(args, 'package'),
    priorIds: option(args, 'priors').split(','),
    note: option(args, 'note')
  });
  if (args.includes('--compiled-prompt-chain')) return repairCompiledPromptStageChain(resolve(option(args, 'project')), {
    segmentId: option(args, 'segment'),
    compiledIds: option(args, 'compiled').split(','),
    canonicalId: option(args, 'canonical'),
    note: option(args, 'note')
  });
  if (args.includes('--canonical-source-stage')) return repairCanonicalSourceCrossStageSupersession(resolve(option(args, 'project')), {
    artifactId: option(args, 'artifact'), priorArtifactId: option(args, 'prior'), note: option(args, 'note')
  });
  return repairLegacyCrossScopeSupersession(resolve(option(args, 'project')), {
    artifactId: option(args, 'artifact'),
    priorArtifactId: option(args, 'prior'),
    segmentAliasPath: option(args, 'segment-alias'),
    note: option(args, 'note')
  });
}
