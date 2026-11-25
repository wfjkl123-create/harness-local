import { assertIdentityMaterialManifestRole, IDENTITY_MATERIAL_PROFILE, IDENTITY_MATERIAL_CONTROLS } from '../domain/character-identity-material-board.js';
import { assertSharedExecutionSettings } from './shared-execution-requirements-service.js';
import { isDeepStrictEqual } from 'node:util';
import { verifyPairedFirstFrameManifest } from './paired-first-frame-input-contract-service.js';
import { MULTI_STATE_CONTROLS, verifyMultiStateManifest } from './multi-state-character-input-contract-service.js';
import { CANONICAL_TARGET_PROJECT } from './reviewed-canonical-import-service.js';
import { readJson } from '../storage/json-store.js';
import { isVerifiedSourceSegmentAssetReuse } from './source-segment-asset-reuse-service.js';
import { applyAssetResponsibilityBindings } from './asset-responsibility-binding-service.js';
import { assertAudioExecutionPlan, postGenerationAudioForbidden } from '../domain/audio-execution-plan.js';
import { applyGenerationInputPolicy } from './generation-input-policy-service.js';
import { assertArtifact } from '../domain/artifact.js';
import { assertLockedAssetInputs, assertNarrowCharacterManifestRoles } from './asset-service.js';
import { verifyLockedArtifact } from './artifact-file-service.js';
import { access, realpath, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { isAbsolute, relative, resolve, sep, join } from 'node:path';
import { sha256File } from '../storage/checksum.js';
import { assertVideoResolutionContract, isWanLibTvModel, WAN_LIBTV_REFERENCE_LIMITS } from '../domain/video-model-profile.js';

const SLOT_LIMITS = Object.freeze({ image: 9, video: 3, audio: 3 });
const MODEL_SLOT_LIMITS = Object.freeze({
  'Wan 3.0': Object.freeze({ image: 10, video: 5, audio: 5 }),
  'Wan 3.0 Prime': Object.freeze({ image: 10, video: 5, audio: 5 }),
  'Seedance 2.5': Object.freeze({ image: 30, video: 10, audio: 10 })
});

const REFERENCE_PRESENTATION_ORDER = Object.freeze({
  paired_opening_frame: 8,
  first_frame_state: 9,
  character_board: 10,
  character_reference_three_panel: 11,
  character_identity_material_board_v1: 11,
  character_front_face_closeup_v1: 11,
  character_identity_single_view: 11,
  character_front_wardrobe_no_head_v1: 12,
  character_full_body_back_v1: 13,
  character_body_state_single_view: 69,
  identity_pair_board: 12,
  scene_multiview: 20,
  scene_overhead: 21,
  product_reference: 30,
  wardrobe_board: 31,
  initial_blocking: 40,
  handoff_blocking: 41,
  camera_blocking: 50,
  director_view_proxy: 55,
  source_video_reference: 55,
  spatial_control_animatic: 57,
  depth_video_reference: 58,
  dialogue_axis_board: 56,
  storyboard: 60,
  mannequin_grid: 62,
  keyframe: 61,
  character_product_state: 70,
  expression_board: 71,
  dialogue_audio_reference: 75,
  timing_audio_reference: 76,
  color_board: 80,
  story_prop: 90
});

const DECLARATIONS = Object.freeze({
  paired_opening_frame: ['first_frame_state', 'visible_identity', 'visible_wardrobe', 'visible_scene',
    'lighting', 'camera_framing', 'initial_pose', 'visible_product_appearance'],
  first_frame_state: ['first_frame_state', 'identity', 'wardrobe', 'scene_structure', 'lighting', 'camera_framing', 'initial_pose'],
  reference_video: ['camera_path', 'action_timing', 'blocking'],
  source_video_reference: ['camera_path', 'action_timing', 'blocking', 'space_structure', 'light_direction'],
  character_board: ['identity'],
  // A headshot plus visible front/back clothing anchors one identity; it
  // does not establish unseen body proportions or four-view coverage.
  character_reference_three_panel: ['identity', 'wardrobe'],
  character_identity_material_board_v1: IDENTITY_MATERIAL_CONTROLS,
  // Talking-head remakes may only have a licensed canonical opening frame.
  // A deterministic face-and-neckline crop is enough to anchor the visible
  // identity and the on-camera wardrobe, while the full opening frame keeps
  // blocking/camera authority. Do not force an invented full-body board.
  character_front_face_closeup_v1: ['identity', 'wardrobe'],
  character_identity_single_view: ['identity', 'body_shape', 'body_proportion', 'wardrobe'],
  character_body_state_single_view: ['body_state', 'local_garment_opening'],
  character_front_wardrobe_no_head_v1: ['body_shape', 'body_proportion', 'wardrobe'],
  character_full_body_back_v1: ['rear_wardrobe_detail_reference', 'rear_hairstyle_detail_reference'],
  // Deterministic two-person boards are a slot-compression format for
  // Seedance 2.0. Each board owns only the two explicitly mapped identities;
  // it must never donate its side-by-side layout to the generated shot.
  identity_pair_board: ['identity', 'body_shape', 'body_proportion', 'wardrobe'],
  // 产品参考图的职责必须覆盖其在资产合同中可见、可验收的外观字段。
  // `product_structure` 仍是唯一的排他控制权；其余字段只说明该图可锚定的
  // 外观，不会授予它镜头、人物或叙事控制权。
  product_reference: ['product_structure', 'product_color', 'product_material', 'product_surface'],
  scene_multiview: ['space_structure', 'light_direction'],
  scene_overhead: ['spatial_layout'],
  story_prop: ['prop_appearance'],
  initial_blocking: ['initial_blocking'],
  handoff_blocking: ['handoff_state'],
  camera_blocking: ['camera_path', 'character_paths'],
  director_view_proxy: ['shot_composition', 'subject_layout', 'occlusion'],
  spatial_control_animatic: ['camera_path', 'blocking', 'pose', 'contact_points', 'occlusion', 'action_timing', 'shot_transitions'],
  depth_video_reference: ['relative_depth', 'camera_path', 'subject_scale', 'occlusion', 'motion_timing'],
  dialogue_axis_board: ['speaker_listener_positions', 'eyelines', 'screen_direction_axis'],
  storyboard: ['framing', 'action_nodes'],
  mannequin_grid: ['pose_timing', 'blocking', 'contact_points', 'camera', 'occlusion'],
  keyframe: ['framing', 'action_nodes'],
  character_product_state: ['character_product_state'],
  expression_board: ['expression_state'],
  // A source-modification package can preserve cadence and speaking turns while
  // replacing the actual words in the text-led dialogue.  Giving the reference
  // audio ownership of `dialogue_words` makes those two requirements conflict.
  dialogue_audio_reference: ['dialogue_timing', 'voice_tone', 'speaker_timing'],
  timing_audio_reference: ['dialogue_timing', 'cadence', 'pauses', 'stress', 'speaker_timing', 'action_clock', 'trim_window'],
  wardrobe_board: ['wardrobe'],
  color_board: ['color_roles']
});

const EXCLUSIVE_CONTROLS = new Set(['identity', 'body_shape', 'body_proportion', 'product_structure', 'wardrobe']);
const TEXT_CONTROLS = Object.freeze([
  'time', 'causality', 'camera', 'physics', 'sound', 'end_state', 'negative_constraints'
]);
const DIALOGUE_TIMING_TERMS = /(?:dialogue|speaker|cadence|pauses?|stress|说话|对白|语音|声纹|说话人|节奏|停顿|重音)/iu;

function requireObject(value, field) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`${field} must be an object`);
}

function lockedSegment(project, segmentId, model) {
  const matches = (project.segments ?? []).filter(({ id }) => id === segmentId);
  if (matches.length !== 1) throw new Error(`locked segment ${segmentId} must appear exactly once`);
  const segment = matches[0];
  if (segment.status !== 'locked' || typeof segment.lockedByReviewId !== 'string' || segment.lockedByReviewId.trim() === '') {
    throw new Error(`segment ${segmentId} must be locked by human review`);
  }
  if (isWanLibTvModel(model)) {
    if (!Number.isInteger(segment.duration) || segment.duration < 2 || segment.duration > 30) throw new Error(`${model} segment duration must be an integer from 2 to 30 seconds`);
  } else if (typeof segment.duration !== 'number' || segment.duration <= 0 || segment.duration > 15) {
    throw new Error(`segment duration must be greater than 0 and at most 15 seconds`);
  }
  return segment;
}

function lockedPrompt(project, segmentId) {
  const prompt = project.prompt;
  if (!prompt || prompt.type !== 'seedance_prompt' || prompt.segmentId !== segmentId || prompt.status !== 'locked') {
    throw new Error(`a locked Seedance prompt for ${segmentId} is required`);
  }
  assertArtifact(prompt);
  return prompt;
}

// 讲戏门（Shot Narration Gate）：seedance_prompt 必须声明其来源讲戏本，且该讲戏本已 locked，
// 且提示词记录的 narrationSha256 与讲戏本当前文件 SHA 一致（讲戏本一改，提示词绑定即失效，须重审）。
// 设计来源：docs/superpowers/specs/2026-07-21-shot-narration-director-gate-design.md
async function verifyNarrationBinding(project, prompt, segmentId) {
  const sourceId = prompt.narrationSourceId;
  const sourceSha = prompt.narrationSha256;
  if (typeof sourceId !== 'string' || sourceId.trim() === '' || typeof sourceSha !== 'string' || sourceSha.trim() === '') {
    throw new Error(`seedance_prompt ${prompt.id} must bind a locked shot_narration via narrationSourceId and narrationSha256`);
  }
  const artifacts = Array.isArray(project.artifacts) ? project.artifacts : [];
  const narration = artifacts.find(({ id }) => id === sourceId);
  if (!narration || narration.type !== 'shot_narration') throw new Error(`narrationSourceId must reference a shot_narration: ${sourceId}`);
  if (narration.segmentId !== segmentId) throw new Error(`shot_narration ${sourceId} does not belong to ${segmentId}`);
  if (narration.status !== 'locked' || typeof narration.lockedByReviewId !== 'string' || narration.lockedByReviewId.trim() === '') {
    throw new Error(`shot_narration ${sourceId} must be locked by human review before compiling the prompt`);
  }
  if (typeof project.root !== 'string' || project.root.trim() === '') throw new Error('project root is required to verify the shot_narration binding');
  if (isAbsolute(narration.path)) throw new Error(`shot_narration ${sourceId} path must be project-relative`);
  const projectRoot = await realpath(resolve(project.root));
  const narrationPath = resolve(projectRoot, narration.path);
  if (isOutside(projectRoot, narrationPath)) {
    throw new Error(`shot_narration ${sourceId} path escapes the project root`);
  }
  const digest = await sha256File(narrationPath);
  if (digest !== sourceSha.toLowerCase()) {
    throw new Error(`shot_narration binding is stale: ${sourceId} changed since the prompt was approved (re-review required)`);
  }
}

function verifiedReuseItem(project, item, targetSegmentId) {
  const asset = project.artifacts?.find(a => a.id === item.id);
  return Boolean(asset && item.scope === 'segment' && item.segmentId === asset.segmentId
    && item.type === asset.assetType && item.revision === asset.revision
    && item.sha256 === asset.sha256 && item.lockedByReviewId === asset.lockedByReviewId
    && (item.outputPath ?? item.path) === asset.path && isVerifiedSourceSegmentAssetReuse(project, asset, targetSegmentId));
}

function validateManifest(project, segment) {
  const manifest = project.assetManifest;
  requireObject(manifest, 'asset manifest');
  if (manifest.status !== 'locked' || manifest.segmentId !== segment.id) {
    throw new Error(`a locked asset manifest for ${segment.id} is required`);
  }
  if (typeof manifest.lockedByReviewId !== 'string' || manifest.lockedByReviewId.trim() === '') {
    throw new Error(`asset manifest lockedByReviewId is required`);
  }
  assertLockedAssetInputs(manifest);
  const verifiedEvidence = project.verifiedAssetManifestEvidence;
  const reviewedManifestIsAuthoritative = Boolean(
    verifiedEvidence
    && verifiedEvidence.id === manifest.id
    && typeof verifiedEvidence.sha256 === 'string'
    && typeof verifiedEvidence.reviewId === 'string'
    && verifiedEvidence.reviewId === manifest.lockedByReviewId
  );
  for (const item of manifest.items) {
    assertArtifact({
      id: item.id,
      type: item.scope === 'project' ? 'project_asset' : 'segment_asset',
      revision: item.revision,
      status: item.status,
      path: item.outputPath ?? item.path,
      lockedByReviewId: item.lockedByReviewId,
      sha256: item.sha256
    });
    if (item.scope === 'segment' && item.segmentId !== segment.id && !verifiedReuseItem(project, item, segment.id)) {
      throw new Error(`segment asset ${item.id} does not belong to ${segment.id}`);
    }
  }
  if (!reviewedManifestIsAuthoritative) {
    for (const type of segment.segmentAssetRequirements ?? []) {
      const found = manifest.items.find(item => item.type === type
        && ((item.scope === 'segment' && (item.segmentId === segment.id || verifiedReuseItem(project, item, segment.id)))
          || (type === 'product_reference' && item.scope === 'project'))
        && item.status === 'locked');
      if (!found) throw new Error(`required current-segment asset is missing: ${type}`);
    }
    for (const id of segment.projectAssetIds ?? []) {
      const found = manifest.items.find(item => item.id === id && item.scope === 'project' && item.status === 'locked');
      if (!found) throw new Error(`required locked project asset is missing: ${id}`);
    }
  }
  return manifest;
}

/**
 * Mandatory asset completeness check: every segment must have character, scene,
 * and product before video generation. Called at the pre-generation gate
 * (generate-video --dry-run), not at compile-seedance, so that compilation
 * and testing can proceed without all three.
 */
export function assertMandatoryAssets(manifest, segmentId) {
  const lockedTypes = new Set((manifest.items ?? []).filter(item => item.status === 'locked').map(item => item.type));
  const hasCharacter = lockedTypes.has('character_board');
  const hasScene = lockedTypes.has('scene_multiview') || lockedTypes.has('scene_overhead');
  const hasProduct = lockedTypes.has('product_reference');
  const missingMandatory = [];
  if (!hasCharacter) missingMandatory.push('character_board');
  if (!hasScene) missingMandatory.push('scene_multiview or scene_overhead');
  if (!hasProduct) missingMandatory.push('product_reference');
  if (missingMandatory.length > 0) {
    throw new Error(`mandatory assets missing for ${segmentId}: ${missingMandatory.join(', ')}. Every segment requires character, scene, and product references before video generation.`);
  }
}

export function declaredResponsibilities(items, firstFrameState = null, audioExecutionPlan = null, identityAgeManifest = null) {
  const hasNarrowProfile = items.some(item => ['character_front_wardrobe_no_head_v1', 'character_full_body_back_v1'].includes(item.type));
  if (hasNarrowProfile) {
    if (!identityAgeManifest) throw new Error('narrow character responsibilities require the complete approved manifest');
    assertNarrowCharacterManifestRoles(identityAgeManifest);
    for (const item of items) {
      if (!isDeepStrictEqual(item, identityAgeManifest.items.find(ref => ref.id === item.id))) {
        throw new Error('narrow character responsibilities must match the exact approved manifest input');
      }
    }
  }
  // Revalidate the complete manifest; selected media alone omit the opening
  // reuse evidence and cannot authorize temporal identity ownership.
  const ageCoverage = identityAgeManifest?.identityAgeCoverage ?? null;
  const twoAge = identityAgeManifest?.twoAgeInputContract?.document;
  const multiState = identityAgeManifest?.multiStateInputContract?.document;
  const paired = identityAgeManifest?.pairedFirstFrameInputContract?.document;
  const faceBodyCoverage = identityAgeManifest?.faceBodyIdentityCoverage;
  if ((firstFrameState?.kind === 'paired_first_frame_input' || items.some(item => item.type === 'paired_opening_frame')) && !paired) {
    throw new Error('paired opening responsibilities require the complete paired first-frame input contract');
  }
  if (ageCoverage || twoAge || multiState || paired || faceBodyCoverage) assertLockedAssetInputs(identityAgeManifest);
  if (paired) {
    const runtime = identityAgeManifest.items.filter(item => item.excludeFromGeneration !== true);
    if (!isDeepStrictEqual(items, runtime)) throw new Error('paired opening responsibilities must match the exact sole runtime image');
  }
  if (audioExecutionPlan?.referenceInputUse !== undefined) assertAudioExecutionPlan(audioExecutionPlan);
  const map = {};
  const owners = new Map();
  const hasSourceVideo = items.some(({ type }) => type === 'reference_video');
  const wardrobeBoards = items.filter(item => item.type === 'wardrobe_board' && item.authorityScope !== 'wardrobe_hair_only');
  for (const item of items) {
    // source_audio_candidate was the post-generation final-mux audio type; it is
    // retired with every other post-generation audio step (user rule 2026-11-11).
    if (item.type === 'source_audio_candidate' || item.assetType === 'source_audio_candidate' || item.audioUsage === 'local_final_remux') {
      throw postGenerationAudioForbidden(`audio input ${item.id} is a source_audio_candidate final-mux asset`);
    }
    assertIdentityMaterialManifestRole(item);
    const faceBodyPair = faceBodyCoverage?.pairs.find(pair => pair.face.id === item.id || pair.body.id === item.id);
    if (faceBodyPair && !isDeepStrictEqual(item, identityAgeManifest.items.find(ref => ref.id === item.id))) {
      throw new Error('face/body responsibilities must match the exact approved manifest input');
    }
    const ageRef = ageCoverage?.pair.find(ref => ref.id === item.id);
    if (ageRef && (item.sha256 !== ageRef.sha256 || item.revision !== ageRef.revision
      || item.characterId !== ageRef.characterId || item.sourceAssetType !== ageRef.sourceAssetType
      || item.type !== 'character_identity_single_view')) throw new Error('temporal identity ownership input binding changed');
    if (ageCoverage && item.characterId === ageCoverage.characterId
      && ['character_board', 'character_reference_three_panel', 'character_identity_material_board_v1', 'character_identity_single_view', 'character_front_face_closeup_v1', 'first_frame_state'].includes(item.type)
      && !ageRef) throw new Error('temporal identity ownership only permits the exact approved age pair');
    const ageStage = ageRef ? (item.id === ageCoverage.firstFrameReuse.reusedFromArtifactId ? 'aged' : 'young') : null;
    const declared = DECLARATIONS[item.type];
    if (!declared && !(multiState && item.type === 'character_state_reference')) throw new Error(`unsupported Seedance reference type: ${item.type ?? ''}`);
    const timbreOnly = item.authorityScope === 'speaker_timbre_only';
    if (timbreOnly && (item.type !== 'dialogue_audio_reference' || item.mediaKind !== 'audio'
      || typeof item.characterId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,191}$/.test(item.characterId)
      || item.status !== 'locked' || !Number.isInteger(item.revision) || item.revision < 1
      || !/^[a-f0-9]{64}$/.test(item.sha256 ?? '')
      || typeof item.lockedByReviewId !== 'string' || item.lockedByReviewId.trim() === '')) {
      throw new Error(`speaker_timbre_only ${item.id} requires a locked audio reference with an explicit characterId and exact review/SHA binding`);
    }
    const isApprovedFirstFrame = firstFrameState?.assetId === item.id && firstFrameState.assetSha256 === item.sha256;
    const factOnlyAudio = item.type === 'timing_audio_reference' && item.status === 'locked'
      && item.responsibilityRole === 'fact_only' && item.doesNotDriveMotion === true;
    const prosodyOnly = item.type === 'timing_audio_reference' && audioExecutionPlan?.referenceInputUse === 'prosody_only';
    const narrowWardrobe = item.type === 'wardrobe_board' && item.authorityScope === 'wardrobe_hair_only';
    const controls = item.type === IDENTITY_MATERIAL_PROFILE
      ? declared
      : paired && item.type === 'paired_opening_frame'
      ? declared
      : faceBodyPair
      ? faceBodyPair.face.id === item.id ? ['identity', 'hair'] : ['body_shape', 'body_proportion', 'wardrobe']
      : hasNarrowProfile && item.type === 'character_identity_single_view'
        && items.some(body => body.type === 'character_front_wardrobe_no_head_v1' && body.characterId === item.characterId)
      ? ['identity', 'hair']
      : timbreOnly
      ? ['voice_timbre', 'accent']
      : narrowWardrobe
      ? ['wardrobe_detail_reference', 'hairstyle_detail_reference']
      : multiState
      ? MULTI_STATE_CONTROLS[multiState.inputs.find(ref => ref.id === item.id)?.role]
      : twoAge && item.id === twoAge.ageStateOnlyId
      ? ['age_state']
      : twoAge && item.id === twoAge.identityOwnerId
      ? ['identity', 'source_visible_hair']
      : ageStage
      ? ['identity', 'source_visible_hair']
      : factOnlyAudio
      ? ['source_voice_fact', 'source_audio_content_fact']
      : prosodyOnly
      ? ['cadence', 'pauses', 'stress']
      : item.type === 'character_identity_single_view' && item.responsibilityRole === 'identity_face_hair_only'
      ? ['identity', 'hair']
      : item.type === 'character_identity_single_view' && item.sourceAssetType === 'character_front_face_closeup_v1'
        && item.responsibilityRole === 'generated_source_visible_face_hair_identity'
      ? ['identity', 'source_visible_hair']
      : item.type === 'character_identity_single_view' && item.sourceAssetType === 'character_identity_source_face_crop_v1'
      ? ['identity', 'source_visible_hair']
      : item.type === 'first_frame_state'
      ? declared
      : item.type === 'character_identity_single_view' && item.identityScope === 'source_visible_only'
      ? ['identity', 'wardrobe']
      : item.type === 'character_identity_single_view' && item.sourceArtifactType === 'character_story_state'
      ? ['identity', 'wardrobe', 'prop_appearance', 'photographic_style']
      : item.type === 'reference_video' && item.responsibilityRole === 'timing_reference_cuts_only'
      ? ['scene_order', 'shot_transitions', 'shot_composition', 'product_color']
      : item.responsibilityRole === 'depth_body_motion_only'
      ? ['body_motion', 'relative_body_depth', 'pose', 'action_timing']
      : item.responsibilityRole === 'source_repaired_opening_canonical'
      ? ['identity', 'wardrobe', 'scene_structure', 'camera_framing', 'initial_pose', 'prop_appearance', 'lighting', 'character_product_state']
      : item.responsibilityRole === 'source_repaired_scene_canonical'
      ? ['scene_structure', 'camera_framing', 'initial_pose', 'wardrobe_state', 'prop_position', 'lighting']
      : item.responsibilityRole === 'wearing_opening_canonical'
      ? ['identity', 'wardrobe', 'scene_structure', 'camera_framing', 'initial_pose', 'character_product_state', 'product_color', 'product_surface']
      : item.responsibilityRole === 'wearing_scene_canonical'
      ? ['scene_structure', 'camera_framing', 'initial_pose', 'wardrobe_state', 'prop_position', 'character_product_state', 'product_color', 'product_surface']
      : item.responsibilityRole === 'product_structure_without_color'
      ? ['product_structure', 'product_material', 'product_surface']
      : item.responsibilityRole === 'non_dialogue_action_timing'
      ? ['action_clock', 'trim_window']
      : isApprovedFirstFrame
      ? ['first_frame_state', 'identity', 'wardrobe', 'scene_structure', 'props', 'lighting', 'camera_framing', 'initial_pose']
      : item.type === 'character_product_state' && item.sourceAssetType === 'product_wearing_reference'
      ? [...declared, 'product_color', 'product_surface']
      : item.supplementalRole === 'pov_wardrobe_only'
      ? ['wardrobe']
      : item.type === 'character_identity_single_view'
      && item.responsibility === 'talking-head inner-face identity and stable facial feature proportions only'
      ? ['inner_face_identity', 'stable_inner_face_feature_proportions']
      : item.type === 'character_board' && !wardrobeBoards.some(wardrobe =>
        !wardrobe.characterId || wardrobe.characterId === item.characterId)
        ? [...declared, 'wardrobe']
        : item.type === 'director_view_proxy'
        && item.mustNotControl?.length === 1
        && item.mustNotControl[0] === 'the replacement inner-face identity only'
        ? ['source_visible_pixels', 'action_timing', 'expression_timing', 'lip_shape', 'gaze', 'blink', 'head_and_hand_movement', 'hair', 'wardrobe', 'body', 'product', 'subtitle', 'b_roll', 'transition', 'composition', 'camera', 'lighting']
        : item.type === 'timing_audio_reference'
          // The generic timing-audio role is dialogue-oriented.  A locked
          // non-dialogue descriptor (such as abstract SFX phase markers) must
          // not acquire speaker/cadence controls merely because it shares the
          // same transport media type.
          && !DIALOGUE_TIMING_TERMS.test(item.responsibility)
          ? ['action_clock', 'trim_window']
        : declared;
    if (item.type === 'identity_pair_board') {
      const sourceIds = item.sourceAssetIds;
      const bindings = item.identitySlotBindings;
      if (!Array.isArray(sourceIds) || sourceIds.length !== 2 || new Set(sourceIds).size !== 2) {
        throw new Error(`identity_pair_board ${item.id} requires exactly two distinct sourceAssetIds`);
      }
      if (!Array.isArray(bindings) || bindings.length !== 2
        || new Set(bindings.map(binding => binding.side)).size !== 2
        || !bindings.some(binding => binding.side === 'left')
        || !bindings.some(binding => binding.side === 'right')
        || new Set(bindings.map(binding => binding.identityAssetId)).size !== 2
        || bindings.some(binding => !sourceIds.includes(binding.identityAssetId))) {
        throw new Error(`identity_pair_board ${item.id} requires one left and one right binding matching sourceAssetIds`);
      }
    }
    const stated = item.responsibility.toLowerCase();
    if ((item.type === 'storyboard' || item.type === 'keyframe') && /\bidentity\b/.test(stated)) {
      throw new Error(`${item.type} ${item.id} must not control identity`);
    }
    for (const control of controls) {
      if (hasSourceVideo && item.type === 'camera_blocking' && control === 'camera_path') continue;
      if (!EXCLUSIVE_CONTROLS.has(control)) continue;
      const ownerScopes = ['identity', 'body_shape', 'body_proportion'].includes(control)
        ? item.type === 'identity_pair_board'
          ? item.sourceAssetIds
          : [item.characterId ?? item.id]
        : control === 'product_structure'
          ? [item.productId ?? item.id]
          : [item.characterId ?? item.id];
      for (const ownerScope of ownerScopes) {
        const ownerKey = control === 'identity' && ageStage
          ? `${control}:${ownerScope}:age-stage:${ageStage}`
          : `${control}:${ownerScope}`;
        if (owners.has(ownerKey)) throw new Error(`responsibility conflict: ${control} for ${ownerScope} is controlled by ${owners.get(ownerKey)} and ${item.id}`);
        owners.set(ownerKey, item.id);
      }
    }
    map[item.id] = { ...(timbreOnly ? { characterId: item.characterId, authorityScope: 'speaker_timbre_only' } : {}), ...(ageStage ? { characterId: item.characterId, ageStage,
      identityOwnership: 'story_bound_temporal_age', storyPlanBinding: ageCoverage.storyPlanBinding } : {}), controls: [...controls], mustNotControl: [...item.mustNotControl,
      ...(narrowWardrobe ? ['identity', 'face', 'body shape', 'body proportions', 'story action', 'scene', 'camera', 'product appearance'] : []),
      ...(isApprovedFirstFrame ? ['future_motion', 'action_timing', 'dialogue'] : []),
      ...(factOnlyAudio ? ['action_clock', 'trim_window', 'action_timing', 'dialogue_timing', 'speaker_timing', 'dialogue_lipsync_clock', 'generated_voice', 'audio_retiming', 'audio_looping'] : []),
      ...(timbreOnly ? ['dialogue wording', 'reference dialogue words', 'dialogue_words', 'dialogue_timing', 'speaker_timing', 'cadence', 'pauses', 'stress', 'action_clock', 'action_timing', 'trim_window', 'dialogue_lipsync_clock', 'exact waveform preservation'] : []),
      ...(prosodyOnly ? ['dialogue wording', 'final speaker timbre', 'speaker identity', 'action_clock', 'trim_window', 'precise dialogue clock', 'dialogue_timing', 'speaker_timing'] : [])] };
  }
  map.text = { controls: [...TEXT_CONTROLS], mustNotControl: ['reference appearance'] };
  return map;
}

function medium(item) {
  const value = item.mediaKind ?? 'image';
  if (!Object.hasOwn(SLOT_LIMITS, value)) throw new Error(`unsupported media kind for ${item.id}: ${value}`);
  return value;
}

function relevance(item, segment) {
  let score = item.scope === 'segment' ? 100 : 50;
  const currentShots = new Set(segment.shotIds ?? []);
  if ((item.shotIds ?? []).some(id => currentShots.has(id))) score += 25;
  if (item.segmentId === segment.id) score += 10;
  return score;
}

function selectInputs(items, segment, limits) {
  const selected = { image: [], video: [], audio: [] };
  const excludedInputs = items
    .filter(item => item.excludeFromGeneration === true)
    .map(item => {
      if (item.required !== false) throw new Error(`generation-excluded input ${item.id} must be optional`);
      return {
        id: item.id,
        reason: item.excludeFromGenerationReason
          ?? 'excluded: locked gate evidence that the current segment contract forbids from controlling generated pixels'
      };
    });
  for (const kind of Object.keys(selected)) {
    const candidates = items
      .filter(item => item.excludeFromGeneration !== true && medium(item) === kind)
      .map(item => ({ item, score: relevance(item, segment) }))
      .sort((left, right) => {
        const requiredOrder = Number(right.item.required !== false) - Number(left.item.required !== false);
        return requiredOrder || right.score - left.score || left.item.id.localeCompare(right.item.id);
      });
    const required = candidates.filter(({ item }) => item.required !== false);
    if (required.length > limits[kind]) throw new Error(`required ${kind} inputs exceed ${limits[kind]} slots`);
    const optional = candidates.filter(({ item }) => item.required === false);
    const chosen = [...required, ...optional.slice(0, limits[kind] - required.length)]
      .sort((left, right) => {
        const leftOrder = REFERENCE_PRESENTATION_ORDER[left.item.type] ?? 999;
        const rightOrder = REFERENCE_PRESENTATION_ORDER[right.item.type] ?? 999;
        return leftOrder - rightOrder || right.score - left.score || left.item.id.localeCompare(right.item.id);
      });
    selected[kind] = chosen.map(({ item, score }) => {
      const path = item.outputPath ?? item.path;
      if (typeof path !== 'string' || path.trim() === '') throw new Error(`locked input ${item.id} requires a local path`);
      return {
        id: item.id,
        path,
        status: item.status,
        reason: item.required === false
          ? `included: relevance score ${score} filled an available ${kind} slot`
          : `included: required locked ${item.scope} reference for ${segment.id}`
      };
    });
    for (const { item } of optional.slice(limits[kind] - required.length)) {
      excludedInputs.push({
        id: item.id,
        reason: `excluded: lower relevance after all ${limits[kind]} ${kind} slots were filled`
      });
    }
  }
  return { selected, excludedInputs };
}

function applicableRuleIds(rules) {
  if (!Array.isArray(rules)) throw new TypeError('applicableHardRules must be an array');
  return rules.map(rule => {
    if (!rule || rule.status !== 'hard') throw new Error(`applicable rule ${rule?.id ?? ''} must have hard status`);
    const hasEvidence = (Array.isArray(rule.evidence) && rule.evidence.length > 0)
      || (typeof rule.evidence === 'string' && rule.evidence.trim() !== '');
    if (typeof rule.verificationReviewId !== 'string' || rule.verificationReviewId.trim() === '' || !hasEvidence) {
      throw new Error(`applicable hard rule ${rule.id ?? ''} requires verification evidence`);
    }
    if (typeof rule.id !== 'string' || rule.id.trim() === '') throw new Error('applicable hard rule requires an id');
    return rule.id;
  });
}

function isOutside(root, candidate) {
  const path = relative(root, candidate);
  return path === '..' || path.startsWith(`..${sep}`) || isAbsolute(path);
}

async function verifySelectedMedia(selected, items, root) {
  if (typeof root !== 'string' || root.trim() === '') throw new Error('project root is required to verify selected media');
  const projectRoot = await realpath(resolve(root));
  for (const inputs of Object.values(selected)) {
    for (const input of inputs) {
      const source = items.find(({ id }) => id === input.id);
      const recordedPath = source.outputPath ?? source.path;
      if (isAbsolute(recordedPath) || isOutside(projectRoot, resolve(projectRoot, recordedPath))) {
        throw new Error(`selected media ${input.id} must stay inside project root`);
      }
      const candidate = resolve(projectRoot, recordedPath);
      let actual;
      let metadata;
      try {
        actual = await realpath(candidate);
        if (isOutside(projectRoot, actual)) throw new Error(`selected media symlink for ${input.id} escapes project root`);
        metadata = await stat(actual);
        await access(actual, constants.R_OK);
      } catch (error) {
        if (/escapes project root/.test(error.message)) throw error;
        throw new Error(`selected media ${input.id} must be a readable regular file`);
      }
      if (!metadata.isFile()) throw new Error(`selected media ${input.id} must be a readable regular file`);
      const digest = await sha256File(actual);
      if (digest !== source.sha256.toLowerCase()) throw new Error(`selected media checksum mismatch for ${input.id}`);
      input.path = relative(projectRoot, actual).split(sep).join('/');
      input.sha256 = digest;
    }
  }
}

export function assertUniqueSelectedMediaSha(selected) {
  const owners = new Map();
  for (const [mediaKind, inputs] of Object.entries(selected)) {
    if (!Array.isArray(inputs)) throw new TypeError(`selected ${mediaKind} inputs must be an array`);
    for (const input of inputs) {
      if (!/^[a-f0-9]{64}$/.test(input.sha256 ?? '')) throw new Error(`selected media ${input.id ?? ''} requires a persisted sha256`);
      const prior = owners.get(input.sha256);
      if (prior) {
        const error = new Error(`duplicate selected media bytes: ${prior.id} (${prior.mediaKind}) and ${input.id} (${mediaKind}) share SHA-256 ${input.sha256}; bind one canonical asset with one explicit responsibility contract`);
        error.code = 'DUPLICATE_SELECTED_MEDIA_SHA';
        throw error;
      }
      owners.set(input.sha256, { id: input.id, mediaKind });
    }
  }
}

export async function compileSeedancePackage(project, segmentId, options = {}) {
  requireObject(project, 'project');
  if (options.resolutionContract) assertVideoResolutionContract(options.resolutionContract);
  const segment = lockedSegment(project, segmentId, options.resolutionContract?.model);
  const prompt = lockedPrompt(project, segmentId);
  await verifyNarrationBinding(project, prompt, segmentId);
  const manifest = validateManifest(project, segment);
  if (manifest.pairedFirstFrameInputContract) {
    if (typeof project.root !== 'string' || !project.root.trim() || options.includeReferenceVideo) {
      throw new Error('paired first-frame runtime requires a real project root and its sole approved opening image');
    }
    await verifyPairedFirstFrameManifest(project.root, await readJson(join(project.root, 'project-state.json')), manifest);
  }
  const hasBodyStateReference = manifest.items.some(item => ['character_body_state_single_view', 'character_front_wardrobe_no_head_v1', 'character_full_body_back_v1'].includes(item.type));
  if (hasBodyStateReference || manifest.items.some(item => item.authorityScope === 'wardrobe_hair_only')) {
    if (typeof project.root !== 'string' || !project.root.trim()) throw new Error(`${hasBodyStateReference ? 'body-state' : 'wardrobe/hair detail'} references require a real project root and approved manifest evidence`);
    const state = await readJson(join(project.root, 'project-state.json'));
    const { verifyAssetManifestEvidence } = await import('./asset-manifest-evidence-service.js');
    await verifyAssetManifestEvidence(project.root, state, manifest, `assets/${segmentId}-asset-manifest.json`);
  }
  if (project.projectId === CANONICAL_TARGET_PROJECT && !manifest.multiStateInputContract) {
    throw new Error('this four-image character scope requires its multi-state runtime contract');
  }
  if (manifest.multiStateInputContract) {
    if (!project.root || options.includeReferenceVideo) throw new Error('multi-state runtime requires project root and exactly four image inputs');
    await verifyMultiStateManifest(project.root, await readJson(join(project.root, 'project-state.json')), manifest);
  }
  const generatedFaceHairRole = manifest.items.some(item => item.responsibilityRole === 'generated_source_visible_face_hair_identity');
  if (generatedFaceHairRole || manifest.items.some(item => ['source_repaired_opening_canonical','source_repaired_scene_canonical'].includes(item.responsibilityRole))) {
    if (!manifest.responsibilityBindings) throw new Error(generatedFaceHairRole
      ? 'generated face/hair role requires mandatory authority bindings' : 'source repaired opening role requires mandatory authority bindings');
    const expected = await applyAssetResponsibilityBindings(project.root, project, manifest, manifest.responsibilityBindings);
    if (JSON.stringify(expected.items) !== JSON.stringify(manifest.items)) throw new Error(generatedFaceHairRole
      ? 'generated face/hair role does not match approved authority bindings' : 'source repaired opening role does not match approved authority bindings');
  }
  let inputItems = manifest.items;
  if (options.includeReferenceVideo && !manifest.items.some(item => item.excludeFromGeneration !== true && medium(item) === 'video' && item.status === 'locked')) {
    const lockedReferences = (project.artifacts ?? [])
      .filter(item => item.type === 'reference_video' && item.status === 'locked');
    const declaredReferenceIds = segment.requiredReferenceVideoIds;
    if (declaredReferenceIds !== undefined && (!Array.isArray(declaredReferenceIds) || declaredReferenceIds.length !== 1)) {
      throw new Error('reference-video fallback requires exactly one explicitly declared reference ID');
    }
    const segmentReferences = lockedReferences.filter(item => item.segmentId === segmentId);
    const eligibleReferences = declaredReferenceIds
      ? lockedReferences.filter(item => declaredReferenceIds.includes(item.id))
      : segmentReferences.length > 0 ? segmentReferences : lockedReferences.filter(item => !item.segmentId);
    const reference = eligibleReferences
      .sort((a, b) => (b.revision ?? 0) - (a.revision ?? 0) || String(a.id).localeCompare(String(b.id)))[0];
    if (!reference) throw new Error('a locked reference video is required when includeReferenceVideo is enabled');
    await verifyLockedArtifact(project.root, reference);
    inputItems = [...manifest.items, {
      id: reference.id, type: 'reference_video', scope: 'project', status: 'locked', revision: reference.revision,
      path: reference.path, sha256: reference.sha256,
      ...(reference.assetType === 'timing_reference_control' ? {
        responsibilityRole: 'timing_reference_cuts_only',
        responsibility: 'static approved scene sequence, cut points, composition and corresponding product colors only; text supplies target human motion',
        mustNotControl: ['target human motion', 'static poses as final motion', 'voice', 'soundtrack', 'identity replacement', 'product structure']
      } : {
        responsibility: 'only camera path, blocking, action timing and original motion rhythm',
        mustNotControl: ['product appearance', 'final identity', 'final wardrobe', 'subtitles', 'watermark']
      }),
      mediaKind: 'video', required: true,
    }];
  }
  inputItems = applyGenerationInputPolicy(inputItems, { artifacts: project.artifacts,
    audioExecutionPlan: options.audioExecutionPlan, promptText: options.promptText });
  const allowVideoInputs = options.allowVideoInputs === true;
  const requiredVideoInputs = inputItems.filter(item => item.excludeFromGeneration !== true && item.required !== false && medium(item) === 'video');
  if (!allowVideoInputs && requiredVideoInputs.length > 0) {
    throw new Error(`video inputs are disabled by default because they increase credit consumption; explicit user confirmation is required before uploading: ${requiredVideoInputs.map(item => item.id).join(', ')}`);
  }
  const generationItems = allowVideoInputs
    ? inputItems
    : inputItems.map(item => item.excludeFromGeneration !== true && medium(item) === 'video'
      ? { ...item, required: false, excludeFromGeneration: true }
      : item);
  const modelLimits = MODEL_SLOT_LIMITS[options.resolutionContract?.model] ?? SLOT_LIMITS;
  const limits = {
    image: options.imageSlots ?? modelLimits.image,
    video: options.videoSlots ?? modelLimits.video,
    audio: options.audioSlots ?? modelLimits.audio
  };
  const frameControlContract = manifest.inputMode === 'frames2video' ? manifest.frameControlContract : null;
  if (manifest.inputMode === 'frames2video') {
    const runtime = inputItems.filter(item => item.excludeFromGeneration !== true);
    if (manifest.firstFrameState || !frameControlContract || runtime.length !== 2 || runtime.some(item => medium(item) !== 'image')
      || frameControlContract.firstFrameAssetId === frameControlContract.lastFrameAssetId) {
      throw new Error('frames2video requires exactly two image-only inputs and an exact first/last frameControlContract');
    }
    for (const role of ['first', 'last']) {
      const id = frameControlContract[`${role}FrameAssetId`];
      const sha256 = frameControlContract[`${role}FrameSha256`];
      if (!/^[a-f0-9]{64}$/.test(sha256 ?? '') || !runtime.some(item => item.id === id && item.sha256 === sha256)) {
        throw new Error('frames2video requires exact first/last asset IDs and SHA-256 bindings');
      }
    }
  }
  const wanModel = isWanLibTvModel(options.resolutionContract?.model) ? options.resolutionContract.model : null;
  if (wanModel && Object.keys(limits).some(kind => limits[kind] > modelLimits[kind])) throw new Error(`${wanModel} media slot overrides exceed verified limits`);
  const { selected, excludedInputs } = selectInputs(generationItems, segment, limits);
  if (manifest.multiStateInputContract && (selected.image.length !== 4 || selected.video.length || selected.audio.length)) {
    throw new Error('multi-state runtime must select all four exact images');
  }
  if (manifest.multiStateInputContract) {
    selected.image = manifest.multiStateInputContract.document.inputs.map(ref => selected.image.find(item => item.id === ref.id));
  }
  if (wanModel && Object.values(selected).flat().length > WAN_LIBTV_REFERENCE_LIMITS[wanModel].total) throw new Error(`${wanModel} mixed references exceed ${WAN_LIBTV_REFERENCE_LIMITS[wanModel].total} total slots`);
  if (manifest.inputMode === 'frames2video') {
    if (selected.image.length !== 2 || selected.video.length || selected.audio.length) {
      throw new Error('frames2video requires exactly two image-only inputs');
    }
    selected.image = [frameControlContract.firstFrameAssetId, frameControlContract.lastFrameAssetId]
      .map(id => selected.image.find(item => item.id === id));
  }
  if (manifest.firstFrameState && (manifest.inputMode !== 'singleImage2video'
    || selected.image.length !== 1 || selected.video.length !== 0 || selected.audio.length !== 0
    || selected.image[0].id !== manifest.firstFrameState.assetId
    || inputItems.find(item => item.id === selected.image[0].id)?.sha256 !== manifest.firstFrameState.assetSha256)) {
    throw new Error('singleImage2video requires only the exact approved first-frame image');
  }
  const selectedIds = new Set(Object.values(selected).flat().map(({ id }) => id));
  const responsibilityMap = declaredResponsibilities(inputItems.filter(({ id }) => selectedIds.has(id)), manifest.firstFrameState ?? null, options.audioExecutionPlan ?? null, (hasBodyStateReference || manifest.identityAgeCoverage || manifest.twoAgeInputContract || manifest.multiStateInputContract || manifest.pairedFirstFrameInputContract || manifest.faceBodyIdentityCoverage) ? manifest : null);
  await verifySelectedMedia(selected, inputItems, project.root);
  assertUniqueSelectedMediaSha(selected);
  const resolutionContract = options.resolutionContract ?? null;
  let resolution = options.resolution ?? '480p';
  if (resolutionContract) {
    assertVideoResolutionContract(resolutionContract);
    if (options.resolution !== undefined && options.resolution !== resolutionContract.resolution) throw new Error('package resolution conflicts with the verified video resolution contract');
    resolution = resolutionContract.resolution;
  } else if (!['480p', '720p'].includes(resolution)) {
    throw new Error('1080p or 4k requires a verified video resolution contract');
  }

  return {
    promptPath: prompt.path,
    duration: segment.duration,
    ratio: '9:16',
    resolution,
    generateAudio: assertSharedExecutionSettings({ generateAudio: options.generateAudio, resolution }, { projectId: project.projectId, scopeId: segment.id, executionRequirementOverrides: options.executionRequirementOverrides }).generatedAudio,
    ...(options.executionRequirementOverrides ? { executionRequirementOverrides: structuredClone(options.executionRequirementOverrides) } : {}),
    ...(manifest.firstFrameState ? { inputMode: 'singleImage2video', firstFrameState: structuredClone(manifest.firstFrameState) } : {}),
    ...(manifest.inputMode === 'frames2video' ? { inputMode: 'frames2video', frameControlContract: structuredClone(frameControlContract) } : {}),
    ...(manifest.multiStateInputContract ? { inputMode: 'mixed2video', multiStateInputContract: structuredClone(manifest.multiStateInputContract) } : {}),
    ...(manifest.pairedFirstFrameInputContract ? { pairedFirstFrameInputContract: structuredClone(manifest.pairedFirstFrameInputContract) } : {}),
    ...(resolutionContract ? {
      videoModelProfileId: resolutionContract.profileId,
      videoExecutor: resolutionContract.executor,
      videoModel: resolutionContract.model,
      sourceResolutionBaseline: resolutionContract.sourceBaseline
    } : {}),
    imageInputs: selected.image,
    videoInputs: selected.video,
    audioInputs: selected.audio,
    responsibilityMap,
    excludedInputs,
    hardRuleIds: applicableRuleIds(options.applicableHardRules ?? [])
  };
}
