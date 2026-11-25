import { resolve } from 'node:path';
import { option } from './args.js';
import { reconcileCharacterStateScopes } from '../services/character-state-scope-reconciliation-service.js';

export async function runReconcileCharacterStateScopes(args) {
  return reconcileCharacterStateScopes(resolve(option(args, 'project')), { apply: args.includes('--apply') });
}
