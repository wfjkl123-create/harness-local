import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertVideoResolutionContract,
  createVideoResolutionContract,
  resolveVideoModelProfile
} from '../../src/domain/video-model-profile.js';

const source = (width, height) => ({
  artifactId: 'reference-video-v1', path: 'brief/reference.mp4', sha256: 'a'.repeat(64), width, height
});

test('all supported models default to 480p even with a higher-resolution source', () => {
  for (const profileId of ['wan-3-prime-libtv-v1', 'seedance-2-vip-libtv-v1', 'seedance-2-mini-libtv-v1', 'seedance-2-libtv-v1', 'seedance-2-5-libtv-v1', 'runninghub-seedance-v1']) {
    for (const sourceBaseline of [null, source(1080, 1920)]) {
      const contract = createVideoResolutionContract({ profileId, sourceBaseline });
      assert.equal(contract.resolution, '480p');
      assert.deepEqual(contract.sourceBaseline, sourceBaseline);
      assert.equal(assertVideoResolutionContract(contract), contract);
    }
  }
});

test('higher output requires an explicit request; unsupported defaults never silently upgrade', () => {
  const contract = createVideoResolutionContract({
    profileId: 'seedance-2-vip-libtv-v1', requestedResolution: '720p', sourceBaseline: source(1080, 1920)
  });
  assert.equal(contract.resolution, '720p');
  assert.equal(assertVideoResolutionContract(contract), contract);
  assert.throws(() => createVideoResolutionContract({ profileId: 'kling-o3-libtv-v1' }), /does not support project default 480p/);
  assert.equal(createVideoResolutionContract({ profileId: 'kling-o3-libtv-v1', requestedResolution: '720p' }).resolution, '720p');
  assert.throws(() => createVideoResolutionContract({ profileId: 'runninghub-seedance-v1', requestedResolution: '1080p' }), /does not support 1080p/);
});

test('requires exact verified executor and model aliases instead of guessing', () => {
  // Unnamed LibTV model = VIDEO_DEFAULT_MODEL (Wan 3.0 Prime); Seedance only when named.
  assert.equal(resolveVideoModelProfile({ executor: 'libtv' }).id, 'wan-3-prime-libtv-v1');
  assert.equal(resolveVideoModelProfile({ executor: 'libtv', model: 'Seedance 2.0 VIP' }).id, 'seedance-2-vip-libtv-v1');
  assert.equal(resolveVideoModelProfile({ executor: 'libtv', model: 'Seedance 2.5' }).id, 'seedance-2-5-libtv-v1');
  assert.equal(resolveVideoModelProfile({ executor: 'libtv', model: 'Seedance 2.0 Mini' }).id, 'seedance-2-mini-libtv-v1');
  assert.throws(() => resolveVideoModelProfile({ executor: 'libtv', model: 'Unverified Model' }), /no verified video model profile/);
});

test('Fast resolves only its verified name/key and retains its distinct 480p/720p capabilities', () => {
  for (const model of ['Seedance 2.0 Fast VIP', 'star-video2-fast']) {
    const profile = resolveVideoModelProfile({ executor: 'libtv', model });
    assert.equal(profile.id, 'seedance-2-fast-libtv-v1');
    assert.equal(profile.model, 'Seedance 2.0 Fast VIP');
    assert.deepEqual(profile.supportedResolutions, ['480p', '720p']);
    const contract = createVideoResolutionContract({ profileId: profile.id, sourceBaseline: source(1080, 1920) });
    assert.equal(contract.resolution, '480p');
    assert.equal(assertVideoResolutionContract(contract), contract);
    for (const requestedResolution of ['1080p', '4k']) {
      assert.throws(() => createVideoResolutionContract({ profileId: profile.id, requestedResolution }), /does not support/);
    }
    assert.throws(() => assertVideoResolutionContract({ ...contract, model: 'Seedance 2.0 VIP' }), /does not match/);
  }
  assert.notEqual(resolveVideoModelProfile({ model: 'Seedance 2.0 VIP' }).id, 'seedance-2-fast-libtv-v1');
  assert.throws(() => resolveVideoModelProfile({ executor: 'runninghub', model: 'star-video2-fast' }), /no verified/);
  assert.throws(() => resolveVideoModelProfile({ model: 'star-video2-fast-unverified' }), /no verified/);
});
