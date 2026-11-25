import { isAbsolute, relative, resolve, sep } from 'node:path';

/** Resolve a project-relative path and refuse anything outside the project. */
export function insideProject(root, relativePath) {
  if (typeof relativePath !== 'string' || !relativePath.trim() || isAbsolute(relativePath)) throw new Error(`path must be project-relative: ${relativePath}`);
  const absolute = resolve(root, relativePath);
  const rel = relative(resolve(root), absolute);
  if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new Error(`path escapes the project: ${relativePath}`);
  return absolute;
}

export function safeKey(value, label) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value ?? '')) throw new Error(`${label} must be a short key`);
  return value;
}
