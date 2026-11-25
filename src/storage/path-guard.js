// A path built as `${root}/...` with a missing root becomes "undefined/..." and
// would otherwise be created silently under the current working directory.
const MISSING_VALUE_SEGMENTS = new Set(['undefined', 'null', 'NaN', '[object Object]']);

export function assertWritablePath(path) {
  if (typeof path !== 'string' || !path.trim()) throw new TypeError('write path must be a non-empty string');
  const segment = path.split(/[\\/]/).find(value => MISSING_VALUE_SEGMENTS.has(value));
  if (segment) {
    throw new Error(`write path contains "${segment}" segment, likely built from a missing project root: ${path.split(/[\\/]/).slice(-3).join('/')}`);
  }
  return path;
}
