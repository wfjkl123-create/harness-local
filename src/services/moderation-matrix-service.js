import { readFile } from 'node:fs/promises';
import { readJson, writeJsonAtomic } from '../storage/json-store.js';
import { sha256File } from '../storage/checksum.js';
import { withProjectLock } from '../storage/project-lock.js';
import { validateObservation, summarize } from '../domain/moderation-matrix.js';
import { insideProject } from './source-chain-paths.js';

const STORE = 'knowledge/capabilities/moderation-matrix.json';

async function readAll(harnessRoot) {
  try { return (await readJson(insideProject(harnessRoot, STORE))).observations ?? []; }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}

/** Evidence paths are relative to the Harness root (e.g. projects/<name>/...). */
export async function recordModeration(harnessRoot, inputRel) {
  const o = JSON.parse(await readFile(insideProject(harnessRoot, inputRel), 'utf8'));
  const errors = validateObservation(o);
  if (errors.length) throw new Error(`invalid moderation observation: ${errors.join('; ')}`);
  for (const e of o.evidence) {
    const actual = await sha256File(insideProject(harnessRoot, e.path));
    if (actual !== e.sha256) throw new Error(`evidence changed or wrong sha: ${e.path}`);
  }
  return withProjectLock(harnessRoot, async () => {
    const all = await readAll(harnessRoot);
    if (all.some(x => x.id === o.id)) throw new Error(`observation ${o.id} already recorded`);
    await writeJsonAtomic(insideProject(harnessRoot, STORE), { note: '观察记录，不是规则；推广为规则需人工批准', observations: [...all, { ...o, recordedAt: new Date().toISOString() }] });
    return { kind: 'moderation_observation', id: o.id, recorded: true };
  });
}

export async function queryModeration(harnessRoot, filters) {
  return { kind: 'moderation_matrix', status: 'observation_only', rows: summarize(await readAll(harnessRoot), filters) };
}
