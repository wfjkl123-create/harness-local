import { mkdir, rename, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { dirname } from 'node:path';
import { assertWritablePath } from './path-guard.js';

export async function writeTextAtomic(path, value) {
  assertWritablePath(path);
  if (typeof value !== 'string') throw new TypeError('text value must be a string');
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(temporary, value, { mode: 0o600 });
  await rename(temporary, path);
}
