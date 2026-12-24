import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { sha256File } from './video-source-diff-service.js';
import { addPitfall, parsePitfalls } from '../domain/replication-residue.js';

// 所有复刻对话共用的一张坑表（用户 2026-12-24 点头）：一个对话踩的坑，别的对话下一次提交前就会被拦下来看。
// 1218 批验证过“糊脸才换得掉脸”，1221 批在另一个对话里没查到，又白花 283 积分。
export const PITFALL_FILE = fileURLToPath(new URL('../../docs/rules/lessons/replication-pitfalls.md', import.meta.url));

export async function loadPitfalls(file = PITFALL_FILE) {
  const rows = parsePitfalls(await readFile(file, 'utf8'));
  if (!rows.length) throw new Error(`坑表读不出内容：${file}`);
  return rows;
}

const sleep = ms => new Promise(done => setTimeout(done, ms));

/** Append one row; a lock folder keeps two sessions from overwriting each other. */
export async function recordPitfall(input, file = PITFALL_FILE) {
  const lock = `${file}.lock`;
  for (let i = 0; ; i += 1) {
    try { await mkdir(lock); break; } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const age = Date.now() - (await stat(lock).catch(() => ({ mtimeMs: Date.now() }))).mtimeMs;
      if (age > 30000) { await rm(lock, { recursive: true, force: true }); continue; } // left behind by a crashed run
      if (i > 50) throw new Error('坑表正被别的对话写，稍后再试');
      await sleep(100);
    }
  }
  try {
    const { id, markdown } = addPitfall(await readFile(file, 'utf8'), input);
    await writeFile(`${file}.tmp`, markdown);
    await rename(`${file}.tmp`, file);
    return { kind: 'film_pit_add', id, next: '其他复刻对话下一次提交前会被要求先看这一条' };
  } finally { await rm(lock, { recursive: true, force: true }); }
}

/** What is bound, as one comparable string: node id + address on LibTV, file content for 小云雀. */
export const packageMediaKey = pkg => JSON.stringify([pkg.images, pkg.videos, pkg.audios].map(list => (list ?? []).map(m => [m.nodeId ?? '', m.url ?? ''])));
export async function filesMediaKey({ images = [], videos = [], audios = [] }) {
  return JSON.stringify(await Promise.all([images, videos, audios].map(list => Promise.all(list.map(sha256File)))));
}
