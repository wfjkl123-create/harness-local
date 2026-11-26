// User, 2026-11-26: "以后所有的人物图和产品图都需要重新构建，除非是用已经构建好的图".
// Every image bound to a video node must be registered (film asset) with its role;
// character and product images must be registered as built (realism pipeline or a
// previously built library asset). Backgrounds may be the user's own picture.

export const ASSET_ROLES = Object.freeze({ character: '人物', product: '产品', scene: '背景' });

export function assetGateFindings(images, manifest) {
  const assets = manifest?.assets ?? {};
  const findings = [];
  for (const image of images ?? []) {
    const ref = `${image.nodeId ?? '?'} ${image.label ?? ''}`.trim();
    const entry = image.nodeId ? assets[image.nodeId] : undefined;
    if (!entry) {
      findings.push({ level: 'BLOCK', code: 'asset_unregistered', message: '这张图没有登记：先用 film asset 登记它是人物、产品还是背景；人物和产品必须是重新构建过的图', ref });
      continue;
    }
    if ((entry.role === 'character' || entry.role === 'product') && entry.built !== true) {
      findings.push({ level: 'BLOCK', code: 'asset_not_built', message: `${ASSET_ROLES[entry.role]}图不是重新构建的（用户原图、人台实拍、老图只能当身份层或形状层）：按分层真实感重建，或换成已构建好的图`, ref });
    }
  }
  return findings;
}

/** Fold extra findings into a preflight result, keeping its counters consistent. */
export function withFindings(preflight, extra) {
  if (!extra.length) return preflight;
  const findings = [...preflight.findings, ...extra];
  const blocks = findings.filter(({ level }) => level === 'BLOCK').length;
  return { ...preflight, findings, blocks, warnings: findings.length - blocks, pass: blocks === 0 };
}
