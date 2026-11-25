import {
  assertAudioExecutionPlan, assertApprovedSourceAudio, AUDIO_STRATEGIES,
  FORBIDDEN_POST_GENERATION_AUDIO_STRATEGIES, postGenerationAudioForbidden
} from '../domain/audio-execution-plan.js';
import { assertSurfaceCapabilitySnapshot } from '../domain/surface-capability-snapshot.js';

import { assertSharedExecutionSettings } from './shared-execution-requirements-service.js';

const USER_REQUIREMENTS = new Set(['auto', 'generate_native', 'reference_guided', 'silent']);
// Requirements that asked for the source track to be restored after generation
// (user rule 2026-11-11, docs/rules/audio-at-generation.md).
const FORBIDDEN_USER_REQUIREMENTS = new Set(['preserve_exact', 'external_remux']);
const SOURCE_ROLES = new Set(['none', 'inspiration', 'authority']);

function chooseStrategy(input) {
  if (input.requestedStrategy !== undefined) {
    if (FORBIDDEN_POST_GENERATION_AUDIO_STRATEGIES.includes(input.requestedStrategy)) {
      throw postGenerationAudioForbidden(`requestedStrategy ${input.requestedStrategy} is no longer allowed`);
    }
    if (!AUDIO_STRATEGIES.includes(input.requestedStrategy)) throw new TypeError('requestedStrategy is unsupported');
    return input.requestedStrategy;
  }
  const requirement = input.userRequirement ?? 'auto';
  if (FORBIDDEN_USER_REQUIREMENTS.has(requirement)) throw postGenerationAudioForbidden(`userRequirement ${requirement} is no longer allowed`);
  if (!USER_REQUIREMENTS.has(requirement)) throw new TypeError('userRequirement is unsupported');
  const explicit = {
    generate_native: 'native_generate',
    reference_guided: 'reference_guided',
    silent: 'silent_visual_test'
  }[requirement];
  if (explicit) return explicit;
  // An approved source soundtrack never triggers post-generation restoration.
  // Keeping the source voice is an explicit reference_guided choice, where the
  // source audio is bound into the generation node; otherwise the node
  // generates its own sound.
  return 'native_generate';
}

export function resolveAudioExecutionPlan(input, { now = Date.now() } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('audio execution input must be an object');
  if (!SOURCE_ROLES.has(input.sourceRole ?? 'none')) throw new TypeError('sourceRole is unsupported');
  const snapshot = assertSurfaceCapabilitySnapshot(input.surfaceCapabilitySnapshot, { now, requireFresh: true });
  if (snapshot.operation !== input.operation) throw new Error('surface capability snapshot operation does not match audio operation');
  const strategy = chooseStrategy(input);
  const capabilities = snapshot.capabilities;
  const approvedSourceAudio = strategy === 'reference_guided'
    ? structuredClone(assertApprovedSourceAudio(input.approvedSourceAudio))
    : undefined;
  const executionRequirements = assertSharedExecutionSettings({
    generateAudio: strategy === 'silent_visual_test' ? false : input.generateAudio,
    resolution: input.resolution
  }, input);
  if (executionRequirements.generatedAudio && !capabilities.generatedAudio) throw new Error('current surface snapshot does not support generated audio');
  if (!executionRequirements.generatedAudio && !capabilities.disableGeneratedAudio) throw new Error('current surface snapshot does not prove generated audio can be disabled');
  if (strategy === 'reference_guided' && !capabilities.audioReference) throw new Error('current surface snapshot does not support reference-guided audio');
  if (strategy === 'reference_guided' && !executionRequirements.generatedAudio) {
    throw new Error('reference_guided requires generated audio: the reference audio is consumed inside generation');
  }
  // Delivery audio always comes out of generation; there is no remux branch.
  const remux = { required: false, mode: 'none', verifyElementaryStreamSha: false };
  const promptPolicy = {
    native_generate: {
      allowedAudibleFacts: ['current dialogue wording', 'speaker state', 'breath and pause cues', 'visible action-linked sound', 'scene ambience'],
      prohibitedClaims: ['source audio is preserved unless separately proven']
    },
    reference_guided: {
      allowedAudibleFacts: ['approved reference voice identity and timing responsibilities', 'current visible action-linked sound'],
      prohibitedClaims: ['exact waveform preservation', 'new unapproved dialogue']
    },
    silent_visual_test: {
      allowedAudibleFacts: [],
      prohibitedClaims: ['dialogue', 'voice', 'music', 'sound effect', 'ambience']
    }
  }[strategy];
  return assertAudioExecutionPlan({
    kind: 'audio_execution_plan_v1', version: 1, strategy,
    generateAudio: executionRequirements.generatedAudio,
    enableSound: executionRequirements.generatedAudio,
    sharedExecutionRequirements: executionRequirements,
    syncAuthority: approvedSourceAudio ? `approved_audio:${approvedSourceAudio.artifactId}:${approvedSourceAudio.elementaryStreamSha256}` : strategy === 'native_generate' ? 'current_director_ir' : 'visual_only',
    promptPolicy,
    ...(approvedSourceAudio ? { approvedSourceAudio } : {}),
    remux,
    capabilitySnapshot: {
      id: snapshot.id, surface: snapshot.surface, model: snapshot.model,
      operation: snapshot.operation, expiresAt: snapshot.expiresAt
    },
    rationale: input.rationale ?? `Resolved ${strategy} from user requirement, source authority, operation and current surface capability in that priority order.`
  });
}
