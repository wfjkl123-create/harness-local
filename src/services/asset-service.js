import { postGenerationAudioForbidden } from '../domain/audio-execution-plan.js';
import { resolveCharacterIdentityScope, SCOPED_IDENTITY_TYPES } from '../domain/character-identity-scope.js';
import { assertIdentityMaterialManifestRole, IDENTITY_MATERIAL_RESPONSIBILITY, IDENTITY_MATERIAL_FORBIDDEN } from '../domain/character-identity-material-board.js';
import { assertTwoAgeInputContract, bindTwoAgeInputContract } from './two-age-input-contract-service.js';
import { compileMultiStateManifest, assertMultiStateManifest } from './multi-state-character-input-contract-service.js';
import { CANONICAL_TARGET_PROJECT } from './reviewed-canonical-import-service.js';
import { POSTPRODUCTION_TEXT_PROFILE, assertPostproductionTextDescriptor } from '../domain/postproduction-text-layer.js';
import { isVerifiedSourceSegmentAssetReuse } from './source-segment-asset-reuse-service.js';
import { hasVerifiedStorySegmentOrder } from './verified-segment-order-service.js';
import { assertArtifact } from '../domain/artifact.js';
import { requireMatchingAssetVisualAudit } from '../domain/asset-visual-audit.js';
import { hasPreciseVerifiedDirectorRoute, preciseCapabilityArtifact } from '../domain/director-route-state.js';
import { verifiedGeometryAxisResolution } from './geometry-axis-resolution-service.js';
import { workflowProfileIdOf } from '../domain/workflow-profile.js';
import { currentArtifactsOf } from '../domain/current-artifact.js';
import { assertPairedFirstFrameManifest } from './paired-first-frame-input-contract-service.js';
import { approvedSceneFirstFrameRoute, resolveApprovedIdentityCoverage } from '../domain/director-capability.js';
import {
  assertCanonicalHdRestorationHandoffArtifact,
  assertObservedHandoffArtifact
} from './handoff-service.js';

export const PROJECT_ASSET_TYPES = Object.freeze([
  'character_board', 'character_reference_three_panel', 'character_identity_material_board_v1', 'character_front_face_closeup_v1', 'character_identity_single_view', 'product_reference', 'scene_multiview', 'scene_overhead', 'story_prop',
  'character_product_state', 'character_body_state_single_view', 'character_front_wardrobe_no_head_v1', 'character_full_body_back_v1', 'wardrobe_board', 'color_board', 'initial_blocking', 'first_frame_state', 'source_video_reference', 'timing_audio_reference'
]);

export const SEGMENT_ASSET_TYPES = Object.freeze([
  'initial_blocking', 'handoff_blocking', 'camera_blocking', 'director_view_proxy', 'spatial_control_animatic', 'depth_video_reference', 'storyboard',
  'character_product_state', 'expression_board', 'wardrobe_board', 'color_board',
  'dialogue_axis_board', 'mannequin_grid', 'identity_pair_board', 'dialogue_audio_reference', 'timing_audio_reference', 'source_audio_candidate'
]);

const NARROW_CHARACTER_PROFILES = Object.freeze({
  character_front_wardrobe_no_head_v1: ['approved visible body proportions, chest and abdominal contour, and wardrobe only; independent identity reference owns face and hair', ['identity', 'face', 'hair', 'pose', 'expression', 'scene', 'camera', 'lighting', 'story timing', 'product appearance']],
  character_full_body_back_v1: ['same character rear wardrobe construction and rear hair silhouette only', ['identity', 'face', 'body proportions', 'front wardrobe', 'pose', 'expression', 'scene', 'camera', 'lighting', 'story timing', 'product appearance']]
});

const RESPONSIBILITIES = Object.freeze({
  ...NARROW_CHARACTER_PROFILES,
  character_identity_material_board_v1: [IDENTITY_MATERIAL_RESPONSIBILITY, IDENTITY_MATERIAL_FORBIDDEN],
  first_frame_state: ['clean single-host opening frame: source-visible identity, hair, jewelry, visible wardrobe, scene, lighting, camera framing and initial pose only', ['unseen full-body shape or proportions', 'later story action or timing', 'dialogue wording', 'final speaker timbre', 'product structure or claims', 'old product', 'text', 'watermarks', 'decorative UI']],
  source_video_reference: ['source talking-head framing, background relationship, visible pose and performance timing only; this is a reference, not a clean controller', ['identity', 'wardrobe', 'old inset people', 'old product', 'B-roll transfer', 'dialogue wording', 'final speaker timbre', 'subtitles', 'watermarks', 'decorative UI']],
  character_reference_three_panel: ['one character identity from the headshot and visible front/back wardrobe only; three-panel reference, not four-view coverage', ['scene', 'story action', 'camera', 'product appearance', 'color grade', 'reference-board layout', 'unseen body or wardrobe details']],
  character_board: ['identity, face, hair, body proportions, and approved styling', ['scene', 'story action', 'camera', 'product appearance', 'color grade']],
  character_front_face_closeup_v1: ['talking-head facial identity, forehead mole, hair silhouette, visible jewelry and the on-camera neckline wardrobe only', ['scene layout', 'story action', 'camera', 'product appearance', 'color grade', 'unseen full-body proportions']],
  character_identity_single_view: ['single-view identity, face, hair, wardrobe and body proportions only', ['scene', 'story action', 'camera', 'product appearance', 'color grade', 'reference-board layout']],
  character_body_state_single_view: ['approved local body-state geometry and its local garment opening only; independent canonical identity owns all other appearance and proportions', ['identity', 'face', 'hair', 'skin tone', 'non-local body proportions', 'whole-body shape', 'wardrobe identity', 'pose', 'expression', 'scene', 'camera', 'lighting', 'product appearance', 'story timing']],
  identity_pair_board: ['the two explicitly mapped identities, faces, hair, wardrobes and body proportions only; left/right mapping is local to the board', ['scene', 'story action', 'camera', 'product appearance', 'color grade', 'reference-board layout', 'generated cast blocking']],
  product_reference: ['product structure, color, material, and immutable details', ['identity', 'wardrobe', 'scene', 'camera', 'story action']],
  scene_multiview: ['space structure, fixed anchors, boundaries, and light direction', ['identity', 'wardrobe', 'product appearance', 'story action', 'final texture']],
  scene_overhead: ['complete spatial layout', ['identity', 'wardrobe', 'product appearance', 'color grade', 'final texture']],
  story_prop: ['prop appearance, structure, material, and key details', ['identity', 'wardrobe', 'camera', 'color grade', 'story timing']],
  initial_blocking: ['initial positions, orientations, sightlines, distances, and camera position', ['identity', 'wardrobe', 'product appearance', 'color grade', 'final texture']],
  handoff_blocking: ['observed prior-segment ending positions, states, camera, and open motion', ['identity', 'wardrobe', 'product appearance', 'color grade', 'final texture']],
  camera_blocking: ['character paths, orientations, entrances, exits, camera points, and camera path', ['identity', 'wardrobe', 'product appearance', 'color grade', 'final texture']],
  dialogue_axis_board: ['speaker and listener screen positions, mutual eyelines, and screen-direction axis only', ['identity', 'wardrobe', 'product appearance', 'story action', 'reaction order', 'final texture', 'dialogue wording']],
  mannequin_grid: ['frame-derived pose timing, blocking, contact points, camera and occlusion using gray-white or role-bound low-saturation gray mannequins', ['identity', 'wardrobe texture', 'product appearance', 'mannequin material transfer', 'final human appearance']],
  director_view_proxy: ['final camera-view subject order, screen scale, foreground/background layers, pose, and occlusion using color-coded mannequins', ['identity', 'wardrobe', 'product appearance', 'mannequin color transfer', 'final texture']],
  spatial_control_animatic: ['camera-matched blocking, pose, contact, occlusion, camera path, action timing, and shot transitions rendered from the locked Blender control model', ['identity', 'face', 'wardrobe appearance', 'product appearance', 'gray-model material transfer', 'rig controls', 'guides', 'axes', 'labels', 'final texture', 'final color']],
  depth_video_reference: ['per-frame monocular relative depth, camera path, subject scale, occlusion, and motion timing from the exact locked source clip', ['identity', 'face', 'wardrobe appearance', 'product appearance', 'scene texture', 'depth grayscale as final color', 'dialogue wording', 'audio']],
  storyboard: ['nine-panel cut order, rough framing, screen-side blocking, action endpoints, and visual rhythm only', ['identity', 'wardrobe', 'product appearance', 'color grade', 'final texture']],
  character_product_state: ['approved relationship and state between character and product', ['identity', 'wardrobe', 'product appearance', 'scene', 'camera', 'color grade', 'story timing', 'final texture']],
  expression_board: ['script-required facial expression states', ['identity', 'wardrobe', 'scene', 'camera', 'product appearance']],
  wardrobe_board: ['approved reusable wardrobe and styling', ['identity', 'scene', 'camera', 'product appearance', 'story action']],
  color_board: ['color roles and their allowed usage ranges', ['identity', 'wardrobe structure', 'product structure', 'camera', 'story action']],
  dialogue_audio_reference: ['speaker order, vocal tone, pauses, cadence, and mouth-timing clock only; written prompt text supplies dialogue words', ['dialogue wording', 'visual identity', 'wardrobe', 'product appearance', 'scene', 'camera', 'framing']],
  timing_audio_reference: ['dialogue entry timing, cadence, pauses, stress, speaker handoff, action clock and trim window only', ['dialogue wording', 'final speaker timbre', 'speaker identity', 'visual identity', 'wardrobe', 'product appearance', 'scene', 'camera', 'framing']],
  source_audio_candidate: ['exact approved source-audio waveform, dialogue words, original speaker timbre, cadence, pauses, ambient sound, dialogue and lipsync clock, trim window, and final-mux candidate', ['visual identity', 'wardrobe', 'product appearance', 'scene', 'camera', 'framing']]
});

const AUDIO_ASSET_TYPES = new Set(['dialogue_audio_reference', 'timing_audio_reference', 'source_audio_candidate']);
const VIDEO_ASSET_TYPES = new Set(['spatial_control_animatic', 'depth_video_reference', 'source_video_reference']);
const MULTI_INSTANCE_SEGMENT_ASSET_TYPES = new Set(['identity_pair_board']);
// Some generated-control profiles describe a single atomic view rather than a
// canonical multi-view board.  Preserve their profile-specific pixel audit,
// then resolve them to the canonical asset responsibility for manifest use.
const ASSET_TYPE_ALIASES = Object.freeze({
  first_frame_state_v1: 'first_frame_state',
  character_front_face_closeup_v1: 'character_identity_single_view',
  character_hands_local_board_v1: 'character_board',
  character_identity_source_visible_v1: 'character_identity_single_view',
  character_identity_source_face_crop_v1: 'character_identity_single_view',
  character_expression_single_view: 'expression_board',
  scene_multiview_v1: 'scene_multiview',
  postproduction_text_layer_v1: 'story_prop',
  story_prop_v1: 'story_prop',
  story_prop_set_v1: 'story_prop',
  character_wardrobe_product_state_v1: 'wardrobe_board',
  product_wearing_reference: 'character_product_state',
  color_board_v1: 'color_board'
});
const NON_MEDIA_SEGMENT_REQUIREMENTS = new Set(['continuous_camera_path_contract']);
const MULTI_PROJECT_ASSET_TYPES = new Set(['character_product_state']);

// Source-modification plans may retain human-readable editorial labels for a
// scrubbed controller and for deterministic post-production graphics.  The
// generation manifest needs canonical capability types, however: each named
// B-roll controller is a director-view proxy, while the graphics map is an
// out-of-band post responsibility rather than model media.  Keep this bridge
// narrow and explicit so arbitrary prose cannot silently become an asset.
const SOURCE_MODIFICATION_CONTROL_REQUIREMENT_ALIASES = Object.freeze({
  'anonymous-broll-control-br001': 'director_view_proxy',
  'anonymous-broll-control-br002': 'director_view_proxy',
  'anonymous-broll-control-br003': 'director_view_proxy',
  'anonymous-broll-control-br004': 'director_view_proxy'
});
const SOURCE_MODIFICATION_NON_MEDIA_REQUIREMENTS = new Set(['source-timed-graphic-overlay-map']);

function canonicalSegmentRequirement(type) {
  return SOURCE_MODIFICATION_CONTROL_REQUIREMENT_ALIASES[type] ?? type;
}

export function canonicalAssetType(value) {
  return ASSET_TYPE_ALIASES[value] ?? value;
}

// A selected pixel image can also carry a story-state registration. Never
// treat the ordinary JSON story-state authority as model identity media.
export function isIdentityStoryStateImage(artifact) {
  return artifact?.type === 'character_story_state' && artifact.status === 'locked'
    && artifact.mediaKind === 'image' && /\.(png|jpe?g|webp)$/i.test(artifact.path ?? '')
    && typeof artifact.characterId === 'string' && artifact.characterId.trim() !== ''
    && /^[a-f0-9]{64}$/i.test(artifact.sha256 ?? '')
    && /\bidentity\b/i.test(artifact.purpose ?? '') && /\bonly\b/i.test(artifact.purpose ?? '')
    && (artifact.assetType === undefined || canonicalAssetType(artifact.assetType) === 'character_identity_single_view');
}

export function canonicalProjectAssetType(artifact) {
  return isIdentityStoryStateImage(artifact) ? 'character_identity_single_view' : canonicalAssetType(artifact?.assetType);
}

function mappedIdentityItem(project, artifact, item) {
  const binding = project.verifiedIdentityStoryStateBindings?.[artifact.id];
  if (!binding) return item;
  const master = currentArtifactsOf(project.artifacts ?? []).find(a => a.id === binding.masterArtifactId);
  if (!isIdentityStoryStateImage(artifact) || binding.sourceArtifactId !== artifact.id
    || binding.sourceArtifactRevision !== artifact.revision || binding.sourceArtifactSha256 !== artifact.sha256
    || binding.sourceCharacterId !== artifact.characterId || master?.type !== 'character_acting_master'
    || master.status !== 'locked' || master.revision !== binding.masterArtifactRevision
    || master.sha256 !== binding.masterArtifactSha256 || master.characterId !== binding.characterId) {
    throw new Error(`identity acting master binding does not match ${artifact.id}`);
  }
  return { ...item, characterId: binding.characterId, sourceCharacterId: artifact.characterId,
    identityMasterBinding: structuredClone(binding) };
}

function isMethodOnlyCloth(artifact) {
  return artifact?.assetType === 'story_prop_v1' && artifact.videoBindingAllowed === false
    && artifact.authority === 'intra-asset blank cloth method demonstration only';
}

function requiresPixelVisualAudit(artifact) {
  return artifact.mediaKind !== 'audio';
}

// The simple-remake core assets and the two explicitly user-bound controls
// below are either supplied by the user or derived locally from the locked
// source. Their semantic role is checked again in the generation package;
// forcing a second visible asset checkpoint would contradict this profile's
// documented three human gates.
function isMachineDelegatedSimpleRemakeAsset(project, artifact) {
  return workflowProfileIdOf(project) === 'simple_remake'
    && artifact?.status === 'locked'
    && ['project_asset', 'segment_asset'].includes(artifact.type)
    && ['depth_video_reference', 'initial_blocking', 'product_reference', 'expression_board', 'source_audio_candidate'].includes(artifact.assetType);
}

function requireObject(value, field) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`${field} must be an object`);
}

function isCurrentArtifact(artifact) {
  return typeof artifact?.invalidatedByScopeRevisionId !== 'string';
}

function lockedArtifact(artifacts, type, label) {
  const candidates = artifacts
    .filter((artifact) => artifact.type === type && artifact.status === 'locked' && isCurrentArtifact(artifact))
    .sort((left, right) => right.revision - left.revision || left.id.localeCompare(right.id));
  if (candidates.length > 1 && candidates[0].revision === candidates[1].revision) {
    throw new Error(`multiple locked ${label} artifacts have revision ${candidates[0].revision}`);
  }
  const found = candidates[0];
  if (!found) throw new Error(`a locked ${label} artifact is required`);
  assertArtifact(found);
  return found;
}

function lockedObservedHandoff(artifacts, previousSegmentId) {
  const candidates = artifacts
    .filter((artifact) => artifact.type === 'handoff'
      && artifact.segmentId === previousSegmentId
      && artifact.status === 'locked'
      && artifact.observed === true
      && isCurrentArtifact(artifact))
    .sort((left, right) => right.revision - left.revision || left.id.localeCompare(right.id));
  if (candidates.length > 1 && candidates[0].revision === candidates[1].revision) {
    throw new Error(`multiple locked observed handoff artifacts have revision ${candidates[0].revision}`);
  }
  const found = candidates[0];
  if (!found) throw new Error(`a locked observed handoff for ${previousSegmentId} is required`);
  assertObservedHandoffArtifact(found);
  return found;
}

function lockedCanonicalHdRestorationHandoff(artifacts, previousSegmentId, observedHandoff) {
  const candidates = artifacts
    .filter((artifact) => artifact.type === 'handoff'
      && artifact.segmentId === previousSegmentId
      && artifact.status === 'locked'
      && artifact.handoffKind === 'canonical_hd_restoration'
      && artifact.observed !== true
      && artifact.sourceArtifactId === observedHandoff.id
      && artifact.sourceArtifactSha256 === observedHandoff.sha256
      && isCurrentArtifact(artifact))
    .sort((left, right) => right.revision - left.revision || left.id.localeCompare(right.id));
  if (candidates.length > 1 && candidates[0].revision === candidates[1].revision) {
    throw new Error(`multiple locked canonical HD restoration handoff artifacts have revision ${candidates[0].revision}`);
  }
  const found = candidates[0];
  if (!found) {
    throw new Error(`a locked canonical HD restoration handoff derived from ${observedHandoff.id} is required`);
  }
  assertCanonicalHdRestorationHandoffArtifact(found);
  return found;
}

function lockedHandoffReconciliation(artifacts, previousSegmentId, nextSegmentId, observedHandoff, project) {
  const candidates = currentArtifactsOf(artifacts, artifact => artifact.type === 'handoff_reconciliation'
    && artifact.segmentId === nextSegmentId
    && artifact.previousSegmentId === previousSegmentId
    && artifact.nextSegmentId === nextSegmentId
    && artifact.status === 'locked'
    && artifact.decision === 'PASS'
    && artifact.observedHandoffId === observedHandoff.id
    && artifact.observedHandoffSha256 === observedHandoff.sha256
    && (!project.verifiedSegmentationId || artifact.sourceSegmentationId === project.verifiedSegmentationId)
    && (!project.verifiedSegmentationSha256 || artifact.sourceSegmentationSha256 === project.verifiedSegmentationSha256));
  if (candidates.length !== 1) {
    throw new Error(`exactly one locked PASS handoff reconciliation from ${previousSegmentId} to ${nextSegmentId} is required`);
  }
  assertArtifact(candidates[0]);
  return candidates[0];
}

function manifestItem(type, source, segmentId, scope, { sceneFirstFrameAuthority = false } = {}) {
  if (!['project', 'segment'].includes(scope)) throw new Error(`asset manifest scope must be project or segment: ${scope ?? ''}`);
  if (source && AUDIO_ASSET_TYPES.has(type) && source.mediaKind !== 'audio') {
    throw new Error(`${type} ${source.id} must declare mediaKind audio`);
  }
  if (source && VIDEO_ASSET_TYPES.has(type) && source.mediaKind !== 'video') {
    throw new Error(`${type} ${source.id} must declare mediaKind video`);
  }
  if (source && type === 'first_frame_state' && source.mediaKind !== 'image') {
    throw new Error(`first_frame_state ${source.id} must declare mediaKind image`);
  }
  let [responsibility, mustNotControl] = RESPONSIBILITIES[type];
  const timbreOnly = source?.authorityScope === 'speaker_timbre_only';
  if (timbreOnly) {
    if (type !== 'dialogue_audio_reference' || source.mediaKind !== 'audio'
      || typeof source.characterId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,191}$/.test(source.characterId)) {
      throw new Error(`speaker_timbre_only ${source.id} requires a dialogue audio reference with an explicit characterId`);
    }
    responsibility = 'the explicitly mapped character vocal timbre and accent only; current prompt supplies new dialogue words and timing';
    mustNotControl = ['dialogue wording', 'reference dialogue words', 'dialogue_words', 'dialogue_timing', 'speaker_timing', 'cadence', 'pauses', 'stress', 'action_clock', 'action_timing', 'trim_window', 'dialogue_lipsync_clock', 'exact waveform preservation', 'visual identity', 'wardrobe', 'product appearance', 'scene', 'camera', 'framing'];
  }
  if (type === 'initial_blocking' && sceneFirstFrameAuthority) {
    responsibility = 'locked scene opening frame: same adviser face, hair, wardrobe, scene, lighting, fixed camera, and initial positions and gesture only';
    mustNotControl = ['product structure or color', 'customer identity', 'later story action or timing', 'dialogue wording', 'audio', 'unseen appearance'];
  }
  // A timing reference can be deliberately non-dialogue (for example,
  // generated mineral SFX that synchronise visible state changes).  Its locked
  // descriptor is the authority for that narrow role.  Do not overwrite it
  // with the generic dialogue-clock template during manifest compilation.
  if (type === 'timing_audio_reference'
    && typeof source?.responsibility === 'string' && source.responsibility.trim() !== ''
    && Array.isArray(source?.mustNotControl) && source.mustNotControl.length > 0) {
    responsibility = source.responsibility;
    mustNotControl = source.mustNotControl;
  }
  if (type === 'character_board' && source?.assetType === 'character_hands_local_board_v1') {
    responsibility = 'hands-only presenter anatomy, natural skin, red nails, left green bracelet, and the declared local leg and black-shorts scope only';
    mustNotControl = ['face', 'hair', 'full-body proportions', 'identity beyond the declared local body parts', 'scene', 'camera', 'product appearance', 'story action', 'color grade', 'reference-board layout'];
  } else if (type === 'character_identity_single_view' && isIdentityStoryStateImage(source)) {
    responsibility = source.purpose.split(';')[0].trim();
    mustNotControl = ['background', 'scene', 'pose', 'story action', 'camera', 'framing', 'pants color', 'bag shoulder side', 'body proportions', 'product appearance', 'story timing'];
  } else if (type === 'character_identity_single_view' && source?.assetType === 'character_identity_source_visible_v1') {
    responsibility = 'single identity, face, hair, white mesh top, plaid skirt, and body proportions visible in the source frame from head through at least the knees only';
    mustNotControl = ['source scene appearance or layout', 'story action', 'camera', 'product appearance', 'text', 'watermark', 'UI', 'color grade', 'unseen full-body proportions', 'reference-board layout'];
  } else if (type === 'character_identity_single_view' && source?.assetType === 'character_identity_source_face_crop_v1') {
    responsibility = 'exact source-visible low-resolution face and hair identity only; no invented unresolved facial or hair detail';
    mustNotControl = ['unresolved skin texture', 'unresolved eye direction', 'unseen hair styling or hair detail', 'expression timing', 'wardrobe', 'body proportions', 'background', 'scene', 'camera', 'lighting', 'first frame', 'product appearance', 'audio'];
  } else if (type === 'character_identity_single_view' && source?.assetType === 'character_front_face_closeup_v1') {
    responsibility = 'talking-head inner-face identity and stable facial feature proportions only';
    mustNotControl = ['expression timing', 'smile intensity', 'hair', 'hairline', 'earrings', 'ears', 'neck', 'wardrobe', 'body proportions', 'background', 'scene', 'camera', 'product appearance', 'story action', 'lighting', 'color grade'];
  } else if (type === 'director_view_proxy' && source?.mediaKind === 'video'
    && /anonymous B-roll controller only/i.test(source?.authorityScope ?? '')
    && source?.sourceTimedGraphicOverlayMap) {
    // A scrubbed source B-roll clip is timing/blocking evidence only.  It
    // deliberately still contains editorial text, guide marks and opaque face
    // masks, so the generic proxy contract would be unsafe: it could turn
    // those pixels into requested generated content.  Keep this exception
    // narrow and make every prohibited transfer visible in the manifest that
    // later becomes the Seedance media-binding contract.
    responsibility = 'source-relative composition, camera scale, pacing, action clock, non-head blocking, occlusion, and trim boundary only';
    mustNotControl = [
      'final visual pixels',
      'old or source identity',
      'head or face',
      'gray face masks',
      'body identity',
      'wardrobe identity',
      'product identity or product appearance',
      'readable text',
      'subtitles',
      'labels',
      'arrows',
      'red guide lines',
      'logos',
      'watermarks',
      'disclaimers',
      'marketing claims',
      'source audio',
      'final audio',
      'final texture',
      'final color'
    ];
  } else if (type === 'director_view_proxy' && source?.mediaKind === 'video'
    && /(?:original-video authority|source-video (?:bytes|authority))/i.test(source?.authorityScope ?? '')) {
    responsibility = 'exact original-video authority for every source-visible pixel, action, expression timing, lip shape, gaze, blink, head and hand movement, hair, wardrobe, body, product, subtitle, B-roll, transition, composition, camera and lighting outside the explicitly replaced inner-face identity';
    mustNotControl = ['the replacement inner-face identity only'];
  } else if (type === 'expression_board' && source?.simpleRemakeIdentityReference === true) {
    responsibility = 'single protagonist facial identity, face proportions, hairline, facial features and the approved range of expressions only';
    mustNotControl = ['reference-board grid layout', 'white background', 'blue top or any reference wardrobe', 'reference lighting', 'scene', 'camera', 'body proportions', 'product appearance', 'story action', 'color grade'];
  } else if (type === 'character_product_state' && source?.assetType === 'product_wearing_reference') {
    responsibility = 'approved garment color, wearing fit, and existing product surface-pattern state only; canonical product reference remains the sole owner of product structure';
    mustNotControl = ['new identity', 'non-product wardrobe', 'product structure', 'new surface patterns', 'scene', 'camera', 'action timing'];
  } else if (type === 'character_product_state' && source?.mediaKind === 'video' && source?.sourcePreservation?.kind === 'source_preservation') {
    responsibility = 'retain the exact source-visible identities, wardrobe, actions, timing, composition and camera within the approved source segment; source character-product state only';
    mustNotControl = ['new identities', 'unseen anatomy', 'unapproved state changes'];
  } else if (type === 'character_product_state' && source?.ownerScope === 'unique_global_owner') {
    responsibility = 'unique global owner of identity, face, hair, wardrobe, clay material, background, and long-term body proportions; also owns its approved local chest state';
    mustNotControl = ['camera path', 'story timing', 'other approved pain-state local geometry'];
  } else if (type === 'character_product_state' && source?.stateRole === 'sag_after_flat_profile') {
    responsibility = 'local flat chest geometry, upright posture, and the strict 90-degree side-angle endpoint only';
    mustNotControl = ['identity', 'wardrobe', 'product appearance', 'scene', 'camera path', 'subject scale', 'crop', 'color grade', 'story timing', 'final texture'];
  } else if (type === 'character_product_state' && source?.stateRole === 'right_sidebreast_before') {
    responsibility = 'local right-arm-raised pose, right underarm bulge geometry, and character-right three-quarter direction only';
    mustNotControl = ['identity', 'wardrobe', 'product appearance', 'scene', 'camera path', 'subject scale', 'crop', 'color grade', 'story timing', 'final texture'];
  } else if (type === 'character_product_state' && source?.stateRole === 'right_sidebreast_after') {
    responsibility = 'local same-side raised-arm pose, smooth right underarm geometry, and character-right three-quarter direction only';
    mustNotControl = ['identity', 'wardrobe', 'product appearance', 'scene', 'camera path', 'subject scale', 'crop', 'color grade', 'story timing', 'final texture'];
  }
  if (isMethodOnlyCloth(source)) throw new Error('method-only cloth is out-of-band evidence, not a capability prop or model input');
  if (source?.assetType === POSTPRODUCTION_TEXT_PROFILE) {
    assertPostproductionTextDescriptor(source);
    if (source.postproductionText.segmentId !== segmentId) throw new Error('postproduction text layer must belong to this exact segment');
    responsibility = 'editable post-production text and static layout only; not cloth geometry or dynamic compositing evidence';
    mustNotControl = ['identity', 'wardrobe', 'cloth geometry', 'scene', 'motion', 'audio', 'model media', 'dynamic compositing'];
  }
  const item = {
    id: source?.id ?? `${segmentId}-${type}`,
    type,
    scope,
    status: source?.status ?? 'awaiting_review',
    responsibility,
    mustNotControl: [...mustNotControl]
  };
  if (scope === 'segment') item.segmentId = source?.segmentId ?? segmentId;
  if (source) {
    item.revision = source.revision;
    item.path = source.path;
    item.lockedByReviewId = source.lockedByReviewId;
    item.sha256 = source.sha256;
    if (isIdentityStoryStateImage(source)) item.sourceArtifactType = source.type;
    if (source.assetType === 'product_wearing_reference' || source.assetType === 'character_hands_local_board_v1') {
      item.sourceAssetType = source.assetType;
    }
    if (type === 'character_identity_single_view' && source.assetType === 'character_front_face_closeup_v1'
      && source.generatedReconstruction === true) item.sourceAssetType = source.assetType;
    if (source.characterId) item.characterId = source.characterId;
    if (timbreOnly) item.authorityScope = 'speaker_timbre_only';
    if (source.sceneId) item.sceneId = source.sceneId;
    if (source.stateRole) item.stateRole = source.stateRole;
    if (source.ownerScope) item.ownerScope = source.ownerScope;
    if (source.visualContractVersion) item.visualContractVersion = source.visualContractVersion;
    else if (['character_board', 'character_reference_three_panel', 'character_identity_material_board_v1', 'character_front_face_closeup_v1', 'character_identity_single_view'].includes(type)
      && source.visualAuditId) item.visualContractVersion = 1;
    if (source.visualAuditId) item.visualAuditId = source.visualAuditId;
    if (source.mediaKind) item.mediaKind = source.mediaKind;
    if (source.assetType === POSTPRODUCTION_TEXT_PROFILE) {
      item.sourceAssetType = source.assetType; item.postproductionText = structuredClone(source.postproductionText);
      item.generationInputAllowed = false; item.excludeFromGeneration = true; item.excludeFromGenerationReason = 'code-native post-production text only';
    }
    if (source.sourcePreservation) item.sourcePreservation = structuredClone(source.sourcePreservation);
    if (source.sourceFaceCrop) { item.sourceFaceCrop = structuredClone(source.sourceFaceCrop); item.sourceAssetType = source.assetType; }
    if (source.segmentationId) item.segmentationId = source.segmentationId;
    if (source.segmentationSha256) item.segmentationSha256 = source.segmentationSha256;
    if (source.required === false) item.required = false;
    if (source.excludeFromGeneration === true) item.excludeFromGeneration = true;
    if (source.generationInputAllowed === false) {
      item.generationInputAllowed = false;
      item.required = false;
      item.excludeFromGeneration = true;
      item.excludeFromGenerationReason = 'excluded: locked source artifact forbids generation upload';
    }
    if (Array.isArray(source.shotIds)) item.shotIds = [...source.shotIds];
    if (Array.isArray(source.sourceAssetIds)) item.sourceAssetIds = [...source.sourceAssetIds];
    if (Array.isArray(source.identitySlotBindings)) item.identitySlotBindings = structuredClone(source.identitySlotBindings);
    if (source.compositionMethod) item.compositionMethod = source.compositionMethod;
    if (source.sourceControlModelId) item.sourceControlModelId = source.sourceControlModelId;
    if (source.sourceControlModelSha256) item.sourceControlModelSha256 = source.sourceControlModelSha256;
    if (source.sourceTimedGraphicOverlayMap) {
      item.sourceTimedGraphicOverlayMap = structuredClone(source.sourceTimedGraphicOverlayMap);
    }
  }
  if (NARROW_CHARACTER_PROFILES[source?.assetType]) item.sourceAssetType = source.assetType;
  return item;
}

function requireLockedSegment(segment, label) {
  if (segment.status !== 'locked') throw new Error(`${label} ${segment.id} must be locked as approved`);
  if (typeof segment.lockedByReviewId !== 'string' || segment.lockedByReviewId.trim() === '') {
    throw new Error(`${label} ${segment.id} requires human review evidence`);
  }
}

// A story plan may deny a historical visual artifact because its pixels no
// longer meet the reviewed control contract.  The same file can have more
// than one legacy artifact record after a migration or re-review.  Excluding
// only one record would still let an alias of the denied pixels reach a later
// prompt.  Treat exact content/path aliases as denied too; a newly generated
// replacement with different pixels remains eligible.
function excludedAssetIdentity(stateArtifacts, excludedAssetIds) {
  const excluded = stateArtifacts.filter(artifact => excludedAssetIds.has(artifact.id));
  return {
    ids: excludedAssetIds,
    sha256: new Set(excluded.map(artifact => artifact.sha256).filter(Boolean)),
    paths: new Set(excluded.map(artifact => artifact.path).filter(Boolean))
  };
}

function isExcludedAssetAlias(artifact, excluded) {
  return excluded.ids.has(artifact.id)
    || (artifact.sha256 && excluded.sha256.has(artifact.sha256))
    || (artifact.path && excluded.paths.has(artifact.path));
}

// Locked story plans intentionally keep the exact asset IDs reviewed at Gate 2.
// Gate 3 may replace one of those candidates without reopening the story by
// registering a same-scope successor. Resolve that explicit lineage here so a
// stale draft predecessor cannot block the approved successor, while refusing
// ambiguous forks instead of guessing which replacement to use.
function resolveExplicitAssetSuccessor(artifacts, id, expectedType = null, reviewedSuccessors = null) {
  const byId = new Map(artifacts.map(artifact => [artifact.id, artifact]));
  let current = byId.get(id);
  if (!current || (expectedType && current.type !== expectedType)) return null;
  const lineageType = expectedType ?? current.type;
  const visited = new Set();
  while (true) {
    if (visited.has(current.id)) throw new Error(`asset successor lineage contains a cycle at ${current.id}`);
    visited.add(current.id);
    const successors = artifacts.filter(candidate => candidate.supersedesArtifactId === current.id && isCurrentArtifact(candidate));
    const reviewedTargetId = reviewedSuccessors?.[current.id] ?? null;
    if (reviewedTargetId) {
      const reviewedTarget = byId.get(reviewedTargetId);
      if (!reviewedTarget) throw new Error(`reviewed asset successor ${reviewedTargetId} does not exist`);
      if (reviewedTarget.type !== lineageType) throw new Error(`reviewed asset successor ${reviewedTargetId} changes type from ${lineageType}`);
      if (successors.length > 0 && !successors.some(candidate => candidate.id === reviewedTargetId)) {
        const explicitFinal = successors.length === 1
          ? resolveExplicitAssetSuccessor(artifacts, successors[0].id, lineageType, reviewedSuccessors)
          : null;
        if (!explicitFinal || explicitFinal.id !== reviewedTargetId) {
          throw new Error(`reviewed asset successor ${reviewedTargetId} conflicts with explicit lineage for ${current.id}`);
        }
      }
      current = reviewedTarget;
      continue;
    }
    if (successors.length === 0) return current;
    if (successors.length !== 1) throw new Error(`asset ${current.id} has ambiguous successors: ${successors.map(item => item.id).join(', ')}`);
    if (successors[0].type !== lineageType) throw new Error(`asset successor ${successors[0].id} changes type from ${lineageType}`);
    current = successors[0];
  }
}

function orderedSegments(segments, project) {
  if (!Array.isArray(segments) || segments.length === 0) throw new Error('canonical project segment order is required');
  if (hasVerifiedStorySegmentOrder(segments, project)) return [...segments];
  const seen = new Set();
  const parsed = segments.map((segment) => {
    const match = /^segment-(\d{3,})$/.exec(segment?.id ?? '');
    if (!match) throw new Error(`invalid segment ID: ${segment?.id ?? ''}`);
    const number = Number(match[1]);
    if (!Number.isSafeInteger(number) || number < 1 || `segment-${String(number).padStart(3, '0')}` !== segment.id) {
      throw new Error(`invalid segment ID: ${segment.id}`);
    }
    if (seen.has(segment.id)) throw new Error(`duplicate segment ID: ${segment.id}`);
    seen.add(segment.id);
    return { number, segment };
  }).sort((left, right) => left.number - right.number);
  for (let index = 0; index < parsed.length; index += 1) {
    if (parsed[index].number !== index + 1) throw new Error('segment IDs must form a contiguous sequence starting at segment-001');
  }
  return parsed.map(({ segment }) => segment);
}

function canonicalSegmentContext(project, requested) {
  const segments = orderedSegments(project.segments, project);
  const matching = segments.filter(({ id }) => id === requested.id);
  if (matching.length !== 1) throw new Error(`canonical segment ${requested.id} must appear exactly once`);
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    const expectedPrevious = index === 0 ? null : segments[index - 1].id;
    const expectedNext = index === segments.length - 1 ? null : segments[index + 1].id;
    if (segment.previousSegmentId !== expectedPrevious) {
      throw new Error(`segment ${segment.id} previousSegmentId must be ${expectedPrevious ?? 'null'} in canonical order`);
    }
    if (segment.nextSegmentId !== expectedNext) {
      throw new Error(`segment ${segment.id} nextSegmentId must be ${expectedNext ?? 'null'} in canonical order`);
    }
  }
  const index = segments.indexOf(matching[0]);
  const canonical = matching[0];
  if (requested.previousSegmentId !== canonical.previousSegmentId || requested.nextSegmentId !== canonical.nextSegmentId) {
    throw new Error(`requested segment ${requested.id} disagrees with canonical segment relationships`);
  }
  return { canonical, index, segments };
}

export function requiresObservedHandoff(segment, index) {
  if (index === 0 && (segment.previousSegmentId === null || segment.previousSegmentId === undefined)) return false;
  if (segment.continuityStrategy === undefined) return true;
  if (!['canonical_open', 'editorial_cut', 'continuous_proxy_handoff'].includes(segment.continuityStrategy)) {
    throw new Error(`unknown continuityStrategy for ${segment.id}: ${segment.continuityStrategy}`);
  }
  return segment.continuityStrategy === 'continuous_proxy_handoff';
}

function requirePriorGate(project, index, currentSegment) {
  if (index === 0 || !requiresObservedHandoff(currentSegment, index)) {
    return { observedHandoff: null, canonicalHdRestorationHandoff: null, handoffReconciliation: null };
  }
  const previous = project.segments[index - 1];
  requireLockedSegment(previous, 'earlier segment');
  const observedHandoff = lockedObservedHandoff(project.artifacts, previous.id);
  if (!(project.verifiedObservedHandoffIds ?? []).includes(observedHandoff.id)) {
    throw new Error(`observed handoff ${observedHandoff.id} requires verified file and human review evidence`);
  }
  // The canonical-HD restoration proxy and the three-way reconciliation are
  // realism-v2 contracts.  Legacy workflow/realism-v1 projects historically
  // hand off the reviewed observed frame directly; requiring v2 derivatives
  // here would make a readable v1 project impossible to continue.
  const canonicalHdRestorationHandoff = project.realismContractsVersion === 2
    ? lockedCanonicalHdRestorationHandoff(project.artifacts, previous.id, observedHandoff)
    : null;
  const handoffReconciliation = project.realismContractsVersion === 2
    ? lockedHandoffReconciliation(project.artifacts, previous.id, currentSegment.id, observedHandoff, project)
    : null;
  return { observedHandoff, canonicalHdRestorationHandoff, handoffReconciliation };
}

// A two-age identity is an exceptional story-bound input contract, not a
// general permission to attach multiple identities to one character.
export function bindStoryIdentityAgeCoverage(project, story, payload, manifest) {
  const decision = payload?.finalExecutionDecision;
  if (!story || story.status !== 'locked' || story.type !== 'story_plan'
    || project.verifiedStoryPlanId !== story.id || payload?.id !== story.id
    || project.verifiedStoryPlanPayloadSha256 !== story.sha256
    || !['minimum_inputs_experimental', 'four_inputs_outer_triangle_control'].includes(decision?.inputStrategy)) return manifest;
  const plans = (payload.assetPlan ?? []).filter(p => p.assetType === 'character_front_face_closeup_v1' && p.decision === 'required');
  if (plans.length !== 1 || plans[0].artifactIds?.length !== 2 || new Set(plans[0].artifactIds).size !== 2) return manifest;
  const reuse = decision.firstFrameReuse;
  const openingPlan = (payload.assetPlan ?? []).find(p => p.assetType === 'first_frame_state' && p.decision === 'required'
    && p.artifactIds?.length === 1 && p.artifactIds[0] === reuse?.artifactId && p.reusedFromAssetId === reuse?.reusedFromArtifactId);
  if (!openingPlan || reuse.duplicateMediaUploadRequired !== false || !plans[0].artifactIds.includes(reuse.reusedFromArtifactId)) {
    throw new Error('identity age coverage requires exact approved opening reuse');
  }
  const resolve = id => resolveExplicitAssetSuccessor(project.artifacts ?? [], id, 'project_asset', project.resolvedAssetSuccessorMap);
  const pair = plans[0].artifactIds.map(sourceId => {
    const original = (project.artifacts ?? []).find(a => a.id === sourceId);
    const source = resolve(sourceId);
    if (!source || source.status !== 'locked' || source.assetType !== 'character_front_face_closeup_v1'
      || source.mediaKind !== 'image' || source.generationInputAllowed === false
      || !source.characterId || !/^[a-f0-9]{64}$/i.test(source.sha256 ?? '')
      || (source.id !== sourceId && original?.sha256 !== source.sha256)) throw new Error('identity age coverage source/profile/SHA mismatch');
    const item = manifest.items.find(i => i.id === source.id);
    if (!item || item.type !== 'character_identity_single_view' || item.sha256 !== source.sha256
      || item.revision !== source.revision || item.characterId !== source.characterId) throw new Error('identity age coverage manifest source mismatch');
    item.sourceAssetType = source.assetType;
    item.responsibility = 'same adult character facial identity, visible age state and hair silhouette only';
    item.mustNotControl = ['neckline', 'wardrobe', 'unseen full-body proportions', 'scene', 'camera', 'lighting', 'color grade', 'product appearance', 'story action', 'expression timing'];
    return { sourceArtifactId: sourceId, id: source.id, revision: source.revision, sha256: source.sha256, characterId: source.characterId, sourceAssetType: source.assetType };
  });
  if (pair[0].characterId !== pair[1].characterId || pair[0].id === pair[1].id) throw new Error('identity age coverage must bind exactly one character and two distinct age inputs');
  const products = (payload.assetPlan ?? []).filter(p => p.assetType === 'product_reference' && p.decision === 'required');
  const planned = decision.plannedImageInputArtifactIds;
  const fourInputs = decision.inputStrategy === 'four_inputs_outer_triangle_control';
  const inputCount = fourInputs ? 4 : 3;
  let propCoverage = null;
  if (fourInputs) {
    const props = (payload.assetPlan ?? []).filter(p => p.assetType === 'story_prop' && p.decision === 'required');
    if (props.length !== 1 || props[0].artifactIds?.length !== 1) throw new Error('four-image age coverage requires exactly one approved story prop');
    const sourceId = props[0].artifactIds[0];
    const prop = resolve(sourceId);
    const original = (project.artifacts ?? []).find(a => a.id === sourceId);
    const item = manifest.items.find(i => i.id === prop?.id);
    if (!prop || prop.status !== 'locked' || prop.assetType !== 'story_prop_v1'
      || prop.mediaKind !== 'image' || prop.generationInputAllowed !== true || prop.characterId
      || typeof prop.lockedByReviewId !== 'string' || !/^[a-f0-9]{64}$/i.test(prop.sha256 ?? '')
      || prop.id !== sourceId && original?.sha256 !== prop.sha256
      || !item || item.type !== 'story_prop' || item.sha256 !== prop.sha256 || item.revision !== prop.revision
      || item.excludeFromGeneration === true || !planned?.includes(sourceId)) throw new Error('four-image age coverage prop profile/lock/SHA binding mismatch');
    const audit = requireMatchingAssetVisualAudit(project, prop);
    if (audit.status !== 'locked' || audit.decision !== 'PASS' || audit.inspectionMode !== 'multimodal_pixels'
      || audit.inspectorContextMode !== 'clean_zero_context' || audit.observedIdentityCount !== 0
      || audit.blockerCount !== 0) throw new Error('four-image age coverage requires independently pixel-audited prop');
    item.responsibility = 'old outer triangle briefs silhouette and grey-brown matte material only';
    item.mustNotControl = ['identity', 'age', 'body proportions', 'inner product', 'wardrobe', 'scene', 'camera', 'story timing', 'tear connection physics', 'action'];
    propCoverage = { sourceArtifactId: sourceId, id: prop.id, revision: prop.revision, sha256: prop.sha256,
      sourceAssetType: prop.assetType, visualAuditId: audit.id, lockedByReviewId: prop.lockedByReviewId };
  }
  if (products.length !== 1 || products[0].artifactIds?.length !== 1 || !Array.isArray(planned)
    || planned.length !== inputCount || new Set(planned).size !== inputCount
    || [...plans[0].artifactIds, products[0].artifactIds[0], ...(propCoverage ? [propCoverage.sourceArtifactId] : [])].some(id => !planned.includes(id))) throw new Error('identity age coverage requires exact approved image strategy');
  const product = resolve(products[0].artifactIds[0]);
  if (!product || product.status !== 'locked' || product.assetType !== 'product_reference'
    || !manifest.items.some(i => i.id === product.id && i.type === 'product_reference' && i.sha256 === product.sha256)) throw new Error('identity age coverage product binding mismatch');
  const opening = resolve(reuse.artifactId);
  const old = pair.find(p => p.sourceArtifactId === reuse.reusedFromArtifactId);
  const alias = manifest.items.find(i => i.id === opening?.id);
  if (!opening || opening.assetType !== 'first_frame_state' || opening.status !== 'locked'
    || !alias || alias.type !== 'first_frame_state' || opening.characterId !== old.characterId
    || opening.sha256 !== old.sha256 || alias.sha256 !== old.sha256 || alias.characterId !== old.characterId
    || alias.revision !== opening.revision || alias.mediaKind !== 'image') throw new Error('identity age coverage opening pixels must exactly reuse aged identity');
  alias.excludeFromGeneration = true;
  alias.required = false;
  alias.excludeFromGenerationReason = 'same-SHA opening reuses approved aged identity; no duplicate media upload';
  const storyBinding = { id: story.id, revision: story.revision, sha256: story.sha256 };
  manifest.storyPlanBinding = storyBinding;
  manifest.identityAgeCoverage = { version: 1, inputStrategy: decision.inputStrategy, storyPlanBinding: { ...storyBinding },
    characterId: old.characterId, pair, generationImageIds: [...pair.map(p => p.id), product.id, ...(propCoverage ? [propCoverage.id] : [])],
    ...(propCoverage ? { propCoverage } : {}),
    firstFrameReuse: { id: opening.id, revision: opening.revision, sha256: opening.sha256,
      characterId: opening.characterId, reusedFromArtifactId: old.id, excludeFromGeneration: true } };
  return manifest;
}

function assertIdentityAgeCoverage(manifest, identityItems) {
  const c = manifest.identityAgeCoverage;
  const binding = manifest.storyPlanBinding;
  const fourInputs = c?.inputStrategy === 'four_inputs_outer_triangle_control';
  const inputCount = fourInputs ? 4 : 3;
  if (!c || c.version !== 1 || !['minimum_inputs_experimental', 'four_inputs_outer_triangle_control'].includes(c.inputStrategy)
    || !binding || !/^[a-f0-9]{64}$/i.test(binding.sha256 ?? '')
    || JSON.stringify(c.storyPlanBinding) !== JSON.stringify(binding)
    || manifest.sourceArtifactIds?.script !== binding.id || manifest.sourceArtifactIds?.shotlist !== binding.id
    || !Array.isArray(c.pair) || c.pair.length !== 2 || new Set(c.pair.map(p => p.id)).size !== 2
    || !Array.isArray(c.generationImageIds) || c.generationImageIds.length !== inputCount
    || new Set(c.generationImageIds).size !== inputCount) throw new Error('each character must use exactly one independent character_board; missing exact story identity age coverage');
  for (const ref of c.pair) {
    const items = identityItems.filter(i => i.id === ref.id);
    if (items.length !== 1 || ref.characterId !== c.characterId || ref.sourceAssetType !== 'character_front_face_closeup_v1'
      || !/^[a-f0-9]{64}$/i.test(ref.sha256 ?? '') || !c.generationImageIds.includes(ref.id)) throw new Error('identity age coverage pair binding changed');
    const item = items[0];
    if (item.type !== 'character_identity_single_view' || item.sourceAssetType !== ref.sourceAssetType
      || item.characterId !== ref.characterId || item.revision !== ref.revision || item.sha256 !== ref.sha256
      || item.mediaKind !== 'image' || item.excludeFromGeneration === true) throw new Error('identity age coverage input profile/SHA changed');
  }
  const r = c.firstFrameReuse;
  const aliases = identityItems.filter(i => i.id === r?.id);
  const old = c.pair.find(p => p.id === r?.reusedFromArtifactId);
  if (!r || !old || aliases.length !== 1 || r.sha256 !== old.sha256 || r.characterId !== c.characterId
    || r.excludeFromGeneration !== true || identityItems.length !== 3) throw new Error('identity age coverage opening reuse changed');
  const alias = aliases[0];
  if (alias.type !== 'first_frame_state' || alias.revision !== r.revision || alias.sha256 !== r.sha256
    || alias.characterId !== r.characterId || alias.excludeFromGeneration !== true) throw new Error('identity age coverage opening pixels/exclusion changed');
  const runtime = manifest.items.filter(i => i.excludeFromGeneration !== true && i.mediaKind === 'image');
  if (fourInputs) {
    const p = c.propCoverage;
    const props = runtime.filter(i => i.type === 'story_prop');
    const item = props[0];
    if (!p || p.sourceAssetType !== 'story_prop_v1' || props.length !== 1 || item.id !== p.id
      || item.revision !== p.revision || item.sha256 !== p.sha256 || item.visualAuditId !== p.visualAuditId
      || item.lockedByReviewId !== p.lockedByReviewId || !c.generationImageIds.includes(item.id)
      || item.characterId || !/^[a-f0-9]{64}$/i.test(p.sha256 ?? '')
      || item.responsibility !== 'old outer triangle briefs silhouette and grey-brown matte material only'
      || ['identity', 'age', 'inner product', 'tear connection physics', 'action'].some(role => !item.mustNotControl.includes(role))) {
      throw new Error('four-image age coverage prop identity/SHA/responsibility changed');
    }
  } else if (c.propCoverage) throw new Error('three-image age coverage cannot add a prop');
  if (runtime.length !== inputCount || runtime.some(i => !c.generationImageIds.includes(i.id))
    || runtime.filter(i => i.type === 'product_reference').length !== 1) throw new Error('identity age coverage generation image set changed');
}

// A reviewed exception can reduce a legacy identity profile to clothing/hair
// evidence. Resolve it through the exact audit matcher before excluding it
// from identity coverage; an unbound scope string is never authority.
export function wardrobeHairException(project, artifact, verifiedAudit) {
  if (canonicalProjectAssetType(artifact) !== 'character_identity_single_view'
    || !artifact.humanVisualExceptionId) return null;
  const matched = verifiedAudit ?? requireMatchingAssetVisualAudit(project, artifact);
  const exception = matched?.exception;
  if (exception?.authorityScope !== 'wardrobe_hair_only') return null;
  if (exception.acceptedFailedCheckIds?.length !== 1
    || exception.acceptedFailedCheckIds[0] !== 'front_full_body'
    || matched.audit?.failedCheckIds?.length !== 1
    || matched.audit.failedCheckIds[0] !== 'front_full_body'
    || matched.audit.blockerCount !== 1) {
    throw new Error('wardrobe_hair_only requires the exact front_full_body human exception');
  }
  return exception;
}

export function wardrobeHairManifestAuthority(artifact, exception) {
  return {
    type: 'wardrobe_board',
    sourceAssetType: artifact.assetType,
    authorityScope: 'wardrobe_hair_only',
    humanVisualExceptionBinding: { id: exception.id, sha256: exception.sha256, lockedByReviewId: exception.lockedByReviewId },
    responsibility: 'visible wardrobe and hairstyle only; no facial identity or body authority',
    mustNotControl: ['identity', 'face', 'body shape', 'body proportions', 'story action', 'scene', 'camera', 'product appearance']
  };
}

const FACE_BODY_ROLES = Object.freeze({
  face: ['facial identity and hair only; independent body reference owns wardrobe and body proportions',
    ['wardrobe', 'body proportions', 'pose', 'expression timing', 'background', 'scene', 'camera', 'lighting', 'story action', 'product appearance']],
  body: ['wardrobe and body proportions only; independent face reference owns facial identity and hair',
    ['identity', 'face', 'hair', 'pose', 'expression timing', 'background', 'scene', 'camera', 'lighting', 'story action', 'product appearance']]
});

// A verified story may explicitly select two disjoint authorities for one
// character. This is not a waiver for several interchangeable identity images.
function explicitFaceBodyPair(project, story, payload, canonical, candidates) {
  if (!story || payload?.id !== story.id || project.verifiedStoryPlanPayloadSha256 !== story.sha256
    || candidates.length !== 2 || new Set(candidates.map(a => a.characterId)).size !== 1
    || !Array.isArray(canonical.projectAssetIds)) return null;
  const face = candidates.find(a => a.assetType === 'character_front_face_closeup_v1');
  const body = candidates.find(a => a.assetType === 'character_identity_single_view');
  if (!face || !body || face.id === body.id || candidates.some(a => a.type !== 'project_asset'
    || a.mediaKind !== 'image' || !canonical.projectAssetIds.includes(a.id))) return null;
  for (const a of [face, body]) {
    const plans = (payload.assetPlan ?? []).filter(p => p.assetType === a.assetType && p.decision === 'required');
    if (plans.length !== 1 || !Array.isArray(plans[0].artifactIds)
      || plans[0].artifactIds.filter(id => id === a.id).length !== 1) return null;
    const characterIds = plans[0].artifactIds.filter(id => project.artifacts.some(x => x.id === id && x.characterId === a.characterId));
    if (characterIds.length !== 1 || characterIds[0] !== a.id) return null;
  }
  return { face, body };
}

function assertFaceBodyIdentityCoverage(manifest, identityItems) {
  const c = manifest.faceBodyIdentityCoverage, binding = c?.storyPlanBinding;
  if (c?.version !== 1 || c.segmentId !== manifest.segmentId || !binding
    || !/^[a-f0-9]{64}$/.test(binding.sha256 ?? '') || !binding.lockedByReviewId
    || manifest.sourceArtifactIds?.script !== binding.id || manifest.sourceArtifactIds?.shotlist !== binding.id
    || !Array.isArray(c.pairs) || !c.pairs.length
    || new Set(c.pairs.map(p => p.characterId)).size !== c.pairs.length
    || manifest.twoAgeInputContract || manifest.identityAgeCoverage || manifest.multiStateInputContract) {
    throw new Error('exact story-bound face/body identity coverage required');
  }
  for (const pair of c.pairs) {
    const members = identityItems.filter(i => i.characterId === pair.characterId);
    if (members.length !== 2 || pair.face?.id === pair.body?.id) throw new Error('face/body pair must have exactly two disjoint owners');
    for (const role of ['face', 'body']) {
      const ref = pair[role], item = members.find(i => i.id === ref?.id);
      const profile = role === 'face' ? 'character_front_face_closeup_v1' : 'character_identity_single_view';
      const [responsibility, forbidden] = FACE_BODY_ROLES[role];
      if (!item || item.type !== 'character_identity_single_view' || item.sourceArtifactType !== 'project_asset'
        || item.sourceAssetType !== profile || item.sha256 !== ref.sha256 || item.revision !== ref.revision
        || item.lockedByReviewId !== ref.lockedByReviewId || item.visualAuditId !== ref.visualAuditId
        || !/^[a-f0-9]{64}$/.test(ref.sha256 ?? '') || !ref.visualAuditId
        || item.responsibility !== responsibility || forbidden.some(v => !item.mustNotControl?.includes(v))) {
        throw new Error('face/body identity authority, profile, SHA or audit changed');
      }
    }
  }
  for (const item of identityItems) {
    if (identityItems.filter(i => i.characterId === item.characterId).length > 1
      && !c.pairs.some(p => p.characterId === item.characterId)) throw new Error('ambiguous identity outside explicit face/body pair');
  }
}

export function compileAssetManifest(project, segment) {
  requireObject(project, 'project');
  requireObject(segment, 'segment');
  const artifacts = Array.isArray(project.artifacts) ? project.artifacts.filter(isCurrentArtifact) : [];
  const { canonical, index, segments } = canonicalSegmentContext(project, segment);
  requireLockedSegment(canonical, 'current segment');
  let storyPlan = null;
  let excludedAssetIds = new Set();
  if ((project.workflowVersion ?? 1) >= 2) {
    storyPlan = artifacts.find(artifact => artifact.id === project.verifiedStoryPlanId
      && artifact.type === 'story_plan' && artifact.status === 'locked');
    if (!storyPlan) throw new Error('workflowVersion 2 requires verified locked story_plan evidence');
    assertArtifact(storyPlan);
    excludedAssetIds = new Set(storyPlan.excludedAssetIds ?? []);
  }
  const storyPlanPayload = project.verifiedStoryPlanPayload;
  const identityScope = resolveCharacterIdentityScope(storyPlanPayload);
  const visibleIdentityRoles = [...new Set((storyPlanPayload?.shotPlanning?.mode === 'single_take'
    ? [storyPlanPayload.shotPlanning.continuousTakePlan ?? {}] : storyPlanPayload?.shotPlanning?.shots ?? [])
    .filter(shot => !shot.segmentId || shot.segmentId === canonical.id)
    .flatMap(shot => shot.visibleCharacterIds ?? shot.characterIds
      ?? (storyPlanPayload?.shotPlanning?.mode === 'single_take' ? (storyPlanPayload.characters ?? []).map(c => c.characterId) : [])))];
  // A scoped legacy board label may reuse an explicitly selected, audited
  // single-view identity. This does not alias the types globally or discover
  // replacement assets: the locked story owns the role and locked segmentation
  // owns the exact input. Narrow material/front-face owners remain exact.
  const scopedSingleViewIds = new Map();
  const exactScopedStory = identityScope && storyPlan && storyPlanPayload?.id === storyPlan.id
    && project.verifiedStoryPlanPayloadSha256 === storyPlan.sha256
    && project.verifiedSegmentationId && project.verifiedSegmentationSha256;
  const explicitlySelectedIdentityRoles = [...new Set((canonical.projectAssetIds ?? [])
    .map(id => artifacts.find(a => a.id === id)?.characterId).filter(Boolean))];
  if (exactScopedStory) for (const characterId of new Set([...visibleIdentityRoles, ...explicitlySelectedIdentityRoles])) {
    if (identityScope.owners.get(characterId) !== 'character_board') continue;
    const selected = (canonical.projectAssetIds ?? []).map(id => artifacts.find(a => a.id === id))
      .filter(a => a?.type === 'project_asset' && a.status === 'locked'
        && a.characterId === characterId && a.assetType === 'character_identity_single_view'
        && !a.candidateOnly && a.generationInputAllowed !== false && a.excludeFromGeneration !== true
        && !artifacts.some(next => next.supersedesArtifactId === a.id));
    if (selected.length !== 1) continue;
    const audit = requireMatchingAssetVisualAudit(project, selected[0]);
    if (audit.decision !== 'PASS') continue;
    scopedSingleViewIds.set(characterId, selected[0].id);
  }
  const scopedOwnerType = characterId => scopedSingleViewIds.has(characterId)
    ? 'character_identity_single_view' : identityScope?.owners.get(characterId);
  const segmentIdentityTypes = identityScope ? [...new Set(visibleIdentityRoles.map(scopedOwnerType))].map(canonicalAssetType) : null;
  const inIdentityScope = type => !identityScope || !SCOPED_IDENTITY_TYPES.includes(type) || segmentIdentityTypes.includes(canonicalAssetType(type));
  if (project.projectId === CANONICAL_TARGET_PROJECT && !project.verifiedMultiStateInputContract) {
    throw new Error('this four-image character scope requires its verified multi-state input contract');
  }
  if (project.verifiedMultiStateInputContract) {
    return compileMultiStateManifest(project, storyPlan, storyPlanPayload, canonical);
  }
  const sceneFirstFrameRoute = Boolean(storyPlan && storyPlanPayload
    && project.verifiedStoryPlanPayloadSha256 === storyPlan.sha256
    && storyPlanPayload.id === storyPlan.id
    && approvedSceneFirstFrameRoute(storyPlanPayload));
  const excludedAssets = excludedAssetIdentity(artifacts, excludedAssetIds);
  const script = storyPlan ?? lockedArtifact(artifacts, 'script', 'script');
  const shotlist = storyPlan ?? lockedArtifact(artifacts, 'shotlist', 'shotlist');
  const {
    observedHandoff,
    canonicalHdRestorationHandoff,
    handoffReconciliation
  // Current-artifact resolution needs the complete supersession graph; the
  // filtered asset view can omit an invalidated predecessor of a current item.
  } = requirePriorGate({ ...project, segments }, index, canonical);
  const projectIds = Array.isArray(canonical.projectAssetIds) ? canonical.projectAssetIds : [];
  const declaredRequirements = Array.isArray(canonical.segmentAssetRequirements)
    ? canonical.segmentAssetRequirements
    : [];
  let requirements = declaredRequirements.map(canonicalSegmentRequirement);

  let capabilityManifest = null;
  let spatialControlModel = null;
  let capabilityAssetRequirements = [];
  let capabilityArtifactRequirements = [];
  let geometryAxisResolution = null;
  if (project.verifiedCapabilityManifestId) {
    capabilityManifest = preciseCapabilityArtifact(project);
    if (!capabilityManifest) throw new Error('verified capability manifest is missing, unlocked, or does not prove explicit schemaVersion 2 routing');
    if (storyPlan && capabilityManifest.storyPlanId !== storyPlan.id) throw new Error('capability manifest does not belong to the verified story plan');
    const resolvedAssets = project.resolvedCapabilityRequirementsBySegment;
    const resolvedArtifacts = project.resolvedCapabilityArtifactsBySegment;
    capabilityAssetRequirements = Array.isArray(resolvedAssets?.[canonical.id])
      ? resolvedAssets[canonical.id]
      : (capabilityManifest.requiredAssetsBySegment?.[canonical.id] ?? []);
    capabilityArtifactRequirements = Array.isArray(resolvedArtifacts?.[canonical.id])
      ? resolvedArtifacts[canonical.id]
      : (capabilityManifest.requiredArtifactsBySegment?.[canonical.id] ?? []);
    if (capabilityAssetRequirements.includes('dialogue_axis_board')) {
      geometryAxisResolution = verifiedGeometryAxisResolution(project, canonical);
      if (geometryAxisResolution) capabilityAssetRequirements = capabilityAssetRequirements.filter(type => type !== 'dialogue_axis_board');
    }
  }

  // A legacy segment category may be narrower in the exact approved scope.
  // Only the newly verified capability route and matching locked story payload
  // together permit this conversion; keep stale board routes fail-closed.
  const approvedIdentityCoverage = storyPlan && storyPlanPayload?.id === storyPlan.id
    && project.verifiedStoryPlanPayloadSha256 === storyPlan.sha256
    && resolveApprovedIdentityCoverage(storyPlanPayload, { storyPlanSha256: storyPlan.sha256 });
  if (approvedIdentityCoverage && capabilityAssetRequirements.includes('character_identity_single_view')
    && !capabilityAssetRequirements.includes('character_board')) {
    requirements = requirements.map(type => type === 'character_board' ? 'character_identity_single_view' : type);
  }
  // An approved product-only source edit can intentionally have no generated
  // identity board. Honor that exact locked minimal scope, not a generic
  // "skipped" flag on an unrelated remake or identity-replacement project.
  const productOnlyBoardSkipped = storyPlan && storyPlanPayload?.id === storyPlan.id
    && project.verifiedStoryPlanPayloadSha256 === storyPlan.sha256
    && storyPlanPayload.creativeDecision?.referenceWorkflow?.referenceIntent === 'source_modification'
    && storyPlanPayload.creativeDecision?.directorCreativeContract?.structureMode === 'local_edit'
    && storyPlanPayload.sourceFactContract?.dialoguePolicy === 'none'
    && storyPlanPayload.assetPlan?.some(item => item.assetType === 'character_board' && item.decision === 'skipped')
    && storyPlanPayload.assetPlan?.some(item => item.assetType === 'product_reference' && item.decision === 'required')
    && storyPlanPayload.assetPlan.every(item => item.decision === 'skipped'
      || ['product_reference', 'depth_video_reference', 'timing_audio_reference'].includes(item.assetType))
    && storyPlanPayload.sourceFactContract?.executionReplacementMap?.length > 0
    && storyPlanPayload.sourceFactContract.executionReplacementMap.every(item =>
      typeof item.executionAction === 'string'
      && /只.{0,40}(?:商品|产品|内裤).{0,12}(?:换|替换)/.test(item.executionAction)
      && !/(?:换脸|替换人物|替换身份|替换场景|更换人物|更换场景)/.test(item.executionAction));
  if (productOnlyBoardSkipped) {
    requirements = requirements.filter(type => type !== 'character_board');
    capabilityAssetRequirements = capabilityAssetRequirements.filter(type => type !== 'character_board');
  }

  // A retained source clip is explicitly scoped to one segment. The overlapping
  // canonical category must not promote that input into a global character board.
  // Require the reviewed segment's explicit ID binding and the full pixel audit;
  // merely finding a similarly named video elsewhere cannot select this lane.
  const explicitPreservedSource = projectIds.map(id =>
    resolveExplicitAssetSuccessor(artifacts, id, null, project.resolvedAssetSuccessorMap))
    .find(asset => asset?.type === 'segment_asset' && asset.segmentId === canonical.id
      && asset.assetType === 'character_product_state' && asset.mediaKind === 'video'
      && asset.sourcePreservation?.kind === 'source_preservation'
      && !isExcludedAssetAlias(asset, excludedAssets));
  const segmentImageStateRequired = capabilityAssetRequirements.includes('character_product_state')
    && !capabilityManifest?.projectRequiredAssets?.includes('character_product_state');
  const explicitSegmentImageStates = segmentImageStateRequired ? projectIds.map(id =>
    resolveExplicitAssetSuccessor(artifacts, id, null, project.resolvedAssetSuccessorMap))
    .filter(asset => asset?.type === 'segment_asset' && asset.status === 'locked'
      && (asset.segmentId === canonical.id || isVerifiedSourceSegmentAssetReuse(project, asset, canonical.id)) && asset.assetType === 'character_product_state'
      && asset.mediaKind === 'image' && !isExcludedAssetAlias(asset, excludedAssets)) : [];
  if (explicitSegmentImageStates.length > 1 && !explicitSegmentImageStates.every(a => isVerifiedSourceSegmentAssetReuse(project, a, canonical.id))) {
    throw new Error(`director capability requires exactly one explicit segment character_product_state image for ${canonical.id}`);
  }
  const explicitSegmentImageState = explicitSegmentImageStates[0];
  const usesSegmentSourceState = Boolean((explicitPreservedSource || explicitSegmentImageState)
    && !capabilityManifest?.projectRequiredAssets?.includes('character_product_state'));
  if (usesSegmentSourceState) requireMatchingAssetVisualAudit(project, explicitPreservedSource ?? explicitSegmentImageState);

  // A reviewed segment may list its complete input contract in one array,
  // including canonical project assets such as product_reference. Route those
  // types to the project lane instead of misclassifying them as segment media.
  // Timing may be either global or source-window-specific. An explicit locked
  // project reference retains the legacy global lane; a reviewed per-segment
  // timing requirement must not demand a second, unrelated project audio.
  const hasExplicitProjectTiming = projectIds.some(id => {
    const asset = resolveExplicitAssetSuccessor(artifacts, id, null, project.resolvedAssetSuccessorMap);
    return asset?.type === 'project_asset' && asset.status === 'locked'
      && canonicalAssetType(asset.assetType) === 'timing_audio_reference';
  });
  const segmentTimingRoute = capabilityAssetRequirements.includes('timing_audio_reference')
    && requirements.includes('timing_audio_reference')
    && !capabilityManifest?.projectRequiredAssets?.includes('timing_audio_reference')
    && !hasExplicitProjectTiming;
  capabilityAssetRequirements = capabilityAssetRequirements.filter(inIdentityScope);
  const requiredProjectAssetTypes = [...new Set([
    ...requirements.filter(type => PROJECT_ASSET_TYPES.includes(type) && !SEGMENT_ASSET_TYPES.includes(type)),
    ...requirements.filter(type => MULTI_PROJECT_ASSET_TYPES.has(type)
      && artifacts.some(artifact => artifact.type === 'project_asset'
        && canonicalAssetType(artifact.assetType) === type && artifact.status === 'locked'
        && !isExcludedAssetAlias(artifact, excludedAssets))),
    ...capabilityAssetRequirements.filter(type => PROJECT_ASSET_TYPES.includes(type)
      && !(usesSegmentSourceState && type === 'character_product_state')
      && !(segmentTimingRoute && type === 'timing_audio_reference'))
  ].flatMap(type => identityScope && type === 'character_board'
    ? visibleIdentityRoles.filter(id => identityScope.owners.get(id) === type).map(scopedOwnerType) : [type])
    .map(canonicalAssetType).filter(inIdentityScope))];
  const effectiveSegmentRequirements = [...new Set([
    ...requirements.filter(type => SEGMENT_ASSET_TYPES.includes(type)
      && !(PROJECT_ASSET_TYPES.includes(type) && !SEGMENT_ASSET_TYPES.includes(type))),
    ...capabilityAssetRequirements.filter(type => SEGMENT_ASSET_TYPES.includes(type))
  ])];
  // A simple remake can add only the two optional controls selected in the
  // visual asset picker until an explicit director route exists. Once such a
  // route is locked, its minimum assets are authoritative: retaining a
  // legacy picker selection may silently add a forbidden source-audio mux
  // candidate or an unnecessary expression board to a direct-edit contract.
  if (workflowProfileIdOf(project) === 'simple_remake' && !hasPreciseVerifiedDirectorRoute(project)) {
    const selected = new Set(project.assetSelection?.selected ?? []);
    // Requirements from the locked segment/capability route are already
    // de-duplicated above.  The visual picker may select an asset that is
    // mandatory on that route (notably the original audio), so keep the
    // manifest to one physical input per semantic responsibility.
    if (selected.has('character_reference') && !effectiveSegmentRequirements.includes('expression_board')) {
      effectiveSegmentRequirements.push('expression_board');
    }
    // The voice reference is bound into generation as reference audio; it no
    // longer adds a post-generation source-audio mux candidate.
    if (selected.has('voice_reference') && !effectiveSegmentRequirements.includes('dialogue_audio_reference')) {
      effectiveSegmentRequirements.push('dialogue_audio_reference');
    }
  }
  // A locked depth video already carries the exact per-frame blocking, camera,
  // occlusion and motion contract. When the reviewed capability route requires
  // depth (and does not independently require a blocking image), the legacy
  // first-frame placeholder is redundant and must not expand Gate 3 scope.
  if (effectiveSegmentRequirements.includes('depth_video_reference')
    && capabilityAssetRequirements.includes('depth_video_reference')
    && !capabilityAssetRequirements.includes('initial_blocking')) {
    const index = effectiveSegmentRequirements.indexOf('initial_blocking');
    if (index >= 0) effectiveSegmentRequirements.splice(index, 1);
  }
  if (effectiveSegmentRequirements.includes('source_audio_candidate')) {
    throw postGenerationAudioForbidden(`segment ${segment.id} requires a source_audio_candidate local final mux`);
  }
  const unsupportedSegmentRequirementTypes = declaredRequirements.filter(type => {
    const canonicalType = canonicalSegmentRequirement(type);
    return !PROJECT_ASSET_TYPES.includes(canonicalType)
      && !SEGMENT_ASSET_TYPES.includes(canonicalType)
      && !NON_MEDIA_SEGMENT_REQUIREMENTS.has(canonicalType)
      && !SOURCE_MODIFICATION_NON_MEDIA_REQUIREMENTS.has(type);
  });
  if (unsupportedSegmentRequirementTypes.length > 0) {
    throw new Error(`unknown segment asset type: ${unsupportedSegmentRequirementTypes.join(', ')}`);
  }
  const unsupportedCapabilityAssetTypes = capabilityAssetRequirements.filter(type => !PROJECT_ASSET_TYPES.includes(type) && !SEGMENT_ASSET_TYPES.includes(type));
  if (unsupportedCapabilityAssetTypes.length > 0) {
    throw new Error(`director capability declares unsupported asset types for ${canonical.id}: ${unsupportedCapabilityAssetTypes.join(', ')}`);
  }

  const resolvedProjectRefs = projectIds.map(id => ({
    id,
    artifact: resolveExplicitAssetSuccessor(artifacts, id, null, project.resolvedAssetSuccessorMap)
  }));
  if (sceneFirstFrameRoute) {
    const sceneId = storyPlanPayload.videoSegments.find(item => item.segmentId === canonical.id)?.sceneIds?.[0];
    const contract = storyPlanPayload.firstFrameContracts.find(item => item.sceneId === sceneId);
    const frames = resolvedProjectRefs.filter(({ artifact }) => artifact?.type === 'project_asset'
      && canonicalAssetType(artifact.assetType) === 'initial_blocking');
    if (!project.verifiedSegmentationId || !project.verifiedSegmentationSha256
      || (canonical.sceneIds !== undefined && (canonical.sceneIds.length !== 1 || canonical.sceneIds[0] !== sceneId))
      || frames.length !== 1 || !frames[0].artifact.id.includes(contract?.id ?? '\u0000')) {
      throw new Error(`approved scene first frame requires one explicit current-scene project asset and locked segmentation for ${canonical.id}`);
    }
  }
  for (const { id, artifact } of resolvedProjectRefs) {
    if (!artifact) throw new Error(`referenced project asset ${id} is not locked`);
    if (artifact.type === 'segment_asset') {
      const type = canonicalAssetType(artifact.assetType);
      if ((artifact.segmentId !== canonical.id && !isVerifiedSourceSegmentAssetReuse(project, artifact, canonical.id)) || !effectiveSegmentRequirements.includes(type)) {
        throw new Error(`referenced project asset ${id} resolves to an unexpected segment asset`);
      }
    } else if (artifact.type !== 'project_asset' && !isIdentityStoryStateImage(artifact)) {
      throw new Error(`referenced project asset ${id} resolves to unsupported type ${artifact.type}`);
    }
  }
  const projectItems = resolvedProjectRefs.filter(({ artifact }) => artifact.type === 'project_asset' || isIdentityStoryStateImage(artifact)).map(({ id, artifact }) => {
    if (!artifact || (artifact.type !== 'project_asset' && !isIdentityStoryStateImage(artifact)) || artifact.status !== 'locked') {
      throw new Error(`referenced project asset ${id} is not locked`);
    }
    assertArtifact(artifact);
    const assetType = canonicalProjectAssetType(artifact);
    if (['character_identity_single_view', 'character_reference_three_panel', 'character_identity_material_board_v1'].includes(assetType) && artifact.candidateOnly === true) {
      throw new Error(`unselected identity candidate cannot be a canonical input: ${artifact.id}`);
    }
    const frames = canonical.frameControlCandidate;
    const canonicalFramesExpression = assetType === 'expression_board'
      && frames?.mode === 'frames2video' && frames.plannedMediaCount === 2
      && canonical.plannedFirstFrameAssetId === frames.firstFrameAssetId
      && typeof frames.firstFrameAssetId === 'string' && typeof frames.lastFrameAssetId === 'string'
      && frames.firstFrameAssetId !== frames.lastFrameAssetId
      && JSON.stringify(frames.mediaOrder) === JSON.stringify(['first_frame', 'last_frame']);
    const canonicalFirstFrameExpression = (canonical.firstFrameAssetId && assetType === 'expression_board')
      || canonicalFramesExpression;
    // An explicitly selected, reviewed project depth video may be reused by
    // this segment without changing capability requirements for segment depth.
    const explicitProjectDepthVideo = assetType === 'depth_video_reference';
    // Reusable blocking and dialogue-axis diagrams are selected explicitly, never auto-discovered.
    const explicitProjectBlockingControl = ['camera_blocking', 'dialogue_axis_board'].includes(assetType);
    const explicitProjectExpression = assetType === 'expression_board'
      && (Boolean(artifact.visualAuditId) || artifact.assetType === 'character_expression_single_view');
    let verifiedPixelAudit = explicitProjectExpression || NARROW_CHARACTER_PROFILES[assetType] || assetType === 'character_body_state_single_view'
      ? requireMatchingAssetVisualAudit(project, artifact) : undefined;
    if ((NARROW_CHARACTER_PROFILES[assetType] || assetType === 'character_body_state_single_view') && (verifiedPixelAudit.decision ?? verifiedPixelAudit.audit?.decision) !== 'PASS') {
      throw new Error(`body-state input ${id} requires an exact locked visual audit PASS`);
    }
    if ((!PROJECT_ASSET_TYPES.includes(assetType) && !canonicalFirstFrameExpression && !explicitProjectDepthVideo && !explicitProjectExpression && !explicitProjectBlockingControl) || (assetType === 'initial_blocking' && !sceneFirstFrameRoute)) {
      throw new Error(`unknown project asset type: ${artifact.assetType ?? ''}`);
    }
    if (assetType === 'initial_blocking') requireMatchingAssetVisualAudit(project, artifact);
    if (requiresPixelVisualAudit(artifact)
      && (assetType === 'first_frame_state' || artifact.sourcePreservation || hasPreciseVerifiedDirectorRoute(project) || ['character_board', 'character_reference_three_panel', 'character_identity_material_board_v1', 'character_front_face_closeup_v1', 'character_identity_single_view', 'character_identity_source_visible_v1', 'character_identity_source_face_crop_v1', 'postproduction_text_layer_v1'].includes(artifact.assetType))
      && !isMachineDelegatedSimpleRemakeAsset(project, artifact)) {
      verifiedPixelAudit = requireMatchingAssetVisualAudit(project, artifact);
    }
    const verifiedSource = verifiedPixelAudit ? { ...artifact, visualAuditId: (verifiedPixelAudit.audit ?? verifiedPixelAudit).id } : artifact;
    const projectItem = mappedIdentityItem(project, artifact, manifestItem(assetType, verifiedSource, canonical.id, 'project', {
      sceneFirstFrameAuthority: assetType === 'initial_blocking' && sceneFirstFrameRoute
    }));
    // A checksum-bound human exception may authorize only visible identity.
    // Keep its FAIL audit and restrict model authority instead of inventing a
    // full body or promoting a narrow crop into body-proportion authority.
    const exception = verifiedPixelAudit?.exception;
    const wardrobeException = wardrobeHairException(project, artifact, verifiedPixelAudit);
    if (wardrobeException) {
      const authority = wardrobeHairManifestAuthority(artifact, wardrobeException);
      const forbidden = [...new Set([...projectItem.mustNotControl, ...authority.mustNotControl])];
      Object.assign(projectItem, authority, { mustNotControl: forbidden });
    } else if (assetType === 'character_identity_single_view' && exception?.acceptedFailedCheckIds?.includes('front_full_body')) {
      projectItem.identityScope = 'source_visible_only';
      projectItem.humanVisualExceptionBinding = { id: exception.id, sha256: exception.sha256, lockedByReviewId: exception.lockedByReviewId };
      projectItem.responsibility = 'source-visible face, hair, jewelry and on-camera neckline wardrobe only';
      projectItem.mustNotControl = [...new Set([...projectItem.mustNotControl, 'unseen body shape', 'unseen body proportions', 'text', 'watermarks', 'decorative UI'])];
    }
    return canonicalFramesExpression ? { ...projectItem, required: false, excludeFromGeneration: true,
      excludeFromGenerationReason: 'approved two-frame canonical expression evidence only; never a runtime input' } : projectItem;
  });
  if (identityScope) for (const item of projectItems) {
    if (SCOPED_IDENTITY_TYPES.includes(item.type) && scopedOwnerType(item.characterId) !== (item.sourceAssetType ?? item.type)) {
      throw new Error(`identity scope ownership mismatch for ${item.characterId}: ${item.type}`);
    }
  }
  const faceBodyPairs = [];
  // A segment can explicitly anchor one cast member while the locked Shotlist
  // still requires several visible characters. `character_board` is a
  // per-character authority, so one matching item cannot satisfy the whole
  // cast. Atomic front-face profiles resolve to single-view identity while
  // retaining their original profile and exact pixel audit. Add the unique current board for every character named by this
  // segment's shots before treating the asset type as satisfied.
  for (const identityType of ['character_board', 'character_reference_three_panel', 'character_identity_material_board_v1', 'character_identity_single_view']) {
    if (!requiredProjectAssetTypes.includes(identityType) || (!identityScope && storyPlanPayload?.shotPlanning?.mode !== 'shotlist')) continue;
    const requiredCharacterIds = [...new Set((identityScope
      ? [{ visibleCharacterIds: visibleIdentityRoles, segmentId: canonical.id }] : storyPlanPayload.shotPlanning.shots ?? [])
      .filter(shot => shot.segmentId === canonical.id)
      .flatMap(shot => shot.visibleCharacterIds ?? shot.characterIds ?? [])
      // Only an explicit reviewed character contract waives identity coverage.
      // Missing images or an unrecognized role must still fail closed.
      .filter(characterId => (storyPlanPayload.characters ?? []).find(character => character.characterId === characterId)?.identityAssetRequired !== false)
      .filter(characterId => !identityScope || canonicalAssetType(scopedOwnerType(characterId)) === identityType))];
    if (!canonical.firstFrameAssetId && identityType === 'character_identity_single_view' && projectItems.some(item =>
      [identityType, 'character_reference_three_panel'].includes(item.type) && !requiredCharacterIds.includes(item.characterId)
      && !(identityScope && scopedSingleViewIds.get(item.characterId) === item.id))) {
      throw new Error(`single-view identity input has an unexpected Shotlist role for ${canonical.id}`);
    }
    for (const characterId of requiredCharacterIds) {
      const eligible = artifacts.filter(artifact => (artifact.type === 'project_asset'
        || (identityType === 'character_identity_single_view' && isIdentityStoryStateImage(artifact)
          && project.verifiedIdentityStoryStateBindings?.[artifact.id]))
        && (canonicalProjectAssetType(artifact) === identityType
          || (identityType === 'character_identity_single_view' && artifact.assetType === 'character_reference_three_panel'))
        && (project.verifiedIdentityStoryStateBindings?.[artifact.id]?.characterId ?? artifact.characterId) === characterId
        && (!identityScope || (artifact.assetType === scopedOwnerType(characterId)
          && (!scopedSingleViewIds.has(characterId) || artifact.id === scopedSingleViewIds.get(characterId))))
        && artifact.status === 'locked'
        && artifact.generationInputAllowed !== false
        && artifact.excludeFromGeneration !== true
        && !(['character_identity_single_view', 'character_reference_three_panel', 'character_identity_material_board_v1'].includes(identityType) && artifact.candidateOnly === true)
        && !artifact.invalidatedByScopeRevisionId
        && !isExcludedAssetAlias(artifact, excludedAssets));
      let candidates = eligible
        .filter(artifact => !wardrobeHairException(project, artifact))
        .filter(artifact => !eligible.some(successor => successor.supersedesArtifactId === artifact.id))
        .sort((left, right) => right.revision - left.revision || left.id.localeCompare(right.id));
      // A character may own several locked views (for example before/after
      // states or a face close-up plus a full body).  The locked segmentation
      // is the authority for which one this segment binds.
      if (candidates.length > 1 && Array.isArray(canonical.projectAssetIds)) {
        const bound = candidates.filter(artifact => canonical.projectAssetIds.includes(artifact.id));
        if (bound.length === 1) candidates = bound;
      }
      const faceBody = identityType === 'character_identity_single_view'
        ? explicitFaceBodyPair(project, storyPlan, storyPlanPayload, canonical, candidates) : null;
      if (faceBody) {
        const pair = { characterId };
        for (const role of ['face', 'body']) {
          const artifact = faceBody[role];
          const audit = requireMatchingAssetVisualAudit(project, artifact);
          let item = projectItems.find(i => i.id === artifact.id);
          if (!item) {
            item = manifestItem(identityType, { ...artifact, visualAuditId: (audit.audit ?? audit).id }, canonical.id, 'project');
            projectItems.push(item);
          }
          item.sourceArtifactType = artifact.type;
          item.sourceAssetType = artifact.assetType;
          item.visualAuditId = (audit.audit ?? audit).id;
          item.responsibility = FACE_BODY_ROLES[role][0];
          item.mustNotControl = [...FACE_BODY_ROLES[role][1]];
          pair[role] = { id: item.id, revision: item.revision, sha256: item.sha256,
            lockedByReviewId: item.lockedByReviewId, visualAuditId: item.visualAuditId };
        }
        faceBodyPairs.push(pair);
        continue;
      }
      const ageContract = project.verifiedTwoAgeInputContract;
      if (identityType === 'character_identity_single_view' && ageContract?.document.characterId === characterId) {
        assertTwoAgeInputContract(ageContract, { id: storyPlan.id, revision: storyPlan.revision, sha256: storyPlan.sha256, lockedByReviewId: storyPlan.lockedByReviewId }, candidates, canonical.id);
        for (const artifact of candidates) {
          requireMatchingAssetVisualAudit(project, artifact);
          if (!projectItems.some(item => item.id === artifact.id)) projectItems.push(mappedIdentityItem(project, artifact, manifestItem(identityType, artifact, canonical.id, 'project')));
          projectItems.find(item => item.id === artifact.id).sourceAssetType = artifact.assetType;
        }
        continue;
      }
      if (candidates.length !== 1) {
        throw new Error(`locked Shotlist requires exactly one current ${identityType} for ${characterId} in ${canonical.id}; found ${candidates.length}`);
      }
      const artifact = candidates[0];
      const audit = requireMatchingAssetVisualAudit(project, artifact);
      const actualIdentityType = canonicalProjectAssetType(artifact);
      const existing = projectItems.filter(item => [identityType, actualIdentityType].includes(item.type) && item.characterId === characterId);
      if (existing.length > 1 || (existing.length === 1 && existing[0].id !== artifact.id)) {
        throw new Error(`ambiguous ${identityType} input for ${characterId}`);
      }
      if (existing.length === 0) projectItems.push(mappedIdentityItem(project, artifact,
        manifestItem(actualIdentityType, { ...artifact, visualAuditId: (audit.audit ?? audit).id }, canonical.id, 'project')));
    }
  }
  for (const type of requiredProjectAssetTypes) {
    if (projectItems.some(item => item.type === type
      || (type === 'character_identity_single_view' && item.type === 'character_reference_three_panel'))) continue;
    const eligible = artifacts
      .filter(artifact => artifact.type === 'project_asset' && canonicalAssetType(artifact.assetType) === type && artifact.status === 'locked'
        && !isMethodOnlyCloth(artifact)
        && (artifact.assetType !== POSTPRODUCTION_TEXT_PROFILE || artifact.postproductionText?.segmentId === canonical.id)
        && !artifact.invalidatedByScopeRevisionId
        && !isExcludedAssetAlias(artifact, excludedAssets));
    const candidates = eligible
      .filter(artifact => !eligible.some(successor => successor.supersedesArtifactId === artifact.id))
      .sort((left, right) => right.revision - left.revision || left.id.localeCompare(right.id));
    if (candidates.length === 0 || (!MULTI_PROJECT_ASSET_TYPES.has(type) && candidates.length !== 1)) {
      throw new Error(`director capability requires exactly one locked project ${type} for ${canonical.id}; found ${candidates.length}`);
    }
    for (const artifact of candidates) {
      assertArtifact(artifact);
      if (type === 'character_body_state_single_view') {
        const audit = requireMatchingAssetVisualAudit(project, artifact);
        if (audit.decision !== 'PASS') throw new Error(`body-state input ${artifact.id} requires an exact locked visual audit PASS`);
        projectItems.push(manifestItem(type, { ...artifact, visualAuditId: audit.id }, canonical.id, 'project'));
        continue;
      }
      if (requiresPixelVisualAudit(artifact)
        && (type === 'first_frame_state' || artifact.sourcePreservation || hasPreciseVerifiedDirectorRoute(project) || ['character_board', 'character_reference_three_panel', 'character_identity_material_board_v1', 'character_front_face_closeup_v1', 'character_identity_single_view', 'character_identity_source_visible_v1', 'character_identity_source_face_crop_v1', 'postproduction_text_layer_v1'].includes(artifact.assetType))
        && !isMachineDelegatedSimpleRemakeAsset(project, artifact)) {
        requireMatchingAssetVisualAudit(project, artifact);
      }
      projectItems.push(manifestItem(type, artifact, canonical.id, 'project'));
    }
  }
  const segmentItems = effectiveSegmentRequirements.filter(type => !projectItems.some(item => item.type === type)).flatMap((type) => {
    if (!SEGMENT_ASSET_TYPES.includes(type)) throw new Error(`unknown segment asset type: ${type}`);
    const requiresCurrentSegmentationBinding = (project.workflowVersion ?? 1) >= 2
      && typeof project.verifiedSegmentationId === 'string'
      && typeof project.verifiedSegmentationSha256 === 'string';
    if (type === 'timing_audio_reference' && segmentTimingRoute) {
      if ((project.workflowVersion ?? 1) >= 2 && !requiresCurrentSegmentationBinding) {
        throw new Error('segment timing audio requires verified current segmentation SHA');
      }
      const timingCandidates = currentArtifactsOf(project.artifacts ?? []).filter(artifact =>
        artifact.type === 'segment_asset' && artifact.assetType === type
        && artifact.segmentId === canonical.id && artifact.status === 'locked'
        && !isExcludedAssetAlias(artifact, excludedAssets)
        && (!requiresCurrentSegmentationBinding || (
          artifact.segmentationId === project.verifiedSegmentationId
          && artifact.segmentationSha256 === project.verifiedSegmentationSha256
        )));
      if (timingCandidates.length !== 1) {
        throw new Error(`director capability requires exactly one current locked segment timing_audio_reference for ${canonical.id}; found ${timingCandidates.length}`);
      }
      return [manifestItem(type, timingCandidates[0], canonical.id, 'segment')];
    }
    const explicitCandidates = resolvedProjectRefs
      .map(({ artifact }) => artifact)
      .filter(artifact => artifact.type === 'segment_asset'
        && canonicalAssetType(artifact.assetType) === type
        && (artifact.segmentId === canonical.id || isVerifiedSourceSegmentAssetReuse(project, artifact, canonical.id))
        && artifact.status === 'locked'
        && isCurrentArtifact(artifact));
    const verifiedReuseSelection = explicitCandidates.length > 0 && explicitCandidates.every(a => isVerifiedSourceSegmentAssetReuse(project, a, canonical.id));
    if (explicitCandidates.length > 1 && !MULTI_INSTANCE_SEGMENT_ASSET_TYPES.has(type) && !verifiedReuseSelection) {
      throw new Error(`multiple explicit locked ${type} assets are referenced for ${canonical.id}`);
    }
    const candidates = explicitCandidates.length > 0 ? explicitCandidates : artifacts
      .filter(artifact => artifact.type === 'segment_asset' && artifact.assetType === type
        && artifact.segmentId === canonical.id && artifact.status === 'locked'
        && isCurrentArtifact(artifact)
        && !isExcludedAssetAlias(artifact, excludedAssets)
        && (!requiresCurrentSegmentationBinding || (
          artifact.segmentationId === project.verifiedSegmentationId
          && artifact.segmentationSha256 === project.verifiedSegmentationSha256
        )))
      .sort((left, right) => right.revision - left.revision || left.id.localeCompare(right.id));
    if (!verifiedReuseSelection && !MULTI_INSTANCE_SEGMENT_ASSET_TYPES.has(type) && candidates.length > 1 && candidates[0].revision === candidates[1].revision) {
      throw new Error(`multiple locked ${type} assets have revision ${candidates[0].revision}`);
    }
    const selectedCandidates = MULTI_INSTANCE_SEGMENT_ASSET_TYPES.has(type) || verifiedReuseSelection ? candidates : candidates.slice(0, 1);
    for (const candidate of selectedCandidates) {
      if (requiresPixelVisualAudit(candidate) && (candidate.sourcePreservation || hasPreciseVerifiedDirectorRoute(project))
        && !isMachineDelegatedSimpleRemakeAsset(project, candidate)) {
        requireMatchingAssetVisualAudit(project, candidate);
      }
    }
    if (selectedCandidates.length === 0) return [manifestItem(type, null, canonical.id, 'segment')];
    return selectedCandidates
      .sort((left, right) => left.id.localeCompare(right.id))
      .map(candidate => manifestItem(type, candidate, canonical.id, 'segment'));
  });
  const audioReferenceId = project.audioReferenceArtifactIdBySegment?.[canonical.id];
  if (audioReferenceId) {
    const audio = resolveExplicitAssetSuccessor(artifacts, audioReferenceId, 'segment_asset', project.resolvedAssetSuccessorMap);
    if (!audio || audio.type !== 'segment_asset' || audio.segmentId !== canonical.id
      || audio.status !== 'locked' || audio.mediaKind !== 'audio'
      || !['dialogue_audio_reference', 'timing_audio_reference'].includes(audio.assetType)) {
      throw new Error(`approved reference audio is not a locked segment audio asset: ${audioReferenceId}`);
    }
    if (!segmentItems.some(item => item.id === audio.id)) {
      segmentItems.push(manifestItem(audio.assetType, audio, canonical.id, 'segment'));
    }
  }

  if (project.verifiedCapabilityManifestId) {
    const presentTypes = new Set([...projectItems, ...segmentItems].map(item => item.type));
    // Transport uses the single-view identity alias, while director contracts
    // can require the narrower audited front-face profile. Retain that exact
    // profile only when the selected, locked source matches the manifest bytes.
    for (const item of [...projectItems, ...segmentItems]) {
      const source = artifacts.find(artifact => artifact.id === item.id);
      if (item.status === 'locked' && source?.status === 'locked'
        && source.assetType === 'character_front_face_closeup_v1'
        && source.sha256 === item.sha256) presentTypes.add(source.assetType);
    }
    // A three-panel identity includes an audited face view; retain its real
    // manifest type while satisfying only the weaker single-view requirement.
    if (presentTypes.has('character_reference_three_panel')) presentTypes.add('character_identity_single_view');
    // Satisfy only the visible board owners covered by the exact selection;
    // the manifest keeps single-view type, audit and responsibilities intact.
    const boardOwners = visibleIdentityRoles.filter(id => identityScope?.owners.get(id) === 'character_board');
    if (boardOwners.length && boardOwners.every(id => projectItems.some(item => item.characterId === id
      && (item.type === 'character_board' || (item.type === 'character_identity_single_view'
        && item.id === scopedSingleViewIds.get(id)))))) presentTypes.add('character_board');
    const missing = capabilityAssetRequirements.filter(type => !presentTypes.has(type));
    if (missing.length > 0) throw new Error(`director capability assets missing for ${canonical.id}: ${missing.join(', ')}`);
    for (const artifactType of capabilityArtifactRequirements) {
      const matches = artifacts.filter(artifact => artifact.type === artifactType
        && artifact.segmentId === canonical.id && artifact.status === 'locked'
        && isCurrentArtifact(artifact));
      if (matches.length !== 1) throw new Error(`director capability artifact ${artifactType} for ${canonical.id} must have exactly one locked current artifact`);
      assertArtifact(matches[0]);
      if (artifactType === 'spatial_control_model') spatialControlModel = matches[0];
    }
    if (spatialControlModel) {
      for (const item of [...projectItems, ...segmentItems].filter(item => ['director_view_proxy', 'spatial_control_animatic'].includes(item.type))) {
        if (item.sourceControlModelId !== spatialControlModel.id || item.sourceControlModelSha256 !== spatialControlModel.sha256) {
          throw new Error(`${item.type} ${item.id} must derive from the exact locked spatial control model ${spatialControlModel.id}`);
        }
      }
    }
  }

  assertBodyStateManifestRoles({ items: [...projectItems, ...segmentItems] });
  if (geometryAxisResolution && !projectItems.some(item => item.id === geometryAxisResolution.environment.id
    && ['scene_multiview', 'scene_overhead'].includes(item.type) && item.sha256 === geometryAxisResolution.environment.sha256
    && item.revision === geometryAxisResolution.environment.revision && item.status === 'locked')) {
    throw new Error('non-media axis resolution requires the exact geometry-bound environment media input');
  }
  const manifest = bindTwoAgeInputContract(project, storyPlan, bindStoryIdentityAgeCoverage(project, storyPlan, storyPlanPayload, {
    id: `${canonical.id}-asset-manifest`,
    segmentId: canonical.id,
    status: 'awaiting_review',
    sourceArtifactIds: {
      script: script.id,
      shotlist: shotlist.id,
      ...(excludedAssetIds.size > 0 ? { excludedAssetIds: [...excludedAssetIds].sort() } : {}),
      ...(project.verifiedSegmentationId ? { segmentation: project.verifiedSegmentationId } : {}),
      ...(capabilityManifest ? { capabilityManifest: capabilityManifest.id } : {}),
      ...(spatialControlModel ? { spatialControlModel: spatialControlModel.id } : {})
    },
    observedHandoffId: observedHandoff?.id ?? null,
    ...(geometryAxisResolution ? { nonMediaAxisAuthorityResolution: geometryAxisResolution } : {}),
    canonicalHdRestorationHandoffId: canonicalHdRestorationHandoff?.id ?? null,
    handoffReconciliationId: handoffReconciliation?.id ?? null,
    items: [...projectItems, ...segmentItems]
  }));
  if (faceBodyPairs.length) {
    manifest.faceBodyIdentityCoverage = { version: 1, segmentId: canonical.id,
      storyPlanBinding: { id: storyPlan.id, revision: storyPlan.revision, sha256: storyPlan.sha256,
        lockedByReviewId: storyPlan.lockedByReviewId }, pairs: faceBodyPairs };
    assertFaceBodyIdentityCoverage(manifest, manifest.items.filter(i =>
      ['character_board', 'character_reference_three_panel', 'character_identity_material_board_v1', 'character_identity_single_view', 'first_frame_state'].includes(i.type)));
  }
  for (const body of manifest.items.filter(item => item.type === 'character_front_wardrobe_no_head_v1')) {
    const face = manifest.items.find(item => item.characterId === body.characterId && item.type === 'character_identity_single_view');
    const source = artifacts.find(a => a.id === face?.id);
    if (source?.assetType !== 'character_front_face_closeup_v1') throw new Error('narrow front body requires an independent approved front face owner');
    Object.assign(face, { sourceAssetType: source.assetType, responsibility: FACE_BODY_ROLES.face[0], mustNotControl: [...FACE_BODY_ROLES.face[1]] });
  }
  assertNarrowCharacterManifestRoles(manifest);
  return manifest;
}

export function assertNarrowCharacterManifestRoles(manifest) {
  for (const item of manifest.items ?? []) {
    const roles = NARROW_CHARACTER_PROFILES[item.type];
    if (!roles && !NARROW_CHARACTER_PROFILES[item.sourceAssetType]) continue;
    if (!roles || item.sourceAssetType !== item.type || item.scope !== 'project'
      || !item.characterId || item.mediaKind !== 'image' || item.visualContractVersion !== 1
      || !item.visualAuditId || item.responsibility !== roles[0]
      || !Array.isArray(item.mustNotControl) || roles[1].some(role => !item.mustNotControl.includes(role))) {
      throw new Error('narrow character profile authority or pixel audit binding changed');
    }
    const peers = manifest.items.filter(peer => peer.characterId === item.characterId);
    if (peers.filter(peer => peer.type === item.type).length !== 1) throw new Error('ambiguous narrow character profile owner');
    const identities = peers.filter(peer => ['character_board', 'character_reference_three_panel', 'character_identity_material_board_v1', 'character_identity_single_view'].includes(peer.type));
    if (identities.length !== 1) throw new Error('narrow character profile requires exactly one independent identity owner');
    if (item.type === 'character_front_wardrobe_no_head_v1' && (identities[0].sourceAssetType !== 'character_front_face_closeup_v1'
      || identities[0].responsibility !== FACE_BODY_ROLES.face[0]
      || FACE_BODY_ROLES.face[1].some(role => !identities[0].mustNotControl?.includes(role)))) {
      throw new Error('narrow character profile face/body authority overlaps');
    }
    if (!manifest.sourceArtifactIds?.script || manifest.sourceArtifactIds.script !== manifest.sourceArtifactIds.shotlist) {
      throw new Error('narrow character profile requires an exact story binding');
    }
  }
  return true;
}

// A body-state still is an auxiliary local geometry reference, never an identity
// substitute. Keep this check usable by compilation and persisted evidence reads.
export function assertBodyStateManifestRoles(manifest) {
  for (const item of manifest.items ?? []) {
    if (item.type !== 'character_body_state_single_view') continue;
    if (item.status !== 'locked' || item.mediaKind !== 'image' || item.visualContractVersion !== 1
      || typeof item.visualAuditId !== 'string' || !item.visualAuditId.trim()
      || typeof item.characterId !== 'string' || !item.characterId.trim()) {
      throw new Error(`body-state input ${item.id} requires one character and an exact locked image visual audit contract`);
    }
    const [responsibility, forbidden] = RESPONSIBILITIES.character_body_state_single_view;
    if (item.responsibility !== responsibility || forbidden.some(role => !item.mustNotControl?.includes(role))) {
      throw new Error(`body-state input ${item.id} must retain local-only authority`);
    }
    if (!(manifest.items ?? []).some(identity => identity.id !== item.id && identity.status === 'locked'
      && identity.excludeFromGeneration !== true && identity.characterId === item.characterId
      && ['character_board', 'character_reference_three_panel', 'character_identity_material_board_v1', 'character_identity_single_view'].includes(identity.type))) {
      throw new Error(`body-state input ${item.id} requires an independent canonical identity for the same character`);
    }
  }
  return true;
}

export function assertLockedAssetInputs(manifest) {
  requireObject(manifest, 'manifest');
  if (!Array.isArray(manifest.items) || manifest.items.length === 0) throw new Error('manifest items are required');
  assertBodyStateManifestRoles(manifest);
  assertNarrowCharacterManifestRoles(manifest);
  const pairedMarker = manifest.pairedFirstFrameInputContract !== undefined
    || manifest.firstFrameState?.kind === 'paired_first_frame_input'
    || manifest.items.some(item => item.type === 'paired_opening_frame');
  if (pairedMarker) {
    if (!manifest.pairedFirstFrameInputContract) throw new Error('paired opening frames require their exact paired first-frame input contract');
    if (manifest.multiStateInputContract || manifest.twoAgeInputContract || manifest.identityAgeCoverage
      || manifest.frameControlContract) throw new Error('paired first-frame input contract cannot coexist with another runtime authority contract');
    assertPairedFirstFrameManifest(manifest);
  }
  if (manifest.items.some(item => item.type === 'character_state_reference') && !manifest.multiStateInputContract) {
    throw new Error('character state references require the exact multi-state input contract');
  }
  for (const item of manifest.items) {
    assertIdentityMaterialManifestRole(item);
    if (item.status !== 'locked') throw new Error(`asset input ${item.id ?? ''} is not locked`);
    if (typeof item.responsibility !== 'string' || item.responsibility.trim() === '') throw new Error('each asset input requires exactly one responsibility string');
    if (!Array.isArray(item.mustNotControl) || item.mustNotControl.length === 0) throw new Error('each asset input requires a non-empty mustNotControl array');
    if (['character_board', 'character_reference_three_panel', 'character_identity_material_board_v1', 'character_front_face_closeup_v1', 'character_identity_single_view', 'first_frame_state'].includes(item.type)) {
      if (typeof item.characterId !== 'string' || item.characterId.trim() === '') throw new Error(`${item.type} ${item.id} requires exactly one characterId`);
      const selectedStoryImage = item.sourceArtifactType === 'character_story_state'
        && item.type === 'character_identity_single_view' && item.mediaKind === 'image'
        && /\.(png|jpe?g|webp)$/i.test(item.path ?? '') && /^[a-f0-9]{64}$/i.test(item.sha256 ?? '');
      // This registration retains its existing exact human approval; evidence
      // verification separately checks the original type, bytes and review.
      if (!selectedStoryImage && (item.visualContractVersion !== 1 || typeof item.visualAuditId !== 'string' || item.visualAuditId.trim() === '')) {
        throw new Error(`${item.type} ${item.id} requires the version 1 multimodal visual audit contract`);
      }
    }
    if (item.type === 'first_frame_state' && item.mediaKind !== 'image') throw new Error('first_frame_state must declare mediaKind image');
    if (AUDIO_ASSET_TYPES.has(item.type) && item.mediaKind !== 'audio') {
      throw new Error(`${item.type} ${item.id} must declare mediaKind audio`);
    }
  }
  const identityItems = manifest.items.filter(({ type }) => ['character_board', 'character_reference_three_panel', 'character_identity_material_board_v1', 'character_front_face_closeup_v1', 'character_identity_single_view', 'first_frame_state'].includes(type));
  const characterIds = identityItems.map(({ characterId }) => characterId);
  if (manifest.faceBodyIdentityCoverage) {
    assertFaceBodyIdentityCoverage(manifest, identityItems);
  } else if (manifest.multiStateInputContract) {
    assertMultiStateManifest(manifest);
  } else if (manifest.twoAgeInputContract) {
    assertTwoAgeInputContract(manifest.twoAgeInputContract, manifest.storyPlanBinding, identityItems, manifest.segmentId);
    const d = manifest.twoAgeInputContract.document;
    const aged = identityItems.find(i => i.id === d.ageStateOnlyId);
    const young = identityItems.find(i => i.id === d.identityOwnerId);
    if (manifest.identityAgeCoverage || manifest.sourceArtifactIds?.script !== manifest.storyPlanBinding.id
      || manifest.sourceArtifactIds?.shotlist !== manifest.storyPlanBinding.id
      || young.responsibility !== 'sole character facial identity and young starting age state'
      || !aged.mustNotControl.includes('identity') || aged.responsibility !== 'same character elderly terminal age state only'
      || manifest.items.filter(i => i.mediaKind === 'image' && i.excludeFromGeneration !== true).length !== 2) throw new Error('two-age authority or image set changed');
  } else if (new Set(characterIds).size !== characterIds.length) assertIdentityAgeCoverage(manifest, identityItems);
  else if (manifest.identityAgeCoverage) assertIdentityAgeCoverage(manifest, identityItems);
  return true;
}
