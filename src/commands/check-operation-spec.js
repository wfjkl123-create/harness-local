import { resolve } from 'node:path';
import { option } from './args.js';
import { readScopedJson } from '../services/context-evidence-service.js';
import { assertProjectState } from '../domain/project-state.js';
import { readOperationSpec, checkOperationSpec } from '../services/operation-spec-service.js';

export async function runCheckOperationSpec(args) {
  const root = resolve(option(args, 'project'));
  const state = assertProjectState((await readScopedJson(root, 'project-state.json')).value);
  const context = await readOperationSpec(root, state.projectId);
  if (context.status !== 'recorded') throw new Error('operation spec is not recorded; recover existing decisions first');
  const proposal = (await readScopedJson(root, option(args, 'proposal'))).value;
  const result = checkOperationSpec(context.spec, proposal);
  if (result.status === 'blocked') throw new Error(JSON.stringify(result));
  return { ...result, specSha256: context.sha256, specRevision: context.spec.revision };
}
