const SHA256 = /^[a-f0-9]{64}$/;

export function assertFirstFrameStateSelection(segment) {
  const fields = ['firstFrameAssetId', 'firstFrameAssetSha256', 'firstFrameProvenance'];
  if (fields.every(field => segment[field] === undefined)) return null;
  if (typeof segment.firstFrameAssetId !== 'string' || !segment.firstFrameAssetId.trim()
    || !SHA256.test(segment.firstFrameAssetSha256 ?? '')) throw new Error('first-frame selection requires exact asset ID and SHA');
  const provenance = segment.firstFrameProvenance;
  if (!provenance || typeof provenance.requestId !== 'string' || !provenance.requestId.trim()) throw new Error('first-frame selection requires provenance requestId');
  const prefixes = provenance.profileId === 'reviewed_static_reuse_v1'
    ? ['plan', 'toolReceipt', 'reviewedStaticReuse'] : ['plan', 'executionManifest', 'executionHistory'];
  if (provenance.profileId !== undefined && provenance.profileId !== 'reviewed_static_reuse_v1') throw new Error('unsupported first-frame provenance profile');
  for (const prefix of prefixes) {
    if (typeof provenance[`${prefix}Path`] !== 'string' || !provenance[`${prefix}Path`].trim()
      || !SHA256.test(provenance[`${prefix}Sha256`] ?? '')) throw new Error(`first-frame provenance requires ${prefix} path and SHA`);
  }
  return { assetId: segment.firstFrameAssetId, sha256: segment.firstFrameAssetSha256, provenance };
}
