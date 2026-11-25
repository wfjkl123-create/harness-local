import { resolve } from 'node:path';
import { option } from './args.js';
import { readJson } from '../storage/json-store.js';
import { recordDelegatedGptPromptAudit } from '../services/third-party-prompt-audit-service.js';

/** Records a separate Codex GPT auditor's structured clean-context result. */
export async function runRecordDelegatedGptPromptAudit(args) {
  const root = resolve(option(args, 'project'));
  const inputPath = resolve(root, option(args, 'input'));
  return recordDelegatedGptPromptAudit(root, await readJson(inputPath));
}
