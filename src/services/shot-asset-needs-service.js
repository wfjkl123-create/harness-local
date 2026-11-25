// Optional, shot-derived image planning contract. It supplements the existing
// capability route; it never substitutes for required asset types or Gate 3.
function object(value, field) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`${field} must be an object`);
}

function ownership(record, responsibility) {
  const contract = record.subjectContract ?? {};
  const fields = responsibility === 'identity' || responsibility === 'wardrobe'
    ? ['characterId'] : responsibility === 'scene_geometry' ? ['sceneId']
      : ['characterId', 'propId', 'productId', 'sceneId'];
  const entries = [...fields, 'subjectId'].flatMap(field => [record[field], contract[field]].filter(value => value !== undefined).map(value => ({ field, value })));
  if (entries.some(entry => typeof entry.value !== 'string' || !entry.value.trim())) throw new TypeError('recorded asset subject ownership must be non-empty strings');
  const values = new Set(entries.map(entry => entry.value));
  if (values.size > 1) throw new Error('recorded asset subject ownership is ambiguous');
  return { id: entries[0]?.value, field: entries.find(entry => entry.field !== 'subjectId')?.field ?? 'subjectId' };
}

function assertRoutedSubject(need, owner, routedShots) {
  for (const shotId of need.shotIds) {
    const shot = routedShots.get(shotId);
    const field = need.responsibility === 'identity' || need.responsibility === 'wardrobe' ? 'characterIds'
      : need.responsibility === 'scene_geometry' ? 'sceneId'
        : ({ characterId: 'characterIds', propId: 'propIds', productId: 'productIds', sceneId: 'sceneId' })[owner.field];
    if (field && shot[field] !== undefined) {
      if (field === 'sceneId' ? shot[field] !== need.subjectId
        : !Array.isArray(shot[field]) || !shot[field].includes(need.subjectId)) {
        throw new Error(`shot asset need ${need.id} subject is absent from routed shot ${shotId}`);
      }
    } else if (need.responsibility === 'story_state' && owner.field === 'subjectId') {
      const declared = ['characterIds', 'propIds', 'productIds'].flatMap(key => Array.isArray(shot[key]) ? shot[key] : []);
      if (shot.sceneId !== undefined) declared.push(shot.sceneId);
      if (declared.length > 0 && !declared.includes(need.subjectId)) throw new Error(`shot asset need ${need.id} subject is absent from routed shot ${shotId}`);
    }
  }
}

export function validateShotAssetNeeds(needs, irs, capabilityManifest, reusableAssets = []) {
  if (needs === undefined) return null;
  object(needs, 'shotAssetNeeds');
  if (needs.kind !== 'shot_asset_needs_v1' || !Array.isArray(needs.requirements) || needs.requirements.length === 0) {
    throw new TypeError('shotAssetNeeds requires non-empty shot_asset_needs_v1 requirements');
  }
  if (!capabilityManifest || needs.storyPlanId !== capabilityManifest.storyPlanId
    || needs.storyPlanSha256 !== capabilityManifest.storyPlanSha256) {
    throw new Error('shotAssetNeeds must bind the verified capability story plan ID and SHA');
  }
  const routedShots = new Map((capabilityManifest.shots ?? []).map(shot => [shot.shotId, shot]));
  const ids = new Set();
  const covered = new Set();
  const sources = new Map();
  for (const need of needs.requirements) {
    object(need, 'shotAssetNeeds requirement');
    for (const field of ['id', 'subjectId', 'profileId', 'viewOrState', 'reason']) {
      if (typeof need[field] !== 'string' || !need[field].trim()) throw new TypeError(`shotAssetNeeds.${field} must be non-empty`);
    }
    if (ids.has(need.id)) throw new Error(`duplicate shot asset need: ${need.id}`);
    ids.add(need.id);
    if (!Array.isArray(need.shotIds) || need.shotIds.length === 0 || new Set(need.shotIds).size !== need.shotIds.length
      || need.shotIds.some(id => !routedShots.has(id))) throw new Error(`shot asset need ${need.id} requires actual unique routed shot IDs`);
    if (!['identity', 'wardrobe', 'story_state', 'scene_geometry'].includes(need.responsibility)) {
      throw new Error('shot asset responsibility must be identity, wardrobe, story_state or scene_geometry; photography belongs to the shot');
    }
    const key = JSON.stringify([need.subjectId, need.profileId, need.viewOrState]);
    const source = JSON.stringify(need.disposition === 'generate' ? ['generate', need.atomicAssetId] : ['reuse', need.assetId, need.sha256]);
    if (sources.has(key) && sources.get(key) !== source) throw new Error(`shot asset need ${need.id} duplicates a view/state with different assets`);
    sources.set(key, source);
    if (need.disposition === 'generate') {
      const ir = irs.find(item => item.atomicAssetId === need.atomicAssetId);
      if (!ir || ir.profileId !== need.profileId
        || (ir.subjectContract.characterId ?? ir.subjectContract.sceneId ?? ir.subjectContract.propId ?? ir.subjectContract.productId ?? ir.subjectContract.shotId ?? ir.assetId) !== need.subjectId) {
        throw new Error(`shot asset need ${need.id} does not match its generated view/state`);
      }
      if (need.assetId !== undefined || need.sha256 !== undefined) throw new Error('generated shot asset need cannot declare a reused asset');
      assertRoutedSubject(need, ownership(ir, need.responsibility), routedShots);
      covered.add(ir.atomicAssetId);
    } else if (need.disposition === 'reuse') {
      if (!/^[a-f0-9]{64}$/.test(need.sha256 ?? '') || need.atomicAssetId !== undefined) throw new Error('reused shot asset need requires exact SHA and no generation ID');
      const asset = reusableAssets.find(item => item.id === need.assetId && item.sha256 === need.sha256 && item.status === 'locked');
      if (!asset || (asset.profileId ?? asset.assetType) !== need.profileId) throw new Error(`shot asset need ${need.id} requires a current locked exact-SHA asset with matching profile`);
      const owner = ownership(asset, need.responsibility);
      if (!owner.id) throw new Error(`shot asset need ${need.id} reused asset has missing recorded subject ownership`);
      if (owner.id !== need.subjectId) throw new Error(`shot asset need ${need.id} reused asset subject ownership mismatch`);
      assertRoutedSubject(need, owner, routedShots);
    } else throw new Error('shot asset disposition must be generate or reuse');
  }
  if (irs.some(ir => !covered.has(ir.atomicAssetId))) throw new Error('every generated image must have a shot-derived view/state need; remove unnecessary views');
  return structuredClone(needs);
}
