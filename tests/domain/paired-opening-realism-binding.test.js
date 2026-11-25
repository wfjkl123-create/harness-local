import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveRequiredBindingsFromAssets } from '../../src/domain/realism-contracts.js';

const frame = { id: 'opening', type: 'paired_opening_frame', scope: 'segment', segmentId: 'segment-001',
  mediaKind: 'image', status: 'locked', sha256: 'a'.repeat(64), required: true };

test('paired opening remains an exact required replacement binding without inventing a single character owner', () => {
  const binding = deriveRequiredBindingsFromAssets([frame], { segmentId: 'segment-001' }).entries
    .find(entry => entry.bindingType === 'replacement_asset');
  assert.equal(binding.artifactId, frame.id);
  assert.equal(binding.sha256, frame.sha256);
  assert.equal(binding.scopeKey, 'segment-001');
  assert.equal(binding.applicability, 'required');
});

test('paired opening cannot donate its authority to another segment or non-image input', () => {
  for (const mutation of [{ segmentId: 'segment-002' }, { mediaKind: 'video' }]) {
    assert.throws(() => deriveRequiredBindingsFromAssets([{ ...frame, ...mutation }], { segmentId: 'segment-001' }),
      /paired opening authority requires one segment image/);
  }
});
