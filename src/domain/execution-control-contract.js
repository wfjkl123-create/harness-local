import { createHash } from 'node:crypto';

const STRATEGIES = new Set(['single_take', 'prompt_multi_shot', 'platform_multi_shot', 'segmented_editorial', 'user_authorized_reference_multi_shot']);
const SHA256 = /^[a-f0-9]{64}$/;

// A user may explicitly authorize a paid unit that contains several source
// shots when the platform exposes no multi_shots control.  Cuts are then
// carried only by uploaded video references or explicitly authorized image
// references plus per-shot prompt timecodes. Neither route guarantees cuts.  This is
// never platform-verified independent shot control: the authorization file,
// its SHA and the covered segment must be bound, and no multi_shots parameter
// may be sent.
function assertUserMultiShotAuthorization(value) {
  const auth = value.userAuthorization;
  if (!auth || typeof auth !== 'object' || Array.isArray(auth)) {
    throw new Error('user_authorized_reference_multi_shot requires userAuthorization');
  }
  text(auth.artifactPath, 'userAuthorization.artifactPath');
  if (!SHA256.test(auth.sha256 ?? '')) throw new TypeError('userAuthorization.sha256 must be a lowercase SHA-256');
  text(auth.segmentId, 'userAuthorization.segmentId');
  if (!['reference_video_cuts_plus_prompt_timecodes', 'reference_images_plus_prompt_timecodes'].includes(auth.controlRoute)) {
    throw new Error('user_authorized_reference_multi_shot controlRoute must be a supported, explicitly authorized reference route');
  }
}

function text(value, field) {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError(`${field} must be a non-empty string`);
  return value.trim();
}

function count(value, field) {
  if (!Number.isInteger(value) || value < 1 || value > 40) throw new TypeError(`${field} must be an integer between 1 and 40`);
  return value;
}

export function assertExecutionControlContract(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.version !== 1) {
    throw new TypeError('executionControlContract version 1 is required');
  }
  count(value.plannedShotCount, 'executionControlContract.plannedShotCount');
  count(value.generatedUnitShotCount, 'executionControlContract.generatedUnitShotCount');
  if (value.generatedUnitShotCount > value.plannedShotCount) throw new Error('generatedUnitShotCount cannot exceed plannedShotCount');
  if (!STRATEGIES.has(value.executionUnitStrategy)) throw new TypeError('executionControlContract.executionUnitStrategy is invalid');
  if (typeof value.requiresIndependentShotControl !== 'boolean') throw new TypeError('requiresIndependentShotControl must be boolean');
  const capability = value.platformCapability;
  if (!capability || typeof capability !== 'object' || Array.isArray(capability)) throw new TypeError('executionControlContract.platformCapability is required');
  for (const field of ['surface', 'profileId', 'parameter', 'evidence']) text(capability[field], `platformCapability.${field}`);
  if (typeof capability.exposed !== 'boolean' || typeof capability.enabled !== 'boolean') {
    throw new TypeError('platformCapability.exposed and enabled must be boolean');
  }

  if (value.executionUnitStrategy === 'single_take') {
    if (value.plannedShotCount !== 1 || value.generatedUnitShotCount !== 1 || value.requiresIndependentShotControl) {
      throw new Error('single_take can cover exactly one planned shot and cannot claim independent multi-shot control');
    }
  }
  if (value.executionUnitStrategy === 'segmented_editorial' && value.generatedUnitShotCount !== 1) {
    throw new Error('segmented_editorial must generate one shot per paid execution unit and join shots in editing');
  }
  // Prompt-directed cuts do not require a dedicated platform switch or extra authorization.
  if (value.executionUnitStrategy === 'prompt_multi_shot') {
    if (value.generatedUnitShotCount < 2 || value.requiresIndependentShotControl) {
      throw new Error('prompt_multi_shot requires multiple shots without claiming independently verified platform control');
    }
  }
  if (value.executionUnitStrategy === 'platform_multi_shot') {
    if (value.generatedUnitShotCount < 2 || !value.requiresIndependentShotControl) {
      throw new Error('platform_multi_shot requires at least two independently controlled shots');
    }
    if (capability.parameter !== 'multi_shots' || capability.exposed !== true || capability.enabled !== true) {
      throw new Error('platform_multi_shot requires exact readback that multi_shots is exposed and enabled');
    }
    if (capability.verificationMode !== 'libtv_canvas_node_readback') {
      throw new Error('platform_multi_shot requires LibTV canvas-node write/readback verification');
    }
  }
  if (value.executionUnitStrategy === 'user_authorized_reference_multi_shot') {
    if (value.generatedUnitShotCount < 2 || value.generatedUnitShotCount !== value.plannedShotCount) {
      throw new Error('user_authorized_reference_multi_shot must generate every planned shot of its unit (at least two)');
    }
    if (value.requiresIndependentShotControl !== false) {
      throw new Error('user_authorized_reference_multi_shot cannot claim platform-independent shot control');
    }
    if (capability.enabled === true) {
      throw new Error('user_authorized_reference_multi_shot is only for surfaces where multi_shots is not enabled; use platform_multi_shot instead');
    }
    assertUserMultiShotAuthorization(value);
  }
  if (value.generatedUnitShotCount > 1
    && !['prompt_multi_shot', 'platform_multi_shot', 'user_authorized_reference_multi_shot'].includes(value.executionUnitStrategy)) {
    throw new Error('a multi-shot generation unit requires a multi-shot execution strategy');
  }
  return value;
}

export function executionControlFingerprint(value) {
  const contract = assertExecutionControlContract(value);
  return createHash('sha256').update(JSON.stringify(contract)).digest('hex');
}
