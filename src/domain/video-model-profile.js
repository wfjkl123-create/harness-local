import { VIDEO_DEFAULT_MODEL, VIDEO_DEFAULT_RESOLUTION } from '../config/defaults.js';

const RESOLUTION_SPECS = Object.freeze({
  '480p': Object.freeze({ width: 496, height: 864, rank: 1 }),
  '720p': Object.freeze({ width: 720, height: 1280, rank: 2 }),
  '1080p': Object.freeze({ width: 1080, height: 1920, rank: 3 }),
  '4k': Object.freeze({ width: 2160, height: 3840, rank: 4 })
});

const VIDEO_MODEL_PROFILES = Object.freeze({
  'wan-3-prime-libtv-v1': Object.freeze({
    id: 'wan-3-prime-libtv-v1', executor: 'libtv', model: 'Wan 3.0 Prime',
    supportedResolutions: ['480p', '720p', '1080p'], defaultResolution: VIDEO_DEFAULT_RESOLUTION,
    evidence: 'libtv model wanx3.0-prime official schema, checked 2026-11-17: text2video, frames2video 1-2 images, mixed2video 1-20 refs (video<=5 image<=10 audio<=5, audio-only allowed), videoExtend2video, no videoEdit2video; 2-30s; platform default 720P so 480P is sent explicitly; enableSound default on; extendPrompt default 1, sent as 0 for verbatim dialogue'
  }),
  'wan-3-libtv-v1': Object.freeze({
    id: 'wan-3-libtv-v1', executor: 'libtv', model: 'Wan 3.0',
    supportedResolutions: ['480p', '720p', '1080p'], defaultResolution: VIDEO_DEFAULT_RESOLUTION,
    evidence: 'libtv model wanx3.0 official schema, checked 2026-10-09'
  }),
  'seedance-2-fast-libtv-v1': Object.freeze({
    id: 'seedance-2-fast-libtv-v1', executor: 'libtv', model: 'Seedance 2.0 Fast VIP',
    supportedResolutions: ['480p', '720p'], defaultResolution: VIDEO_DEFAULT_RESOLUTION,
    evidence: 'libtv model Seedance 2.0 Fast VIP live schema (modelKey star-video2-fast), checked 2026-10-01'
  }),
  'seedance-2-5-libtv-v1': Object.freeze({
    id: 'seedance-2-5-libtv-v1', executor: 'libtv', model: 'Seedance 2.5',
    supportedResolutions: ['480p', '720p', '1080p'], defaultResolution: VIDEO_DEFAULT_RESOLUTION,
    evidence: 'libtv model star-video2.5 live schema, checked 2026-08-18'
  }),
  'seedance-2-vip-libtv-v1': Object.freeze({
    id: 'seedance-2-vip-libtv-v1', executor: 'libtv', model: 'Seedance 2.0 VIP',
    supportedResolutions: ['480p', '720p', '1080p', '4k'], defaultResolution: VIDEO_DEFAULT_RESOLUTION,
    evidence: 'docs/operator-runbook.md#seedance-20-vip-平台约束star-video2已由-709-项目实测'
  }),
  'seedance-2-mini-libtv-v1': Object.freeze({
    id: 'seedance-2-mini-libtv-v1', executor: 'libtv', model: 'Seedance 2.0 Mini',
    supportedResolutions: ['480p', '720p'], defaultResolution: VIDEO_DEFAULT_RESOLUTION,
    evidence: 'libtv model Seedance 2.0 Mini live schema, checked 2026-09-08'
  }),
  'seedance-2-libtv-v1': Object.freeze({
    id: 'seedance-2-libtv-v1', executor: 'libtv', model: 'Seedance 2.0',
    supportedResolutions: ['480p', '720p'], defaultResolution: VIDEO_DEFAULT_RESOLUTION,
    evidence: 'libtv model Seedance 2.0 live schema, checked 2026-08-21'
  }),
  'kling-o3-libtv-v1': Object.freeze({
    id: 'kling-o3-libtv-v1', executor: 'libtv', model: 'Kling O3',
    supportedResolutions: ['720p'], defaultResolution: VIDEO_DEFAULT_RESOLUTION,
    evidence: 'src/services/video-generation-service.js#kling-o3-quality-contract'
  }),
  'runninghub-seedance-v1': Object.freeze({
    id: 'runninghub-seedance-v1', executor: 'runninghub', model: 'RunningHub Seedance',
    supportedResolutions: ['480p', '720p'], defaultResolution: VIDEO_DEFAULT_RESOLUTION,
    evidence: 'src/services/video-generation-service.js#legacy-runninghub-contract'
  })
});

function profile(id) {
  const value = VIDEO_MODEL_PROFILES[id];
  if (!value) throw new Error(`unknown verified video model profile: ${id ?? ''}`);
  return value;
}

function normalizeDimensions(value) {
  if (!value) return null;
  const width = Number(value.width);
  const height = Number(value.height);
  if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0) {
    throw new TypeError('source resolution baseline requires positive integer width and height');
  }
  return { shortEdge: Math.min(width, height), longEdge: Math.max(width, height) };
}

export function videoResolutionSpec(resolution) {
  const value = RESOLUTION_SPECS[resolution];
  if (!value) throw new Error(`unsupported video resolution: ${resolution ?? ''}`);
  return value;
}

// LibTV accepts the display name or the modelKey for Wan; generic entry points
// normalize both to the display name that canvas readback persists.
const WAN_LIBTV_MODEL_ALIASES = Object.freeze({
  'Wan 3.0': 'Wan 3.0', 'Wan3.0': 'Wan 3.0', 'wanx3.0': 'Wan 3.0',
  'Wan 3.0 Prime': 'Wan 3.0 Prime', 'Wan3.0 Prime': 'Wan 3.0 Prime', 'wanx3.0-prime': 'Wan 3.0 Prime'
});

// Verified mixed2video reference slots per Wan model (Wan 3.0: 2026-10-09 schema;
// Prime: 2026-11-17 `libtv model wanx3.0-prime`).
export const WAN_LIBTV_REFERENCE_LIMITS = Object.freeze({
  'Wan 3.0': Object.freeze({ image: 10, video: 5, audio: 5, total: 15 }),
  'Wan 3.0 Prime': Object.freeze({ image: 10, video: 5, audio: 5, total: 20 })
});

export function normalizeLibTvVideoModel(model) {
  return typeof model === 'string' && Object.hasOwn(WAN_LIBTV_MODEL_ALIASES, model) ? WAN_LIBTV_MODEL_ALIASES[model] : model;
}

export function isWanLibTvModel(model) {
  return Object.hasOwn(WAN_LIBTV_REFERENCE_LIMITS, normalizeLibTvVideoModel(model) ?? '');
}

export function resolveVideoModelProfile({ executor = 'libtv', model } = {}) {
  if (executor === 'libtv') {
    // An unnamed LibTV model means the project default (config/defaults.js).
    // Seedance profiles stay available, but only when named explicitly.
    const requested = normalizeLibTvVideoModel(model ?? VIDEO_DEFAULT_MODEL);
    if (requested === 'Wan 3.0') return profile('wan-3-libtv-v1');
    if (requested === 'Wan 3.0 Prime') return profile('wan-3-prime-libtv-v1');
    if (model === 'Seedance 2.0 Fast VIP' || model === 'star-video2-fast') return profile('seedance-2-fast-libtv-v1');
    if (model === 'Seedance 2.0 VIP') return profile('seedance-2-vip-libtv-v1');
    if (model === 'Seedance 2.0 Mini') return profile('seedance-2-mini-libtv-v1');
    if (model === 'Seedance 2.0') return profile('seedance-2-libtv-v1');
    if (model === 'Seedance 2.5') return profile('seedance-2-5-libtv-v1');
    if (model === 'Kling O3') return profile('kling-o3-libtv-v1');
  }
  if (executor === 'runninghub' && (model === undefined || model === 'RunningHub Seedance')) return profile('runninghub-seedance-v1');
  throw new Error(`no verified video model profile for executor=${executor ?? ''} model=${model ?? ''}`);
}

export function videoModelProfileById(id) {
  return profile(id);
}

export function createVideoResolutionContract({ profileId, requestedResolution, sourceBaseline = null }) {
  const modelProfile = profile(profileId);
  normalizeDimensions(sourceBaseline);
  // Reference dimensions are provenance, not permission to raise generation cost.
  const resolution = requestedResolution ?? modelProfile.defaultResolution;
  if (!modelProfile.supportedResolutions.includes(resolution)) {
    const reason = requestedResolution === undefined
      ? `does not support project default ${VIDEO_DEFAULT_RESOLUTION}; require an explicit user resolution request`
      : `does not support ${resolution}`;
    throw new Error(`video model profile ${profileId} ${reason}; supported: ${modelProfile.supportedResolutions.join(', ')}`);
  }
  videoResolutionSpec(resolution);
  return {
    version: 1,
    profileId: modelProfile.id,
    executor: modelProfile.executor,
    model: modelProfile.model,
    resolution,
    supportedResolutions: [...modelProfile.supportedResolutions],
    sourceBaseline: sourceBaseline ? { ...sourceBaseline } : null,
    evidence: modelProfile.evidence
  };
}

export function assertVideoResolutionContract(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.version !== 1) throw new TypeError('video resolution contract version 1 is required');
  const modelProfile = profile(value.profileId);
  if (value.executor !== modelProfile.executor || value.model !== modelProfile.model) throw new Error('video resolution contract does not match its verified model profile');
  const rebuilt = createVideoResolutionContract({
    profileId: value.profileId,
    requestedResolution: value.resolution,
    sourceBaseline: value.sourceBaseline ?? null
  });
  if (JSON.stringify(value.supportedResolutions) !== JSON.stringify(rebuilt.supportedResolutions) || value.evidence !== rebuilt.evidence) {
    throw new Error('video resolution contract capabilities do not match the verified model profile');
  }
  return value;
}

export const VERIFIED_VIDEO_MODEL_PROFILES = VIDEO_MODEL_PROFILES;
