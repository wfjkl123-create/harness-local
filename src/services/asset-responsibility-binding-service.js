import { verifySourceSegmentAssetReuse, isVerifiedSourceSegmentAssetReuse } from './source-segment-asset-reuse-service.js';
import { join } from 'node:path';
import { readJson } from '../storage/json-store.js';
import { verifyLockedArtifact } from './artifact-file-service.js';
import { requireMatchingAssetVisualAudit, REQUIRED_VISUAL_CHECKS } from '../domain/asset-visual-audit.js';
import { assertSourceFaceCrop } from '../domain/source-face-crop.js';

const ROLES = {
  identity_face_hair_only: {
    type: 'character_identity_single_view',
    responsibility: 'approved person identity, face and hair only; the prompt owns the approved shot-specific wardrobe and appearance changes',
    mustNotControl: ['wardrobe', 'body shape', 'body proportions', 'pose', 'expression timing', 'background', 'scene', 'first frame', 'camera', 'lighting', 'audio', 'product appearance', 'story action', 'color grade']
  },
  generated_source_visible_face_hair_identity: {
    type: 'character_identity_single_view', sourceType: 'character_front_face_closeup_v1',
    responsibility: 'approved generated reconstruction of recognizable source-visible face identity and hair silhouette only; unresolved high-frequency details are estimates, never recovered source facts',
    mustNotControl: ['wardrobe', 'body shape', 'body proportions', 'scene', 'background', 'first frame', 'pose', 'expression timing', 'camera', 'lighting', 'audio', 'unresolved skin texture as source fact', 'unseen hair detail as source fact', 'unresolved eye detail as source fact']
  },
  source_repaired_opening_canonical: {
    type: 'character_product_state',
    responsibility: 'exact approved source-repaired opening image owns original person identity, non-product wardrobe, original scene, fixed framing, opening pose, props and lighting; canonical product owns structure and texture, approved palette owns color',
    mustNotControl: ['product structure', 'canonical product texture', 'product color', 'new identity', 'new scene', 'motion clock', 'new sound']
  },
  source_repaired_scene_canonical: {
    type: 'character_product_state',
    responsibility: 'exact approved source-repaired shot image supplies original scene, fixed framing, opening pose, non-product wardrobe, bag and lighting only; first opening owns identity, canonical product owns structure and surface, palette owns color',
    mustNotControl: ['identity', 'new identity', 'product structure', 'product surface', 'canonical product texture', 'product color', 'action clock', 'target motion timing', 'sound', 'new sound']
  },
  wearing_scene_canonical: {
    type: 'character_product_state',
    responsibility: 'approved per-shot scene, fixed framing, opening pose, wardrobe state, bag position, garment color and existing surface details only; canonical product owns structure and the separate identity reference owns identity',
    mustNotControl: ['new identity', 'product structure', 'other shots scenes or poses', 'target motion timing', 'new sound']
  },
  depth_body_motion_only: {
    type: 'depth_video_reference',
    responsibility: 'derived monocular depth reference for body motion, relative body depth, pose and action timing only; approved wearing image alone controls framing and appearance',
    mustNotControl: ['camera movement', 'camera path', 'camera framing', 'framing', 'subject scale', 'identity', 'wardrobe', 'product structure', 'product surface', 'product color', 'scene', 'source subtitles and logos', 'final audio']
  },
  wearing_opening_canonical: {
    type: 'character_product_state', sourceType: 'product_wearing_reference',
    responsibility: 'approved existing source-visible person, non-product wardrobe, background, fixed framing and opening posture; garment color, wearing fit and existing surface-pattern state; canonical product alone controls structure',
    mustNotControl: ['new identity', 'unseen anatomy', 'product structure', 'new surface patterns', 'camera movement', 'action timing']
  },
  product_structure_without_color: {
    type: 'product_reference',
    responsibility: 'canonical product structure, material and immutable surface details only; requested colors belong to the approved palette and wearing-state references',
    mustNotControl: ['original reference color', 'identity', 'wardrobe', 'scene', 'camera', 'story action']
  },
  non_dialogue_action_timing: {
    type: 'timing_audio_reference',
    responsibility: 'action rhythm and reference trim window only; no source speech or music transfer',
    mustNotControl: ['source speech content', 'source music content', 'dialogue wording', 'speaker identity', 'final speaker timbre', 'visual identity', 'wardrobe', 'product appearance', 'scene', 'camera', 'framing']
  }
};

async function requireGeneratedSourceFaceHair(root, project, manifest, item, authorities, options = {}) {
  const story = authorities.find(a => a.artifact.type === 'story_plan');
  const contract = authorities.find(a => a.artifact.type === 'segment_contract' && a.artifact.segmentId === manifest.segmentId);
  for (const authority of [story, contract]) {
    const current = project.artifacts.filter(a => a.type === authority?.artifact.type && a.status === 'locked'
      && !a.invalidatedByScopeRevisionId && (a.type !== 'segment_contract' || a.segmentId === manifest.segmentId))
      .sort((a, b) => b.revision - a.revision);
    const historicalContract = options.allowHistoricalContractAuthority === true && authority?.artifact.type === 'segment_contract';
    if (!authority || (!historicalContract && current[0]?.id !== authority.artifact.id) || current[1]?.revision === current[0]?.revision) {
      throw new Error('generated face/hair requires latest exact story and segment contract');
    }
  }
  const asset = project.artifacts.find(a => a.id === item.id);
  if (!asset || asset.type !== 'project_asset' || asset.assetType !== 'character_front_face_closeup_v1'
    || asset.status !== 'locked' || asset.invalidatedByScopeRevisionId || asset.mediaKind !== 'image'
    || asset.generationInputAllowed !== true || asset.excludeFromGeneration === true || asset.generatedReconstruction !== true
    || asset.sourceFaceCrop || asset.sourceFaceCropVerified || asset.sha256 !== item.sha256
    || asset.lockedByReviewId !== item.lockedByReviewId || asset.characterId !== item.characterId) {
    throw new Error('generated face/hair requires exact approved model-ready reconstruction, never native crop');
  }
  const eligible = project.artifacts.filter(a => a.type === 'project_asset' && a.assetType === asset.assetType
    && a.characterId === asset.characterId && a.status === 'locked' && !a.invalidatedByScopeRevisionId
    && a.generationInputAllowed === true && a.excludeFromGeneration !== true && a.generatedReconstruction === true);
  const current = eligible.filter(a => !eligible.some(next => next.supersedesArtifactId === a.id));
  if (current.length !== 1 || current[0].id !== asset.id) throw new Error('generated face/hair requires one current model-ready identity');
  await verifyLockedArtifact(root, asset);
  const parent = project.artifacts.find(a => a.id === asset.parentAcceptedImageId);
  if (!parent || parent.type !== 'project_asset' || parent.assetType !== 'character_front_face_closeup_v1'
    || parent.status !== 'locked' || parent.invalidatedByScopeRevisionId || parent.generatedReconstruction !== true
    || parent.characterId !== asset.characterId || parent.sha256 !== asset.sha256
    || parent.sha256 !== asset.parentAcceptedImageSha256 || parent.lockedByReviewId !== asset.parentAcceptedImageReviewId) {
    throw new Error('generated face/hair requires exact same-pixel accepted parent');
  }
  await verifyLockedArtifact(root, parent);
  for (const approved of [asset, parent]) {
    const audit = requireMatchingAssetVisualAudit(project, approved);
    const checks = new Set(audit.checkIds ?? []);
    if (audit.decision !== 'PASS' || !REQUIRED_VISUAL_CHECKS.character_front_face_closeup_v1.every(id => checks.has(id))
      || !['source_visible_face_hair_only', 'inferred_microdetail_not_fact_authority'].every(id => checks.has(id))) {
      throw new Error('generated face/hair requires exact front-face and reconstruction-boundary pixel PASS');
    }
    const review = await readJson(join(root, 'reviews', `${encodeURIComponent(approved.lockedByReviewId)}.json`));
    if (review.actor !== 'human' || review.decision !== 'approved') throw new Error('generated face/hair requires human image approval');
  }
  const input = asset.generationProvenance?.sourceInput;
  const source = project.artifacts.find(a => a.id === input?.artifactId);
  if (input?.tag !== 'Image1' || !source || source.type !== 'project_asset' || source.status !== 'locked' || source.invalidatedByScopeRevisionId
    || source.sha256 !== input.sha256 || source.path !== input.path || source.characterId !== asset.characterId) {
    throw new Error('generated face/hair source crop binding mismatch');
  }
  const crop = assertSourceFaceCrop(source, project);
  if (crop.segmentId !== manifest.segmentId || crop.storyPlanId !== story.artifact.id
    || crop.storyPlanSha256 !== story.artifact.sha256 || crop.characterId !== asset.characterId) {
    throw new Error('generated face/hair source crop story/segment/character mismatch');
  }
  const shots = story.payload.shotPlanning?.shots?.filter(s => s.segmentId === manifest.segmentId) ?? [];
  if (!story.payload.characters?.some(c => c.characterId === asset.characterId)
    || !shots.some(s => (s.visibleCharacterIds ?? s.characterIds ?? []).includes(asset.characterId))) {
    throw new Error('generated face/hair character is not applicable to the approved segment');
  }
  await verifyLockedArtifact(root, source);
  requireMatchingAssetVisualAudit(project, source);
}

async function requireSourceRepairedOpening(root, project, manifest, item, authorities, options = {}) {
  const storyAuthority = authorities.find(a => a.artifact.type === 'story_plan');
  const contractAuthority = authorities.find(a => a.artifact.type === 'segment_contract' && a.artifact.segmentId === manifest.segmentId);
  for (const authority of [storyAuthority, contractAuthority]) {
    const current = project.artifacts.filter(a => a.type === authority?.artifact.type && a.status === 'locked'
      && !a.invalidatedByScopeRevisionId && (a.type !== 'segment_contract' || a.segmentId === manifest.segmentId))
      .sort((a, b) => b.revision - a.revision);
    const historicalContract = options.allowHistoricalContractAuthority === true && authority?.artifact.type === 'segment_contract';
    if (!authority || (!historicalContract && current[0]?.id !== authority.artifact.id) || current[1]?.revision === current[0]?.revision) {
      throw new Error('source repaired opening requires current exact story and segment contract authorities');
    }
  }
  const story = storyAuthority.payload;
  const contract = contractAuthority.payload;
  const constraints = contract.immutableConstraints ?? [];
  const productOnly = constraints.some(text => /(?:仅|只|only).*?(?:产品|商品|product|garment).*?(?:替换|修改|区域|replace|region)/iu.test(text));
  const originalProtected = constraints.some(text => /(?:原人物|original person|source person)/iu.test(text)
    && /(?:场景|scene)/iu.test(text) && /(?:保留|preserv)/iu.test(text));
  if (story.directorPlan?.transformMode !== 'local_edit'
    || story.creativeDecision?.referenceWorkflow?.referenceIntent !== 'source_modification'
    || !story.videoSegments?.some(unit => unit.segmentId === manifest.segmentId)
    || !productOnly || !originalProtected) throw new Error('source repaired opening requires approved product-only local edit preserving original people and scenes');
  await verifySourceSegmentAssetReuse(root, project, storyAuthority.artifact, story);
  const asset = project.artifacts.find(a => a.id === item.id && a.type === 'segment_asset' && a.status === 'locked'
    && !a.invalidatedByScopeRevisionId && (a.segmentId === manifest.segmentId || isVerifiedSourceSegmentAssetReuse(project, a, manifest.segmentId)) && a.assetType === 'character_product_state' && a.mediaKind === 'image');
  if (!asset || item.scope !== 'segment' || item.segmentId !== asset.segmentId || item.mediaKind !== 'image'
    || asset.sha256 !== item.sha256 || asset.lockedByReviewId !== item.lockedByReviewId
    || !contract.lockedInputs?.some(bound => bound.id === asset.id && bound.type === 'segment_asset' && bound.sha256 === asset.sha256)
    || !contract.assetResponsibilities?.[asset.id]) throw new Error('source repaired opening requires exact reviewed segment image bound by current contract');
  await verifyLockedArtifact(root, asset);
  requireMatchingAssetVisualAudit(project, asset);
  if (!manifest.items.some(a => a.type === 'product_reference' && a.status === 'locked')
    || !manifest.items.some(a => a.type === 'color_board' && a.status === 'locked')) {
    throw new Error('source repaired opening requires separate canonical product and color palette owners');
  }
}

export async function applyAssetResponsibilityBindings(root, project, manifest, input, options = {}) {
  if (input?.kind !== 'asset_responsibility_bindings_v1' || input.segmentId !== manifest.segmentId
    || !Array.isArray(input.bindings) || !Array.isArray(input.authorityBindings)) throw new Error('invalid asset responsibility binding contract');
  if (manifest.items.some(item => item.responsibilityRole === 'generated_source_visible_face_hair_identity'
    && !input.bindings.some(bound => bound.id === item.id && bound.role === item.responsibilityRole))) {
    throw new Error('generated face/hair declared role requires its explicit exact authority binding');
  }
  const authorities = [];
  for (const bound of input.authorityBindings) {
    const artifact = project.artifacts.find(a => a.id === bound.id);
    if (!artifact || artifact.status !== 'locked' || artifact.sha256 !== bound.sha256
      || artifact.lockedByReviewId !== bound.lockedByReviewId || !['story_plan', 'segment_contract'].includes(artifact.type)) throw new Error('responsibility authority binding must match a locked story plan or segment contract');
    await verifyLockedArtifact(root, artifact);
    authorities.push({ artifact, payload: await readJson(join(root, artifact.path)) });
  }
  const contract = authorities.find(a => a.artifact.type === 'segment_contract' && a.artifact.segmentId === manifest.segmentId)?.payload;
  if (!contract || !authorities.some(a => a.artifact.type === 'story_plan')) throw new Error('responsibility bindings require current locked story and segment contract authorities');
  if (options.allowHistoricalContractAuthority === true) {
    const segmentation = project.artifacts.filter(a => a.type === 'segmentation' && a.status === 'locked' && !a.invalidatedByScopeRevisionId).sort((a,b)=>b.revision-a.revision)[0];
    if (!segmentation || manifest.sourceArtifactIds?.segmentation !== segmentation.id || contract.segmentation?.id !== segmentation.id || contract.segmentation?.sha256 !== segmentation.sha256) throw new Error('historical responsibility verification requires unchanged current segmentation');
    await verifyLockedArtifact(root, segmentation);
    const story = authorities.find(a=>a.artifact.type === 'story_plan');
    const currentStory = project.artifacts.filter(a=>a.type === 'story_plan' && a.status === 'locked' && !a.invalidatedByScopeRevisionId).sort((a,b)=>b.revision-a.revision)[0];
    if (story.artifact.id !== currentStory?.id || story.artifact.sha256 !== currentStory?.sha256) throw new Error('historical responsibilities require exact same current Story');
  }
  const repeatedDepth = input.bindings.filter(b => b.role === 'depth_body_motion_only');
  let allowRepeatedDepth = false;
  if (repeatedDepth.length > 1) {
    const authority = authorities.find(a => a.artifact.type === 'story_plan');
    await verifySourceSegmentAssetReuse(root, project, authority.artifact, authority.payload);
    const shots = authority.payload.shotPlanning?.shots?.filter(s => s.segmentId === manifest.segmentId) ?? [];
    const entries = authority.payload.sourceSegmentAssetReuse?.entries ?? [];
    const currentContracts = project.artifacts.filter(a => a.type === 'segment_contract' && a.segmentId === manifest.segmentId && a.status === 'locked' && !a.invalidatedByScopeRevisionId).sort((a,b)=>b.revision-a.revision);
    const contractAuthority = authorities.find(a=>a.artifact.type === 'segment_contract' && a.artifact.segmentId === manifest.segmentId);
    const covered = new Set(), sourceSegments = new Set();
    allowRepeatedDepth = shots.length === repeatedDepth.length && new Set(repeatedDepth.map(b=>b.id)).size === repeatedDepth.length
      && (options.allowHistoricalContractAuthority === true || currentContracts[0]?.id === contractAuthority?.artifact.id) && currentContracts[1]?.revision !== currentContracts[0]?.revision
      && repeatedDepth.every(b => {
        const asset = project.artifacts.find(a=>a.id === b.id);
        const matches = entries.filter(e=>e.artifactId === b.id && e.targetSegmentId === manifest.segmentId);
        const e = matches[0];
        if (!asset || asset.assetType !== 'depth_video_reference' || !isVerifiedSourceSegmentAssetReuse(project, asset, manifest.segmentId)
          || matches.length !== 1 || e.shotIds.length !== 1 || !shots.some(s=>s.shotId === e.shotIds[0]) || covered.has(e.shotIds[0]) || sourceSegments.has(e.sourceSegmentId)) return false;
        covered.add(e.shotIds[0]);sourceSegments.add(e.sourceSegmentId);return true;
      });
    if (!allowRepeatedDepth) throw new Error('repeated depth motion role requires exact one-to-one current source reuse coverage');
  }
  const result = structuredClone(manifest);
  const seen = new Set();
  const roles = new Set();
  for (const bound of input.bindings) {
    const role = ROLES[bound.role];
    const item = result.items.find(a => a.id === bound.id);
    if (!role || !item || item.status !== 'locked' || seen.has(bound.id)
      || (roles.has(bound.role) && bound.role !== 'wearing_scene_canonical' && bound.role !== 'source_repaired_scene_canonical' && bound.role !== 'generated_source_visible_face_hair_identity' && !(bound.role === 'depth_body_motion_only' && allowRepeatedDepth)) || item.type !== role.type
      || (role.sourceType && item.sourceAssetType !== role.sourceType)
      || item.sha256 !== bound.sha256 || item.lockedByReviewId !== bound.lockedByReviewId) throw new Error('responsibility role must match one exact locked asset and supported semantic type');
    if (['source_repaired_opening_canonical','source_repaired_scene_canonical'].includes(bound.role)) await requireSourceRepairedOpening(root, project, result, item, authorities, options);
    if (bound.role === 'generated_source_visible_face_hair_identity') await requireGeneratedSourceFaceHair(root, project, result, item, authorities, options);
    if (bound.role === 'product_structure_without_color'
      && !result.items.some(a => a.type === 'color_board')
      && !input.bindings.some(b => b.role === 'wearing_scene_canonical'
        && result.items.some(a => a.id === b.id && a.type === 'character_product_state' && a.status === 'locked'))) {
      throw new Error('product color exclusion requires an approved palette or exact approved wearing-state colors');
    }
    if (bound.role === 'non_dialogue_action_timing' && (contract.audioExecutionPlan?.strategy !== 'native_generate'
      || !contract.audioExecutionPlan?.promptPolicy?.prohibitedClaims?.includes('新增旁白'))) throw new Error('non-dialogue timing requires the approved no-narration audio execution plan');
    seen.add(bound.id); roles.add(bound.role);
    Object.assign(item, { responsibilityRole: bound.role, responsibility: role.responsibility, mustNotControl: [...role.mustNotControl] });
  }
  result.responsibilityBindings = structuredClone(input);
  return result;
}
