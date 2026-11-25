// An explicit per-segment map is authoritative. Missing entries fail closed so
// a partly migrated batch cannot silently fall back to stale fixed-name files.
export function selectedExecutionPackageId(spec, segmentId) {
  const scope = spec?.executionScope ?? {};
  if (Object.hasOwn(scope, 'executionPackageArtifactIdsBySegment')) {
    const map = scope.executionPackageArtifactIdsBySegment;
    if (!map || typeof map !== 'object' || Array.isArray(map)) throw new Error('executionPackageArtifactIdsBySegment must be an object');
    if (!Object.hasOwn(map, segmentId)) throw new Error('executionPackageArtifactIdsBySegment has no explicit package for this segment');
    const id = map[segmentId];
    if (typeof id !== 'string' || id.trim() === '') throw new Error('selected execution package id must be a non-empty string');
    return id;
  }
  if (Object.hasOwn(scope, 'executionPackageArtifactId')) {
    const id = scope.executionPackageArtifactId;
    if (typeof id !== 'string' || id.trim() === '') throw new Error('executionScope.executionPackageArtifactId must be a non-empty string');
    return id;
  }
  return null;
}
