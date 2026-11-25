import { resolve } from 'node:path';
import { option } from './args.js';
import { readJson } from '../storage/json-store.js';
import { persistThirdPartyPromptAuditApproval } from '../services/third-party-prompt-audit-service.js';

export async function runApproveThirdPartyPromptAudit(args) {
  const root = resolve(option(args, 'project'));
  return persistThirdPartyPromptAuditApproval(root, await readJson(resolve(option(args, 'input'))));
}
