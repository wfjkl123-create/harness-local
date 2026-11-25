import { realpath, stat, readFile } from 'node:fs/promises';
import { resolve, relative, isAbsolute, sep } from 'node:path';
import { createHash } from 'node:crypto';

const safePart = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(value) && value !== '..';
const inside = (root, file) => { const p = relative(root, file); return p !== '..' && !p.startsWith(`..${sep}`) && !isAbsolute(p); };
const digest = value => createHash('sha256').update(value).digest('hex');

async function inspect(path, root) {
  try {
    const actual = await realpath(path);
    const metadata = await stat(actual);
    if (!metadata.isFile() || metadata.size > 512 * 1024) return { path, status: 'invalid_file' };
    const bytes = await readFile(actual);
    if (bytes.length > 512 * 1024) return { path, status: 'invalid_file' };
    return { path, realPath: actual, status: 'readable', sha256: digest(bytes), bytes: bytes.length,
      sharedTarget: !inside(await realpath(root), actual) };
  } catch (error) {
    return { path, status: error.code === 'ENOENT' ? 'missing' : 'unreadable' };
  }
}

export async function auditSkillRouting({ roots, routes, baseline = null }) {
  if (!roots || typeof roots !== 'object' || !Array.isArray(routes) || routes.length > 64) throw new Error('explicit skill roots and at most 64 routes are required');
  const rootEntries = Object.entries(roots);
  if (!rootEntries.length || rootEntries.length > 16 || rootEntries.some(([key, path]) => !safePart(key) || typeof path !== 'string' || !isAbsolute(path))) throw new Error('skill roots require safe keys and absolute paths');
  const ids = new Set();
  for (const route of routes) {
    if (!safePart(route.id) || ids.has(route.id) || !Array.isArray(route.directories) || !route.directories.length || route.directories.length > 8 || route.directories.some(d => !safePart(d))
      || !Object.hasOwn(roots, route.preferredRoot) || !route.directories.includes(route.preferredDirectory)) throw new Error('invalid or duplicate skill route');
    ids.add(route.id);
  }
  if (baseline && (baseline.kind !== 'workflow_skill_routing_audit' || !Array.isArray(baseline.routes)
    || baseline.routes.some(r => !safePart(r.id)) || new Set(baseline.routes.map(r => r.id)).size !== baseline.routes.length)) throw new Error('baseline must be a skill routing audit with unique route ids');
  const rows = [];
  for (const route of routes) {
    const candidates = [];
    for (const [rootId, root] of rootEntries) for (const directory of [...new Set(route.directories)]) {
      const value = await inspect(resolve(root, directory, 'SKILL.md'), root);
      if (value.status !== 'missing' || (rootId === route.preferredRoot && directory === route.preferredDirectory)) candidates.push({ rootId, directory, ...value });
    }
    const selected = candidates.find(c => c.rootId === route.preferredRoot && c.directory === route.preferredDirectory);
    const readable = candidates.filter(c => c.status === 'readable');
    const issues = [];
    if (selected.status !== 'readable') issues.push('preferred_skill_unavailable');
    if (readable.some(c => selected.sha256 && c.sha256 !== selected.sha256)) issues.push('different_copies_require_scope_review');
    if (candidates.some(c => ['unreadable', 'invalid_file'].includes(c.status))) issues.push('candidate_not_inspectable');
    const old = baseline?.routes.find(r => r.id === route.id);
    if (old && old.selected?.path !== selected.path) issues.push('preferred_route_changed');
    if (old?.selected?.sha256 && selected.sha256 && old.selected.sha256 !== selected.sha256) issues.push('preferred_content_changed');
    rows.push({ id: route.id, selected, candidates, issues,
      baselineComparison: !baseline ? 'not_requested' : !old ? 'route_not_in_baseline' : 'compared',
      distinctPhysicalFiles: new Set(readable.map(c => c.realPath)).size });
  }
  return { schemaVersion: 1, kind: 'workflow_skill_routing_audit', readOnly: true,
    routeMeaning: 'configured_preferred_path_not_proof_of_agent_usage', automaticAction: 'none',
    counts: { routes: rows.length, routesWithIssues: rows.filter(r => r.issues.length).length }, routes: rows,
    limitations: ['Entry SKILL.md only; referenced files and plugin inventories are not scanned.', 'Different copies can be intentional; review scope before merging.', 'No installation, synchronization, deletion or task authorization is performed.'] };
}
