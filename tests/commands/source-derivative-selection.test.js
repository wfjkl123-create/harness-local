import test from 'node:test';
import assert from 'node:assert/strict';
import { selectSourceDerivatives, mergeVerifiedTimingAudioDerivative } from '../../src/commands/assets.js';
const video = { id: 'raw', segmentId: 's1', status: 'locked', sourceDerivation: {} };
const audio = { ...video, id: 'audio' };
const project = { artifacts: [video, audio, { ...video, id: 'draft', status: 'draft' }, { ...video, id: 'other', segmentId: 's2' }] };
test('legacy routes retain verified source candidates', () => assert.deepEqual(selectSourceDerivatives(project, 's1'), [video, audio]));
test('explicit depth-only selection excludes raw audio and video', () => assert.deepEqual(selectSourceDerivatives(project, 's1', { s1: [] }), []));
test('explicit selection is exact and ordered', () => assert.deepEqual(selectSourceDerivatives(project, 's1', { s1: ['audio'] }), [audio]));
test('selection cannot admit draft, cross-segment, unknown, duplicate, or invalidated inputs', () => {
  for (const ids of [['draft'], ['other'], ['missing'], ['raw', 'raw'], null]) assert.throws(() => selectSourceDerivatives(project, 's1', { s1: ids }));
  assert.throws(() => selectSourceDerivatives({ artifacts: [{ ...video, invalidatedByScopeRevisionId: 'old' }] }, 's1', { s1: ['raw'] }));
});

test('a source audio successor replaces its retained predecessor in default and exact selection', () => {
  const old = { ...audio, id: 'audio-v1', type: 'segment_asset', revision: 1, mediaKind: 'audio' };
  const next = { ...old, id: 'audio-v2', revision: 2, supersedesArtifactId: old.id };
  const state = { artifacts: [old, next] };
  assert.deepEqual(selectSourceDerivatives(state, 's1'), [next]);
  assert.deepEqual(selectSourceDerivatives(state, 's1', { s1: [next.id] }), [next]);
  assert.throws(() => selectSourceDerivatives(state, 's1', { s1: [old.id] }), /not a unique current locked input/);
  assert.equal(state.artifacts[0].status, 'locked');
  assert.deepEqual(state.artifacts, [old, next]);
});

test('supersession never restores an old derivative when its successor is unlocked or belongs to another segment', () => {
  const old = { ...audio, id: 'audio-v1', type: 'segment_asset', revision: 1, mediaKind: 'audio' };
  for (const change of [{ status: 'draft' }, { status: 'awaiting_review' }, { segmentId: 's2' }]) {
    const next = { ...old, id: 'audio-v2', revision: 2, supersedesArtifactId: old.id, ...change };
    const state = { artifacts: [old, next] };
    assert.deepEqual(selectSourceDerivatives(state, 's1'), []);
    for (const id of [old.id, next.id]) {
      assert.throws(() => selectSourceDerivatives(state, 's1', { s1: [id] }), /not a unique current locked input/);
    }
  }
});

test('verified timing audio replaces only its exact unbound canonical requirement', () => {
  const artifact = { id: 'verified-audio', type: 'segment_asset', assetType: 'timing_audio_reference', mediaKind: 'audio', segmentId: 's1', status: 'locked', revision: 1, sha256: 'a'.repeat(64), path: 'audio.wav', lockedByReviewId: 'review-audio', sourceDerivation: { segmentation: { id: 'seg', sha256: 'b'.repeat(64) } } };
  const placeholder = { id: 's1-timing_audio_reference', type: 'timing_audio_reference', scope: 'segment', segmentId: 's1', status: 'awaiting_review' };
  const manifest = { items: [placeholder] };
  mergeVerifiedTimingAudioDerivative(manifest, artifact, 's1');
  assert.equal(manifest.items.length, 1);
  assert.equal(manifest.items[0].id, artifact.id);
  assert.equal(manifest.items[0].status, 'locked');
  assert.equal(manifest.items[0].sha256, artifact.sha256);
  assert.equal(placeholder.status, 'awaiting_review');
  for (const change of [{ status: 'locked' }, { sha256: 'c'.repeat(64) }, { lockedByReviewId: 'some-review' }, { type: 'source_audio_candidate' }, { segmentId: 's2' }, { scope: 'project' }]) {
    const bad = { items: [{ ...placeholder, ...change }] };
    const before = structuredClone(bad);
    assert.throws(() => mergeVerifiedTimingAudioDerivative(bad, artifact, 's1'), /bound or mismatched/);
    assert.deepEqual(bad, before);
  }
  assert.throws(() => mergeVerifiedTimingAudioDerivative({ items: [placeholder, placeholder] }, artifact, 's1'), /ambiguous/);
  assert.throws(() => mergeVerifiedTimingAudioDerivative({ items: [placeholder, { id: 'another-real-audio', type: 'timing_audio_reference', status: 'locked', sha256: 'c'.repeat(64) }] }, artifact, 's1'), /duplicate timing audio/);
  assert.throws(() => mergeVerifiedTimingAudioDerivative(manifest, artifact, 's1'), /duplicate source derivative/);
});
