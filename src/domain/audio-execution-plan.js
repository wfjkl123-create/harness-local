// User rule 2026-11-11 (docs/rules/audio-at-generation.md): every sound decision
// is made inside the generation node. Post-generation audio (restoring the
// original track, stream-copy remux, external mixing) is forbidden, so only
// strategies whose delivery audio comes out of generation remain selectable.
export const AUDIO_STRATEGIES = Object.freeze([
  'native_generate',
  'reference_guided',
  'silent_visual_test'
]);

// Retired strategies stay named only so that old locked plans fail with a clear
// reason instead of a generic "unsupported" message. They are never selectable.
export const FORBIDDEN_POST_GENERATION_AUDIO_STRATEGIES = Object.freeze([
  'preserve_source_audio_exact',
  'external_remux'
]);

export const POST_GENERATION_AUDIO_FORBIDDEN_MESSAGE = '该策略已被用户禁止（2026-11-11，docs/rules/audio-at-generation.md）：禁止生成后换回原声、回填、remux 或任何后期声音；声音只能在生成时完成，需要原声时把原声作为参考音频绑定进生成节点（reference_guided）';

export function postGenerationAudioForbidden(detail) {
  return new Error(`${POST_GENERATION_AUDIO_FORBIDDEN_MESSAGE}${detail ? `；${detail}` : ''}`);
}

const SHA256 = /^[a-f0-9]{64}$/;

function text(value, field) {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError(`${field} must be a non-empty string`);
  return value;
}

export function assertApprovedSourceAudio(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('approvedSourceAudio must be an object');
  for (const field of ['artifactId', 'sha256', 'elementaryStreamSha256', 'codec', 'timeBase']) text(value[field], `approvedSourceAudio.${field}`);
  if (!SHA256.test(value.sha256) || !SHA256.test(value.elementaryStreamSha256)) throw new TypeError('approvedSourceAudio hashes must be lowercase SHA-256');
  if (!Number.isFinite(value.startPts) || !Number.isFinite(value.durationSec) || value.durationSec <= 0) throw new TypeError('approvedSourceAudio requires numeric startPts and positive durationSec');
  return value;
}

export function assertAudioExecutionPlan(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('audio execution plan must be an object');
  if (value.kind !== 'audio_execution_plan_v1' || value.version !== 1) throw new TypeError('audio execution plan v1 is required');
  if (FORBIDDEN_POST_GENERATION_AUDIO_STRATEGIES.includes(value.strategy)) {
    throw postGenerationAudioForbidden(`audio strategy ${value.strategy} is no longer allowed`);
  }
  if (value.remux?.required === true || (value.remux?.mode !== undefined && value.remux.mode !== 'none')) {
    throw postGenerationAudioForbidden('audio plan requests a post-generation remux');
  }
  if (value.referenceInputUse !== undefined
    && !(value.referenceInputUse === 'prosody_only' && value.strategy === 'native_generate')) {
    throw new Error('referenceInputUse prosody_only requires native_generate; unsupported reference input use');
  }
  if (!AUDIO_STRATEGIES.includes(value.strategy)) throw new TypeError('unsupported audio strategy');
  if (typeof value.generateAudio !== 'boolean' || typeof value.enableSound !== 'boolean') throw new TypeError('audio execution plan must declare generateAudio and enableSound');
  if (value.generateAudio !== value.enableSound) throw new Error('generateAudio and enableSound must resolve to the same node behavior');
  text(value.syncAuthority, 'syncAuthority');
  text(value.rationale, 'rationale');
  if (!value.promptPolicy || !Array.isArray(value.promptPolicy.allowedAudibleFacts) || !Array.isArray(value.promptPolicy.prohibitedClaims)) throw new TypeError('promptPolicy arrays are required');
  if (!value.remux || value.remux.required !== false) throw new TypeError('remux contract is required and must be { required: false, mode: "none" }');
  if (value.strategy === 'reference_guided') assertApprovedSourceAudio(value.approvedSourceAudio);
  if (value.strategy === 'native_generate' && !value.generateAudio) throw new Error('native_generate requires generated audio');
  if (value.strategy === 'reference_guided' && !value.generateAudio) throw new Error('reference_guided requires generated audio: the reference audio is consumed inside generation');
  if (value.strategy === 'silent_visual_test' && value.generateAudio) throw new Error('silent_visual_test must disable generated audio');
  return value;
}
