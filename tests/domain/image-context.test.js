import test from 'node:test';
import assert from 'node:assert/strict';
import { assertImageContextManifest, imageContextFingerprint, imageContextByteBudget, assertImageContextTransition } from '../../src/domain/image-context.js';

function manifest() { return { schemaVersion: 1, id: 'portrait-1', purpose: 'Character candidate', model: 'Seedream', promptPath: 'prompts/portrait.txt', inputBindings: [], maxSubmissions: 1, autoRetry: false }; }

test('image manifests require one paid attempt and reject inline images or traversal', () => {
  assert.equal(assertImageContextManifest(manifest()).id, 'portrait-1');
  assert.throws(() => assertImageContextManifest({ ...manifest(), autoRetry: true }), /one submission/);
  assert.throws(() => assertImageContextManifest({ ...manifest(), purpose: 'data:image/png;base64,AAAA' }), /plain text/);
  assert.throws(() => assertImageContextManifest({ ...manifest(), promptPath: '../secrets.txt' }), /relative path/);
});

test('fingerprint is canonical but changes when execution parameters change', () => {
  const one = manifest();
  assert.equal(imageContextFingerprint(one), imageContextFingerprint(Object.fromEntries(Object.entries(one).reverse())));
  assert.notEqual(imageContextFingerprint(one), imageContextFingerprint({ ...one, parameters: { ratio: '16:9' } }));
});

test('budget estimates encoded selected images separately from model token budget', () => {
  const result = imageContextByteBudget({ ...manifest(), inputBindings: [{ bytes: 9 * 1024 * 1024 }], promptBytes: 1000 });
  assert.equal(result.level, 'exceeded');
  assert.equal(result.platformLimitClaimed, false);
  assert.ok(result.estimatedRequestBytes > 12 * 1024 * 1024);
});

test('LibTV references keep original source sizes without treating them as main-chat inline bytes', () => {
  const original = { ...manifest(), inputBindings: [{ bytes: 40 * 1024 * 1024 }], promptBytes: 1000, contextPolicy: { transport: 'libtv-node-references', mainThreadImageBytes: 0 } };
  const result = imageContextByteBudget(original);
  assert.equal(result.sourceImageBytes, 40 * 1024 * 1024);
  assert.equal(result.mainThreadImageBytes, 0);
  assert.ok(result.inputBase64Bytes > 50 * 1024 * 1024);
  assert.equal(result.level, 'within');
  assert.match(result.scope, /metadata_only/);
});

test('unknown submission can only reconcile, never return to planned', () => {
  assert.doesNotThrow(() => assertImageContextTransition('UNKNOWN', 'RUNNING'));
  assert.throws(() => assertImageContextTransition('UNKNOWN', 'PLANNED'), /transition/);
  assert.throws(() => assertImageContextTransition('FAILED', 'SUBMITTING'), /transition/);
});
