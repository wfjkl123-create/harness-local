// Legacy plans and a single identity category retain their coverage rules.
// Mixing the new narrow category with another identity category requires owners.
export const SCOPED_IDENTITY_TYPES = Object.freeze([
  'character_board', 'character_reference_three_panel', 'character_identity_material_board_v1',
  'character_identity_single_view', 'character_front_face_closeup_v1'
]);

export function resolveCharacterIdentityScope(plan) {
  const entries = plan?.assetPlan ?? [];
  const requiredIdentities = entries.filter(item => item.decision === 'required'
    && SCOPED_IDENTITY_TYPES.includes(item.assetType));
  const mixedMaterialIdentity = requiredIdentities.some(item => item.assetType === 'character_identity_material_board_v1')
    && requiredIdentities.some(item => item.assetType !== 'character_identity_material_board_v1');
  if (!mixedMaterialIdentity && !entries.some(item => Object.hasOwn(item, 'characterIds'))) return null;
  const characters = new Map((plan.characters ?? []).map(c => [c.characterId, c]));
  const owners = new Map();
  const byType = new Map();
  for (const entry of entries) {
    const identity = SCOPED_IDENTITY_TYPES.includes(entry.assetType);
    const scoped = Object.hasOwn(entry, 'characterIds');
    if (scoped && (!identity || entry.decision !== 'required')) throw new Error('characterIds scope requires a required identity asset type');
    if (!identity || entry.decision !== 'required') continue;
    if (byType.has(entry.assetType)) throw new Error(`identity scope duplicates asset type ${entry.assetType}`);
    if (!Array.isArray(entry.characterIds) || !entry.characterIds.length) throw new Error(`identity scope missing characterIds for ${entry.assetType}`);
    const ids = new Set();
    for (const id of entry.characterIds) {
      if (typeof id !== 'string' || !characters.has(id)) throw new Error(`identity scope has undeclared character ${id}`);
      if (ids.has(id) || owners.has(id)) throw new Error(`identity scope overlaps character ${id}`);
      ids.add(id); owners.set(id, entry.assetType);
    }
    byType.set(entry.assetType, ids);
  }
  const shots = plan.shotPlanning?.mode === 'single_take'
    ? [plan.shotPlanning.continuousTakePlan ?? {}] : plan.shotPlanning?.shots ?? [];
  for (const id of new Set(shots.flatMap(s => s.visibleCharacterIds ?? s.characterIds
    ?? (plan.shotPlanning?.mode === 'single_take' ? [...characters.keys()] : [])))) {
    if (!characters.has(id)) throw new Error(`identity scope has undeclared visible character ${id}`);
    if (characters.get(id).identityAssetRequired !== false && !owners.has(id)) throw new Error(`identity scope missing visible character ${id}`);
  }
  return { owners, byType };
}

export function scopedIdentityTypes(scope, characterIds) {
  return [...new Set(characterIds.map(id => scope.owners.get(id)).filter(Boolean))];
}
