import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile, stat } from 'node:fs/promises';
import { option } from './args.js';
import { auditSkillRouting } from '../services/skill-routing-audit-service.js';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const workflowSkillRoutes = [
  ['short-video-ad-asset-setup', 'userCodex', 'short-video-ad-asset-setup'],
  ['seedance2-prompt', 'userCodex', 'seedance2-prompt-skill'],
  ['libtv-review-and-rewrite', 'repository', 'libtv-review-and-rewrite'],
  ['koc-remake-orchestrator', 'repository', 'koc-remake-orchestrator'],
  ['hypit', 'userAgents', 'hypit'],
  ['code-review', 'userCodex', 'code-review'],
  ['darwin-skill', 'userCodex', 'darwin-skill'],
  ['neat-freak', 'userCodex', 'neat-freak']
].map(([id, preferredRoot, preferredDirectory]) => ({ id, preferredRoot, preferredDirectory, directories: [...new Set([id, preferredDirectory])] }));

export async function runAuditWorkflowSkills(args) {
  const allowed = new Set(['--baseline']);
  for (let i = 0; i < args.length; i++) {
    if (!allowed.has(args[i]) || !args[i + 1] || args[i + 1].startsWith('--')) throw new Error('usage: audit-workflow-skills [--baseline <prior-audit.json>]');
    i++;
  }
  const baselinePath = option(args, 'baseline', { required: false });
  let baseline = null;
  if (baselinePath) {
    const info = await stat(baselinePath);
    if (!info.isFile() || info.size > 2 * 1024 * 1024) throw new Error('baseline must be a JSON file under 2 MiB');
    const bytes = await readFile(baselinePath, 'utf8');
    if (Buffer.byteLength(bytes) > 2 * 1024 * 1024) throw new Error('baseline exceeds size limit');
    try { baseline = JSON.parse(bytes); } catch { throw new Error('baseline must contain valid JSON'); }
  }
  return auditSkillRouting({ roots: {
    userCodex: resolve(homedir(), '.codex/skills'), userAgents: resolve(homedir(), '.agents/skills'),
    repository: resolve(repositoryRoot, '.agents/skills'), repositoryClaude: resolve(repositoryRoot, '.claude/skills')
  }, routes: workflowSkillRoutes, baseline });
}
