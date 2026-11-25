import { resolve } from 'node:path';
import { option } from './args.js';
import { executeThirdPartyPromptAudit } from '../services/third-party-prompt-audit-service.js';

export function runThirdPartyPromptAudit(args, options = {}) {
  if (!args.includes('--live')) throw new Error('run-third-party-prompt-audit requires --live');
  return executeThirdPartyPromptAudit(resolve(option(args, 'project')), { approvalId: option(args, 'approval') }, options);
}
