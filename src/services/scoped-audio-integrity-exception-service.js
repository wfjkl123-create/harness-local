import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { AUDIO_EXCEPTION_SCOPE, assertScopedAudioIntegrityException } from '../domain/scoped-audio-integrity-exception.js';
import { transitionArtifact } from '../domain/artifact.js';
import { assertProjectState } from '../domain/project-state.js';
import { inspectArtifactFile, verifyArtifactFile, verifyLockedArtifact } from './artifact-file-service.js';
import { loadMergedPlanningBundle } from './merged-planning-review-service.js';
import { readJson } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';

const KIND = 'human_authorized_scoped_audio_integrity_exception';
const hashJson = value => createHash('sha256').update(`${JSON.stringify(value, null, 2)}\n`).digest('hex');

// Hash the actual emitted samples/packets; no caller-provided PASS is trusted.
export async function hashAudioContent(path, mode) {
  if (!['pcm', 'aac_payload'].includes(mode)) throw new Error('unsupported audio integrity mode');
  const output = mode === 'pcm'
    ? ['-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', '-f', 's16le']
    : ['-c:a', 'copy', '-f', 'data'];
  return new Promise((accept, reject) => {
    const child = spawn('ffmpeg', ['-nostdin', '-v', 'error', '-i', path, '-map', '0:a:0', ...output, 'pipe:1'], { stdio: ['ignore', 'pipe', 'pipe'] });
    const hash = createHash('sha256'); let bytes = 0;
    child.stdout.on('data', chunk => { bytes += chunk.length; hash.update(chunk); });
    // Do not echo subprocess diagnostics or paths into user-facing errors.
    child.stderr.resume();
    child.once('error', () => reject(new Error('audio integrity decoder unavailable')));
    child.once('close', code => code === 0 && bytes > 0
      ? accept({ sha256: hash.digest('hex'), bytes }) : reject(new Error('audio integrity decoding failed')));
  });
}

async function authorizationFile(root) {
  const scope = AUDIO_EXCEPTION_SCOPE;
  for (const [path, sha256] of [[scope.authorizationPath, scope.authorizationSha256], [scope.proposalPath, scope.proposalSha256]]) {
    if ((await inspectArtifactFile(root, path)).sha256 !== sha256) throw new Error('audio exception authorization/proposal bytes changed');
  }
  return readJson(join(root, scope.authorizationPath));
}

async function revalidate(root, state, asset) {
  const authorization = await authorizationFile(root);
  const { source, story } = assertScopedAudioIntegrityException(state, asset, authorization);
  const [sourceFile, assetFile] = await Promise.all([verifyLockedArtifact(root, source), verifyArtifactFile(root, asset), verifyLockedArtifact(root, story)]);
  const mode = asset.generationInputAllowed ? 'pcm' : 'aac_payload';
  const [original, candidate] = await Promise.all([hashAudioContent(sourceFile.path, mode), hashAudioContent(assetFile.path, mode)]);
  if (!isDeepStrictEqual(original, candidate)) throw new Error('audio exception source content identity failed');
  return { kind: KIND, projectId: state.projectId, assetId: asset.id, assetRevision: asset.revision,
    assetSha256: asset.sha256, sourceId: source.id, sourceSha256: source.sha256,
    authorizationSha256: AUDIO_EXCEPTION_SCOPE.authorizationSha256, mode, content: original,
    status: 'AUTHORIZED_EXCEPTION_NOT_LISTENED', listeningCompleted: false,
    deferredChecks: ['full_length_listening', 'normal_speed_sound_on_final_audiovisual_acceptance'],
    videoSubmissionAuthorized: false, finalOriginalAACRemuxRequired: true };
}

export async function verifyScopedAudioIntegrityException(root, state, asset, review) {
  if (review.kind !== KIND || review.actor !== 'human' || review.machineReviewed !== false
    || review.reviewPolicyVersion !== 3 || review.artifactRevision !== asset.revision) throw new Error('invalid audio exception review kind/binding');
  const expectedPath = `reviews/${encodeURIComponent(review.id)}.audio-integrity.json`;
  if (review.exceptionEvidence?.path !== expectedPath) throw new Error('audio exception evidence path mismatch');
  const inspected = await inspectArtifactFile(root, expectedPath);
  if (inspected.sha256 !== review.exceptionEvidence.sha256) throw new Error('audio exception evidence checksum changed');
  const proof = await readJson(inspected.path);
  const current = await revalidate(root, state, asset);
  if (!isDeepStrictEqual(proof, current)) throw new Error('audio exception evidence no longer matches current source/asset');
  return current;
}

// Applies only the already-recorded user authorization; does not submit video.
export async function lockScopedAudioIntegrityException(root) {
  root = resolve(root);
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const state = assertProjectState(await readJson(join(root, 'project-state.json')));
    if (state.projectId !== AUDIO_EXCEPTION_SCOPE.projectId || state.reviewPolicyVersion !== 3) throw new Error('audio exception project/policy scope mismatch');
    const bundle = await loadMergedPlanningBundle(root, state, AUDIO_EXCEPTION_SCOPE.storyId);
    if (bundle.creative.status !== 'locked' || bundle.story.status !== 'locked') throw new Error('audio exception requires locked merged planning');
    const writes = []; const results = [];
    for (const assetId of Object.keys(AUDIO_EXCEPTION_SCOPE.descriptorHashes)) {
      const matches = state.artifacts.filter(a => a.id === assetId);
      if (matches.length !== 1) throw new Error('audio exception requires exactly one registered asset');
      const asset = matches[0];
      const proof = await revalidate(root, state, asset);
      if (asset.status === 'locked') { await verifyLockedArtifact(root, asset); results.push({ assetId, alreadyLocked: true }); continue; }
      if (!['draft', 'awaiting_review'].includes(asset.status)) throw new Error('audio exception cannot relock failed or rejected media');
      const id = `review-${randomUUID()}`;
      const evidencePath = `reviews/${id}.audio-integrity.json`;
      const review = { id, kind: KIND, artifactId: assetId, artifactRevision: asset.revision,
        artifactSha256: asset.sha256, decision: 'approved', actor: 'human', machineReviewed: false,
        reviewPolicyVersion: 3, createdAt: new Date().toISOString(),
        note: '用户授权限定例外；技术一致性已重算；未听审。保留最终原AAC回封及正常速度有声验收；不授权视频提交。',
        exceptionEvidence: { path: evidencePath, sha256: hashJson(proof) } };
      const pending = asset.status === 'draft' ? transitionArtifact(asset, 'awaiting_review') : asset;
      state.artifacts[state.artifacts.indexOf(asset)] = transitionArtifact(pending, 'locked', id);
      writes.push({ path: join(root, evidencePath), value: proof }, { path: join(root, 'reviews', `${id}.json`), value: review });
      results.push({ assetId, reviewId: id, listeningCompleted: false, status: proof.status });
    }
    state.updatedAt = new Date().toISOString(); assertProjectState(state);
    if (writes.length) await commitJsonTransaction(root, `scoped-audio-integrity-${randomUUID()}`, [...writes, { path: join(root, 'project-state.json'), value: state }]);
    return results;
  });
}
