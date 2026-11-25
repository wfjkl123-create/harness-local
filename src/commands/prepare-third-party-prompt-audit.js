import { resolve } from 'node:path';
import { option } from './args.js';
import { prepareThirdPartyPromptAudit } from '../services/third-party-prompt-audit-service.js';

export function runPrepareThirdPartyPromptAudit(args) {
  return prepareThirdPartyPromptAudit(resolve(option(args, 'project')), option(args, 'segment'));
}
