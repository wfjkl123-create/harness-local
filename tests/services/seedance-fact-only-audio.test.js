import test from 'node:test';
import assert from 'node:assert/strict';
import { declaredResponsibilities } from '../../src/services/seedance-package-service.js';
import { buildSeedanceMediaBindings } from '../../src/services/seedance-media-binding-service.js';

const audio = { id: 'short-source', type: 'timing_audio_reference', status: 'locked',
  sha256: 'a'.repeat(64), responsibility: 'source voice and content facts only',
  mustNotControl: ['visual identity'], responsibilityRole: 'fact_only', doesNotDriveMotion: true };
test('short factual audio stays out of the motion clock in actual media bindings', () => {
  const responsibilityMap = declaredResponsibilities([audio]);
  const [binding] = buildSeedanceMediaBindings({ imageInputs: [], videoInputs: [], audioInputs: [audio], responsibilityMap });
  assert.deepEqual(binding.controls, ['source_voice_fact', 'source_audio_content_fact']);
  for (const scope of ['action_clock', 'trim_window', 'audio_retiming', 'audio_looping']) {
    assert.ok(binding.mustNotControl.includes(scope));
  }
});
test('incomplete or unlocked fact-only scope does not silently waive the legacy clock', () => {
  for (const change of [{ status: 'draft' }, { responsibilityRole: 'timing' }, { doesNotDriveMotion: false }]) {
    const result = declaredResponsibilities([{ ...audio, ...change }]);
    assert.ok(result[audio.id].controls.includes('action_clock'));
  }
});
test('a legacy exact-source plan can no longer limit a reference to facts: post-generation audio is forbidden', () => {
  const item = { ...audio, responsibilityRole: undefined, doesNotDriveMotion: undefined,
    responsibility: 'dialogue entry timing, cadence, pauses, stress, speaker handoff, action clock and trim window only' };
  const plan = { kind: 'audio_execution_plan_v1', version: 1, strategy: 'preserve_source_audio_exact',
    generateAudio: true, enableSound: true, referenceInputUse: 'fact_only',
    syncAuthority: 'source AAC', rationale: 'source AAC remux',
    promptPolicy: { allowedAudibleFacts: [], prohibitedClaims: [] },
    remux: { required: true, mode: 'stream_copy' },
    approvedSourceAudio: { artifactId: 'source', sha256: 'a'.repeat(64), elementaryStreamSha256: 'b'.repeat(64),
      codec: 'aac', timeBase: '1/44100', startPts: 0, durationSec: 2 } };
  assert.throws(() => declaredResponsibilities([item], null, plan), /该策略已被用户禁止/);
});
