import { resolve } from 'node:path';
import { option } from './args.js';
import { repairLegacySourceFactLineage } from '../services/legacy-source-fact-lineage-repair-service.js';

export async function runRepairLegacySourceFactLineage(args) {
  return repairLegacySourceFactLineage(resolve(option(args, 'project')), {
    successorArtifactId: option(args, 'successor'),
    legacyArtifactId: option(args, 'legacy'),
    note: option(args, 'note')
  });
}
