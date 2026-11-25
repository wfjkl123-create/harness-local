import { readFile, realpath, stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { sha256Text } from '../storage/checksum.js';

export const MAX_CONTEXT_JSON_BYTES = 512 * 1024;
export const MAX_CONTEXT_STATE_BYTES = 32 * 1024 * 1024;

// Recovery is read-only: never claim checkpoints, recover journals, call a
// provider, initialize an old ledger, or convert a historical approval to consent.
export async function readScopedJson(projectRoot, relativePath, { optional = false, maxBytes = MAX_CONTEXT_JSON_BYTES } = {}) {
  const root = await realpath(resolve(projectRoot));
  const requested = resolve(root, relativePath);
  const inside = candidate => {
    const rel = relative(root, candidate);
    return rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
  };
  if (!inside(requested)) throw new Error('context evidence must stay inside project root');
  let actual;
  try { actual = await realpath(requested); }
  catch (error) { if (optional && error.code === 'ENOENT') return null; throw error; }
  if (!inside(actual)) throw new Error('context evidence must not escape project root');
  const info = await stat(actual);
  if (!info.isFile() || info.size > maxBytes) throw new Error('context JSON must be a regular file within the size limit');
  const bytes = await readFile(actual, 'utf8');
  if (Buffer.byteLength(bytes) > maxBytes) throw new Error('context JSON grew past the size limit');
  let value;
  try { value = JSON.parse(bytes); } catch { throw new Error('context evidence must contain valid JSON'); }
  return { value, bytes, path: relativePath, sha256: sha256Text(bytes) };
}

