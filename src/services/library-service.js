import { copyFile, mkdir, readdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { readJson, writeJsonAtomic } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { sha256File } from './video-source-diff-service.js';

// Cross-project library of approved characters, scenes, products and voices, so a
// series does not re-cast or re-draw the same person for every film
// (改进清单第 4 项; ViMax / MovieAgent keep a per-character folder of references and voice).
// Files are copied in, never moved; an entry records where each file came from.

export const LIBRARY_KINDS = Object.freeze({ character: '人物', scene: '场景', product: '产品', voice: '音色' });
const NAME = /^[^\\/:*?"<>|]{1,40}$/;

function entryDir(libraryRoot, kind, name) {
  if (!Object.hasOwn(LIBRARY_KINDS, kind)) throw new Error(`--kind must be one of ${Object.keys(LIBRARY_KINDS).join(', ')}`);
  const clean = String(name ?? '').trim();
  if (!NAME.test(clean) || clean === '.' || clean === '..') throw new Error('--name must be 1–40 characters without / \\ : * ? " < > |');
  return { dir: join(libraryRoot, kind, clean), name: clean };
}

/** Add files to an entry. Same content is not copied twice; a different file with a taken name gets a numbered name. */
export async function libraryAdd(libraryRoot, { kind, name, files, project, note, tags = [] }) {
  if (!Array.isArray(files) || !files.length) throw new Error('at least one --file is required');
  if (typeof note !== 'string' || !note.trim()) throw new Error('--note must say what this is and that it was approved (e.g. "背背佳系列女主，11-17 用户采用")');
  const { dir, name: clean } = entryDir(libraryRoot, kind, name);
  for (const f of files) if (!existsSync(f)) throw new Error(`file not found: ${f}`);
  await mkdir(dir, { recursive: true });
  return withProjectLock(libraryRoot, async () => {
    const manifestPath = join(dir, 'entry.json');
    const entry = existsSync(manifestPath) ? await readJson(manifestPath) : { kind, kindLabel: LIBRARY_KINDS[kind], name: clean, files: [], notes: [], tags: [] };
    const added = [];
    for (const source of files) {
      const sha256 = await sha256File(source);
      if (entry.files.some(f => f.sha256 === sha256)) continue;
      let target = basename(source);
      for (let n = 2; existsSync(join(dir, target)); n += 1) target = `${basename(source, extname(source))}-${n}${extname(source)}`;
      await copyFile(source, join(dir, target));
      const record = { file: target, sha256, source: resolve(source), project: project ?? null, addedAt: new Date().toISOString() };
      entry.files.push(record); added.push(record);
    }
    entry.notes.push({ note: note.trim(), project: project ?? null, at: new Date().toISOString() });
    entry.tags = [...new Set([...entry.tags, ...tags.map(t => t.trim()).filter(Boolean)])];
    await writeJsonAtomic(manifestPath, entry);
    return { kind: 'library_add', entry: `${kind}/${clean}`, added: added.map(a => a.file), skippedDuplicates: files.length - added.length, totalFiles: entry.files.length };
  });
}

/** List entries, optionally by kind and a text match on name, tags and notes. */
export async function libraryList(libraryRoot, { kind, query } = {}) {
  if (!existsSync(libraryRoot)) return { kind: 'library_list', entries: [] };
  const kinds = kind ? [kind] : Object.keys(LIBRARY_KINDS);
  if (kind && !Object.hasOwn(LIBRARY_KINDS, kind)) throw new Error(`--kind must be one of ${Object.keys(LIBRARY_KINDS).join(', ')}`);
  const q = query ? String(query).toLowerCase() : null;
  const entries = [];
  for (const k of kinds) {
    const base = join(libraryRoot, k);
    if (!existsSync(base)) continue;
    for (const d of await readdir(base, { withFileTypes: true })) {
      if (!d.isDirectory() || !existsSync(join(base, d.name, 'entry.json'))) continue;
      const entry = JSON.parse(await readFile(join(base, d.name, 'entry.json'), 'utf8'));
      const haystack = [entry.name, ...entry.tags, ...entry.notes.map(n => n.note)].join(' ').toLowerCase();
      if (q && !haystack.includes(q)) continue;
      entries.push({ entry: `${k}/${entry.name}`, kindLabel: entry.kindLabel, files: entry.files.map(f => `library/${k}/${entry.name}/${f.file}`), tags: entry.tags, notes: entry.notes.map(n => n.note), projects: [...new Set(entry.files.map(f => f.project).filter(Boolean))] });
    }
  }
  return { kind: 'library_list', entries };
}
