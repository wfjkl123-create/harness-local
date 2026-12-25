import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { AUDIO_EXCEPTION_SCOPE as scope, assertScopedAudioIntegrityException } from '../../src/domain/scoped-audio-integrity-exception.js';
import { hashAudioContent, verifyScopedAudioIntegrityException } from '../../src/services/scoped-audio-integrity-exception-service.js';
import { verifyLockedArtifact } from '../../src/services/artifact-file-service.js';

const fixture = () => readFile(new URL('../fixtures/scoped-audio-integrity/descriptors.json', import.meta.url), 'utf8').then(JSON.parse);
const authorization = () => ({ projectId: scope.projectId, answer: '授权这个限定例外', proposalSha256: scope.proposalSha256,
  videoSubmissionAuthorized: false, listeningCompleted: false });

test('only the two exact authorized audio descriptors can use the limited exception', async () => {
  const state = await fixture();
  for (const id of Object.keys(scope.descriptorHashes)) {
    const asset = state.artifacts.find(a => a.id === id);
    assert.equal(assertScopedAudioIntegrityException(state, asset, authorization()).source.sha256, scope.sourceSha256);
    for (const mutate of [a => a.revision++, a => a.sha256 = 'a'.repeat(64), a => a.generationInputAllowed = !a.generationInputAllowed,
      a => a.path = 'other.wav', a => a.responsibility = 'new purpose', a => a.requiredVisualChecks = []]) {
      const copy = structuredClone(state); const changed = copy.artifacts.find(a => a.id === id); mutate(changed);
      assert.throws(() => assertScopedAudioIntegrityException(copy, changed, authorization()), /descriptor scope/);
    }
  }
  const asset = state.artifacts.find(a => a.id === 'audio-reference-full-v4-scoped');
  assert.throws(() => assertScopedAudioIntegrityException({ ...state, projectId: 'different-project' }, asset, authorization()), /scope/);
  assert.throws(() => assertScopedAudioIntegrityException(state, asset, null), /authorization/);
  assert.throws(() => assertScopedAudioIntegrityException(state, asset, { ...authorization(), listeningCompleted: true }), /authorization/);
  const sourceChanged = structuredClone(state); sourceChanged.artifacts.find(a => a.id === scope.sourceId).sha256 = 'b'.repeat(64);
  assert.throws(() => assertScopedAudioIntegrityException(sourceChanged, asset, authorization()), /source\/story/);
  const duplicate = structuredClone(state); duplicate.artifacts.push(asset);
  assert.throws(() => assertScopedAudioIntegrityException(duplicate, asset, authorization()), /scope|unique/);
});

// Local generated WAVs exercise decoding actual bytes, with no network/account access.
for (const id of ['audio-reference-full-v4-scoped', scope.sourceId, scope.storyId]) {
  test(`limited exception rejects a formally superseded ${id}`, async () => {
    const state = await fixture();
    const prior = state.artifacts.find(a => a.id === id);
    state.artifacts.push({ ...prior, id: `${id}-successor`, revision: prior.revision + 1, supersedesArtifactId: id });
    const audio = state.artifacts.find(a => a.id === 'audio-reference-full-v4-scoped');
    assert.throws(() => assertScopedAudioIntegrityException(state, audio, authorization()), /current.*scope/);
  });
}

function wav(samples) {
  const out = Buffer.alloc(44 + samples.length * 2);
  out.write('RIFF'); out.writeUInt32LE(out.length - 8, 4); out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22);
  out.writeUInt32LE(48000, 24); out.writeUInt32LE(96000, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
  out.write('data', 36); out.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((v, i) => out.writeInt16LE(v, 44 + i * 2)); return out;
}
test('actual decoder hashing detects changed samples and rejects invalid or missing audio', async () => {
  const root = await mkdtemp(join(tmpdir(), 'audio-integrity-'));
  const first = join(root, 'first.wav'); const changed = join(root, 'changed.wav');
  await writeFile(first, wav([0, 100, -100, 500])); await writeFile(changed, wav([0, 101, -100, 500]));
  const original = await hashAudioContent(first, 'pcm');
  assert.equal(original.bytes, 8); assert.deepEqual(await hashAudioContent(first, 'pcm'), original);
  assert.notEqual((await hashAudioContent(changed, 'pcm')).sha256, original.sha256);
  await assert.rejects(hashAudioContent(join(root, 'missing.wav'), 'pcm'), /failed/);
  await assert.rejects(hashAudioContent(first, 'unrecognized'), /unsupported/);
});

test('audio exception cannot masquerade as machine listening or use arbitrary evidence paths', async () => {
  const state = await fixture(); const asset = state.artifacts[0];
  await assert.rejects(verifyScopedAudioIntegrityException('/unused', state, asset, { kind: 'asset_visual_audit' }), /kind/);
  const review = { id: 'test', kind: 'human_authorized_scoped_audio_integrity_exception', actor: 'human',
    machineReviewed: false, reviewPolicyVersion: 3, artifactRevision: asset.revision, exceptionEvidence: { path: '../fake.json' } };
  await assert.rejects(verifyScopedAudioIntegrityException('/unused', state, asset, review), /path/);
  await assert.rejects(verifyScopedAudioIntegrityException('/unused', state, asset, { ...review, machineReviewed: true }), /kind/);
});

for (const kind of [undefined, 'normal_human_review']) test(`scoped audio cannot downgrade exception kind to ${kind}`, async () => {
  const root = await mkdtemp(join(tmpdir(), 'audio-exception-downgrade-'));
  await mkdir(join(root, 'reviews')); await writeFile(join(root, 'audio.wav'), 'test audio');
  await writeFile(join(root, 'project-state.json'), JSON.stringify({ projectId: scope.projectId }));
  const asset = { id: 'audio-reference-full-v4-scoped', type: 'project_asset', path: 'audio.wav',
    status: 'locked', revision: 2, lockedByReviewId: 'test', sha256: createHash('sha256').update('test audio').digest('hex') };
  await writeFile(join(root, 'reviews/test.json'), JSON.stringify({ kind, artifactId: asset.id, actor: 'human',
    decision: 'approved', artifactSha256: asset.sha256 }));
  await assert.rejects(verifyLockedArtifact(root, asset), /kind\/binding/);
});
