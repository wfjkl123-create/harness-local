import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { dirname } from 'node:path';
import { assertWritablePath } from './path-guard.js';

export async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

export async function writeJsonAtomic(path, value) {
  assertWritablePath(path);
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  await renameReplacing(temporary, path);
}

// On Windows, replacing a file that another writer or reader has open fails
// briefly with EPERM/EACCES/EBUSY; POSIX rename never does.  Retry for a short
// while so concurrent atomic writes still end with one complete file.
async function renameReplacing(from, to) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      if (process.platform !== 'win32' || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || attempt >= 50) throw error;
      await new Promise(resolve => setTimeout(resolve, 10 + attempt * 5));
    }
  }
}
