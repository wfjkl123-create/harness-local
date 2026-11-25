// Registration is transport readiness, not a judgement about media content.
// The CLI consumes a non-empty mixedList before the typed lists.
export function inspectLibTvReferenceRegistration(params, model) {
  if (!/^Seedance 2\.0(?:\b|$)/.test(model ?? '')) return { status: 'NOT_APPLICABLE', pending: [], contentRejectionConfirmed: false };
  const mixed = Array.isArray(params?.mixedList) && params.mixedList.length > 0;
  const refs = mixed ? params.mixedList : ['image', 'video', 'audio'].flatMap(mediaType =>
    (Array.isArray(params?.[`${mediaType}List`]) ? params[`${mediaType}List`] : []).map(item => ({ ...item, mediaType })));
  const pending = refs.filter(item => !(
    typeof item?.assetId === 'string' && item.assetId.trim()
    || item?.mediaType === 'image' && item.compliantExempt === true
  )).map(item => ({ nodeId: item?.nodeId ?? null, label: item?.label ?? null, mediaType: item?.mediaType ?? null }));
  return { status: pending.length ? 'REGISTRATION_REQUIRED' : 'REGISTERED', pending, contentRejectionConfirmed: false };
}

export function classifyLibTvSubmissionFailure(stderr) {
  const text = String(stderr ?? '');
  const network = /ECONNRESET|ENOTFOUND|ETIMEDOUT|fetch failed|before secure TLS connection/i.test(text);
  const registration = /createThirdAsset|runSeedanceComplianceCheck/i.test(text);
  const category = network && registration ? 'ASSET_REGISTRATION_NETWORK_FAILURE'
    : network ? 'NETWORK_FAILURE' : /合规|compliance/i.test(text) ? 'COMPLIANCE_UNRESOLVED' : 'UNKNOWN';
  return { category, contentRejectionConfirmed: false, taskCreationConfirmed: false };
}
