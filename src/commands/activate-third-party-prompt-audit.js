import { resolve } from 'node:path';
import { option } from './args.js';
import { activateThirdPartyPromptAuditPolicy } from '../services/third-party-prompt-audit-service.js';

export function runActivateThirdPartyPromptAudit(args) {
  return activateThirdPartyPromptAuditPolicy(resolve(option(args, 'project')));
}
