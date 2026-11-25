import test from 'node:test';
import assert from 'node:assert/strict';

import { resolveAudioExecutionPlan } from '../../src/services/audio-execution-plan-service.js';

const now = Date.parse('2026-09-04T10:00:00Z');
const audio = {
  artifactId: 'source-audio-v1', sha256: 'a'.repeat(64), elementaryStreamSha256: 'b'.repeat(64),
  codec: 'aac', timeBase: '1/48000', startPts: 0, durationSec: 12
};

function snapshot(capabilities = {}, overrides = {}) {
  return {
    kind: 'surface_capability_snapshot_v1', version: 1, id: 'libtv-seedance20-v1',
    surface: 'libtv', model: 'Seedance 2.0 VIP', operation: 'source_modification',
    capturedAt: '2026-09-04T09:00:00Z', expiresAt: '2026-09-05T09:00:00Z',
    capabilities: {
      generatedAudio: true, disableGeneratedAudio: true, audioReference: true,
      sourceAudioPreservation: false, streamCopyRemux: true, multiShots: false,
      ...capabilities
    },
    rawReadback: { artifactId: 'surface-readback-v1', sha256: 'c'.repeat(64), observedFields: 'enableSound, media slots, model and operation' },
    ...overrides
  };
}

test('source authority source-modification defaults to generated audio rather than disabling the node', () => {
  const plan = resolveAudioExecutionPlan({
    operation: 'source_modification', sourceRole: 'authority', approvedSourceAudio: audio,
    surfaceCapabilitySnapshot: snapshot()
  }, { now });
  assert.equal(plan.strategy, 'native_generate');
  assert.equal(plan.generateAudio, true);
  assert.equal(plan.enableSound, true);
  assert.deepEqual(plan.remux, { required: false, mode: 'none', verifyElementaryStreamSha: false });
  assert.equal(plan.syncAuthority, 'current_director_ir');
});

test('a project that requires generated audio rejects a silent source-modification strategy', () => {
  const native = resolveAudioExecutionPlan({
    operation: 'source_modification', sourceRole: 'authority', approvedSourceAudio: audio,
    userRequirement: 'generate_native', requireGeneratedAudio: true, surfaceCapabilitySnapshot: snapshot()
  }, { now });
  assert.equal(native.strategy, 'native_generate');
  assert.equal(native.enableSound, true);
  assert.throws(() => resolveAudioExecutionPlan({
    operation: 'source_modification', sourceRole: 'none', userRequirement: 'silent', requireGeneratedAudio: true,
    surfaceCapabilitySnapshot: snapshot()
  }, { now }), /generated audio/);
});

test('fails closed on stale capability, missing exact audio evidence or unsupported strategy', () => {
  assert.throws(() => resolveAudioExecutionPlan({
    operation: 'source_modification', sourceRole: 'authority', approvedSourceAudio: audio,
    surfaceCapabilitySnapshot: snapshot({}, { expiresAt: '2026-09-04T09:30:00Z' })
  }, { now }), /snapshot is stale/);
  assert.throws(() => resolveAudioExecutionPlan({
    operation: 'source_modification', sourceRole: 'none', requestedStrategy: 'reference_guided',
    surfaceCapabilitySnapshot: snapshot()
  }, { now }), /approvedSourceAudio/);
  assert.throws(() => resolveAudioExecutionPlan({
    operation: 'source_modification', sourceRole: 'none', userRequirement: 'reference_guided', approvedSourceAudio: audio,
    surfaceCapabilitySnapshot: snapshot({ audioReference: false })
  }, { now }), /does not support reference-guided audio/);
});


test('prosody-only reference input use is explicit native-generate-only and rejects unknown use', async () => {
  const { assertAudioExecutionPlan } = await import('../../src/domain/audio-execution-plan.js');
  const plan = resolveAudioExecutionPlan({ operation: 'source_modification', sourceRole: 'authority', approvedSourceAudio: audio, surfaceCapabilitySnapshot: snapshot() }, { now });
  assert.equal(assertAudioExecutionPlan({ ...plan, referenceInputUse: 'prosody_only' }).referenceInputUse, 'prosody_only');
  assert.throws(() => assertAudioExecutionPlan({ ...plan, referenceInputUse: 'timing_whatever' }), /unsupported reference input use/);
  assert.throws(() => assertAudioExecutionPlan({ ...plan, strategy: 'reference_guided', referenceInputUse: 'prosody_only', generateAudio: false, enableSound: false }), /requires native_generate/);
});

test('source audio references do not disable generation', () => {
  for (const userRequirement of ['reference_guided']) {
    const plan = resolveAudioExecutionPlan({ operation: 'source_modification', sourceRole: 'authority', approvedSourceAudio: audio, userRequirement, surfaceCapabilitySnapshot: snapshot() }, { now });
    assert.equal(plan.generateAudio, true);
    assert.equal(plan.enableSound, true);
    assert.equal(plan.approvedSourceAudio.artifactId, audio.artifactId);
  }
});

test('a silent visual test needs a current scoped user exception rather than a self-declared strategy', () => {
  const input = { operation: 'source_modification', sourceRole: 'none', userRequirement: 'silent', projectId: 'audio-test', scopeId: 'segment-001', surfaceCapabilitySnapshot: snapshot() };
  assert.throws(() => resolveAudioExecutionPlan(input, { now }), /generated audio/);
  const plan = resolveAudioExecutionPlan({ ...input, requireGeneratedAudio: true, executionRequirementOverrides: { generatedAudio: { requirement: 'generatedAudio', value: false, projectId: 'audio-test', scopeId: 'segment-001', sourceReference: 'conversation:user-specific-test', requestText: 'Only this test should be silent.' } } }, { now });
  assert.equal(plan.generateAudio, false);
});


test('post-generation audio strategies are forbidden by the user rule and never selected automatically', async () => {
  const { assertAudioExecutionPlan } = await import('../../src/domain/audio-execution-plan.js');
  const base = { operation: 'source_modification', sourceRole: 'authority', approvedSourceAudio: audio, surfaceCapabilitySnapshot: snapshot({ sourceAudioPreservation: true }) };
  for (const userRequirement of ['preserve_exact', 'external_remux']) {
    assert.throws(() => resolveAudioExecutionPlan({ ...base, userRequirement }, { now }), /该策略已被用户禁止/);
  }
  for (const requestedStrategy of ['preserve_source_audio_exact', 'external_remux']) {
    assert.throws(() => resolveAudioExecutionPlan({ ...base, requestedStrategy }, { now }), /该策略已被用户禁止/);
  }
  // An authoritative approved source track no longer auto-selects preservation.
  const plan = resolveAudioExecutionPlan(base, { now });
  assert.equal(plan.strategy, 'native_generate');
  assert.equal(plan.remux.required, false);
  // An old locked plan that still carries a retired strategy or a remux request fails loudly.
  for (const legacy of [
    { ...plan, strategy: 'preserve_source_audio_exact', approvedSourceAudio: audio, remux: { required: true, mode: 'stream_copy', verifyElementaryStreamSha: true } },
    { ...plan, strategy: 'external_remux', approvedSourceAudio: audio, remux: { required: true, mode: 'stream_copy', verifyElementaryStreamSha: true } },
    { ...plan, strategy: 'preserve_source_audio_exact', referenceInputUse: 'fact_only' },
    { ...plan, remux: { required: true, mode: 'stream_copy', verifyElementaryStreamSha: true } }
  ]) assert.throws(() => assertAudioExecutionPlan(legacy), /该策略已被用户禁止/);
});
