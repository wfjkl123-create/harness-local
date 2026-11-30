// User, 2026-11-26: "以后所有的人物图和产品图都需要重新构建，除非是用已经构建好的图".
// Every image bound to a video node must be registered (film asset) with its role;
// character and product images must be registered as built (realism pipeline or a
// previously built library asset).
// User, 2026-11-29: scenes too — "所有我给你们的图片，无论是产品图、场景图还是人物图，都需要重新进行二次生成，
// 只有二次生成过才能拿去做视频" (a raw scene photo left the person and the room in two layers in 反重力).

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
    if (entry.built !== true) {
      findings.push({ level: 'BLOCK', code: 'asset_not_built', message: `${ASSET_ROLES[entry.role] ?? ''}图不是二次生成的（用户给的人物、产品、场景图和老图都只能当参考）：按分层真实感重建（先材质、纹理、肌理，再合成），或换成已构建好的图`, ref });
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
