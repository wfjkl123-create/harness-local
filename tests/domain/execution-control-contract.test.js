import test from 'node:test';
import assert from 'node:assert/strict';
import { assertExecutionControlContract, executionControlFingerprint } from '../../src/domain/execution-control-contract.js';

const capability = {
  surface: 'LibTV Seedance node', profileId: 'seedance-2-libtv-v1', parameter: 'multi_shots',
  exposed: false, enabled: false, evidence: 'current node schema readback'
};

test('prompt-directed multiple shots need neither a platform switch nor an exception authorization', () => {
  const value = assertExecutionControlContract({
    version: 1, plannedShotCount: 4, generatedUnitShotCount: 4,
    executionUnitStrategy: 'prompt_multi_shot', requiresIndependentShotControl: false,
    platformCapability: capability
  });
  assert.match(executionControlFingerprint(value), /^[a-f0-9]{64}$/);
  assert.throws(() => assertExecutionControlContract({ ...value, requiresIndependentShotControl: true }), /without claiming/);
});

test('multi-shot prompts cannot substitute for unavailable platform control', () => {
  assert.throws(() => assertExecutionControlContract({
    version: 1, plannedShotCount: 12, generatedUnitShotCount: 12,
    executionUnitStrategy: 'platform_multi_shot', requiresIndependentShotControl: true,
    platformCapability: capability
  }), /exposed and enabled/);
});

test('twelve-shot stories remain executable when each paid unit generates one shot for editorial assembly', () => {
  const value = assertExecutionControlContract({
    version: 1, plannedShotCount: 12, generatedUnitShotCount: 1,
    executionUnitStrategy: 'segmented_editorial', requiresIndependentShotControl: false,
    platformCapability: capability
  });
  assert.match(executionControlFingerprint(value), /^[a-f0-9]{64}$/);
});

test('verified platform multi-shot requires exact exposed and enabled readback', () => {
  const value = assertExecutionControlContract({
    version: 1, plannedShotCount: 12, generatedUnitShotCount: 12,
    executionUnitStrategy: 'platform_multi_shot', requiresIndependentShotControl: true,
    platformCapability: {
      ...capability, exposed: true, enabled: true, evidence: 'node schema and settings readback',
      verificationMode: 'libtv_canvas_node_readback'
    }
  });
  assert.equal(value.executionUnitStrategy, 'platform_multi_shot');
});

const userAuth = {
  artifactPath: 'brief/gate2-user-feedback.json', sha256: 'a'.repeat(64), segmentId: 'segment-003',
  controlRoute: 'reference_video_cuts_plus_prompt_timecodes'
};

test('user-authorized reference multi-shot is accepted only with a bound authorization', () => {
  const value = assertExecutionControlContract({
    version: 1, plannedShotCount: 3, generatedUnitShotCount: 3,
    executionUnitStrategy: 'user_authorized_reference_multi_shot', requiresIndependentShotControl: false,
    platformCapability: capability, userAuthorization: userAuth
  });
  assert.equal(value.executionUnitStrategy, 'user_authorized_reference_multi_shot');
  assert.throws(() => assertExecutionControlContract({
    version: 1, plannedShotCount: 3, generatedUnitShotCount: 3,
    executionUnitStrategy: 'user_authorized_reference_multi_shot', requiresIndependentShotControl: false,
    platformCapability: capability
  }), /requires userAuthorization/);
});

test('user-authorized reference multi-shot cannot claim independent control or partial coverage', () => {
  assert.throws(() => assertExecutionControlContract({
    version: 1, plannedShotCount: 3, generatedUnitShotCount: 3,
    executionUnitStrategy: 'user_authorized_reference_multi_shot', requiresIndependentShotControl: true,
    platformCapability: capability, userAuthorization: userAuth
  }), /cannot claim platform-independent/);
  assert.throws(() => assertExecutionControlContract({
    version: 1, plannedShotCount: 4, generatedUnitShotCount: 2,
    executionUnitStrategy: 'user_authorized_reference_multi_shot', requiresIndependentShotControl: false,
    platformCapability: capability, userAuthorization: userAuth
  }), /every planned shot/);
  assert.throws(() => assertExecutionControlContract({
    version: 1, plannedShotCount: 3, generatedUnitShotCount: 3,
    executionUnitStrategy: 'user_authorized_reference_multi_shot', requiresIndependentShotControl: false,
    platformCapability: capability, userAuthorization: { ...userAuth, controlRoute: 'prompt_only' }
  }), /controlRoute/);
});


test('explicit image-reference experiment retains honest route and authorization SHA', () => {
  const value = assertExecutionControlContract({
    version: 1, plannedShotCount: 6, generatedUnitShotCount: 6,
    executionUnitStrategy: 'user_authorized_reference_multi_shot', requiresIndependentShotControl: false,
    platformCapability: { ...capability, surface: 'LibTV Wan 3.0 node', profileId: 'wan-3-libtv-v1' },
    userAuthorization: { ...userAuth, controlRoute: 'reference_images_plus_prompt_timecodes' }
  });
  assert.equal(value.userAuthorization.controlRoute, 'reference_images_plus_prompt_timecodes');
  assert.equal(value.userAuthorization.sha256, userAuth.sha256);
  assert.equal(value.requiresIndependentShotControl, false);
  assert.throws(() => assertExecutionControlContract({ ...value, requiresIndependentShotControl: true }), /cannot claim/);
  assert.throws(() => assertExecutionControlContract({ ...value, platformCapability: { ...value.platformCapability, enabled: true } }), /not enabled/);
  assert.throws(() => assertExecutionControlContract({ ...value, userAuthorization: { ...value.userAuthorization, sha256: 'bad' } }), /SHA-256/);
});
