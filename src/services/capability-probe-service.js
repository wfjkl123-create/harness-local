import { readFile, stat } from 'node:fs/promises';
import { readJson, writeJsonAtomic } from '../storage/json-store.js';
import { sha256File } from '../storage/checksum.js';
import { withProjectLock } from '../storage/project-lock.js';
import { validateProbe, probeVerdict, probeCoverage } from '../domain/capability-probe.js';
import { insideProject } from './source-chain-paths.js';

const STORE = 'probes/capability-probes.json';

export async function readProbes(root) {
  try { return (await readJson(insideProject(root, STORE))).probes ?? []; }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}

export async function recordProbe(root, inputRel) {
  const probe = JSON.parse(await readFile(insideProject(root, inputRel), 'utf8'));
  const errors = validateProbe(probe);
  if (errors.length) throw new Error(`invalid probe: ${errors.join('; ')}`);
  const outputPath = insideProject(root, probe.output);
  await stat(outputPath);
  return withProjectLock(root, async () => {
    const probes = await readProbes(root);
    if (probes.some(p => p.id === probe.id)) throw new Error(`probe ${probe.id} already recorded`);
    const record = { ...probe, outputSha256: await sha256File(outputPath), verdict: probeVerdict(probe), recordedAt: new Date().toISOString() };
    await writeJsonAtomic(insideProject(root, STORE), { probes: [...probes, record] });
    return { kind: 'capability_probe', id: record.id, verdict: record.verdict, platform: record.platform, model: record.model, route: record.route };
  });
}

export async function checkProbe(root, target) {
  return { kind: 'capability_probe_check', ...target, ...probeCoverage(await readProbes(root), target) };
}
