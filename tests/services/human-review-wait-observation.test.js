import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { initializeProject } from '../../src/services/project-service.js';
import { submitForReview, approveArtifact, rejectArtifact, rejectArtifactBySystem } from '../../src/services/review-service.js';
import { deriveExecutionObservation, planExecutionObservationDerivation } from '../../src/services/execution-observation-derivation-service.js';
import { readExecutionEvents, readExecutionLedgerStatus } from '../../src/services/execution-ledger-service.js';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';
const request = review => ({ schemaVersion: 1, kind: 'execution_observation_derivation', sourceType: 'human_review_wait', reviewId: review.id });
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'human-wait-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await initializeProject(root, { projectId: 'HUMAN-WAIT', reviewPolicyVersion: 2 });
  const state = await readJson(join(root, 'project-state.json'));
  for (const id of ['a', 'b']) {
    await writeFile(join(root, 'brief', `${id}.txt`), id);
    state.artifacts.push({ id, type: 'creative_brief', revision: 1, status: 'draft', path: `brief/${id}.txt` });
  }
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  return root;
}
async function updateState(root, mutate) {
  const path = join(root, 'project-state.json'), state = await readJson(path);
  mutate(state); await writeJsonAtomic(path, state);
}
async function patchReview(root, review, mutate) {
  const changed = structuredClone(review); mutate(changed);
  await writeJsonAtomic(join(root, 'reviews', `${changed.id}.json`), changed);
  return changed;
}
const failOptions = { humanWaitObservationOptions: { deriveExecutionObservation: async () => { throw new Error('injected telemetry failure'); } } };
test('automatic approval/rejection count separate requests, repeat approval is idempotent and source SHAs are bound', async t => {
  const root = await fixture(t);
  const submitted = await submitForReview(root, 'a');
  await submitForReview(root, 'b');
  const a = await approveArtifact(root, 'a', 'accepted');
  const b = await rejectArtifact(root, 'b', 'rejected', 'change');
  await approveArtifact(root, 'a', 'same already locked');
  const replay = await deriveExecutionObservation(root, request(a));
  assert.equal(replay.reused, true);
  const observations = (await readExecutionEvents(root)).filter(e => e.type === 'execution_observation.recorded');
  assert.equal(observations.length, 2);
  assert.equal(observations[0].observation.subjectId, submitted.reviewRequest.id);
  assert.equal(observations[0].references[1].path, `reviews/${a.id}.json`);
  assert.match(observations[0].references[1].sha256, /^[a-f0-9]{64}$/);
  const status = await readExecutionLedgerStatus(root);
  assert.equal(status.observations.timing.humanWaitMs.totalMs, a.waitTiming.elapsedMs + b.waitTiming.elapsedMs);
  assert.equal(status.observations.derivation.bySourceType.human_review_wait, 2);
  assert.equal(status.observations.derivation.automaticEventCount, 2);
});
test('legacy missing requests and system rejection remain unknown, never recorded as zero', async t => {
  const root = await fixture(t);
  await submitForReview(root, 'a'); await submitForReview(root, 'b');
  await updateState(root, s => { delete s.artifacts[0].reviewRequest; });
  const a = await approveArtifact(root, 'a', 'legacy');
  const b = await rejectArtifactBySystem(root, 'b', 'machine rejection', 'fix');
  assert.equal(a.waitTiming.status, 'unknown'); assert.equal(b.waitTiming.status, 'unknown');
  for (const review of [a, b]) await assert.rejects(deriveExecutionObservation(root, request(review)), /measured human/);
  assert.equal((await readExecutionEvents(root)).length, 0);
});
test('failed automatic write cannot change a committed decision; explicit derivation recovers without a second review', async t => {
  const root = await fixture(t); await submitForReview(root, 'a');
  const review = await approveArtifact(root, 'a', 'accepted', failOptions);
  assert.equal((await readJson(join(root, 'project-state.json'))).artifacts[0].lockedByReviewId, review.id);
  assert.equal((await readExecutionEvents(root)).length, 0);
  const before = await readFile(join(root, 'reviews', `${review.id}.json`));
  const result = await deriveExecutionObservation(root, request(review));
  assert.equal(result.reused, false);
  assert.deepEqual(await readFile(join(root, 'reviews', `${review.id}.json`)), before);
});
test('same request with modified review evidence or another review ID cannot replace or duplicate its receipt', async t => {
  const root = await fixture(t); await submitForReview(root, 'a');
  const review = await approveArtifact(root, 'a', 'accepted');
  const result = await deriveExecutionObservation(root, request(review));
  const receiptPath = join(root, result.evidencePath), receipt = await readFile(receiptPath);
  await patchReview(root, review, r => { r.note = 'modified'; });
  await assert.rejects(deriveExecutionObservation(root, request(review)), /different contents|idempotency/);
  const duplicate = await patchReview(root, review, r => { r.id = 'review-other'; });
  await updateState(root, s => { s.artifacts[0].lockedByReviewId = duplicate.id; });
  await assert.rejects(deriveExecutionObservation(root, request(duplicate)), /different contents|idempotency/);
  assert.deepEqual(await readFile(receiptPath), receipt);
  assert.equal((await readExecutionEvents(root)).filter(e => e.type === 'execution_observation.recorded').length, 1);
});
test('invalid actor, request binding, revision, elapsed and decision timestamps fail closed', async t => {
  const root = await fixture(t); await submitForReview(root, 'a');
  const review = await approveArtifact(root, 'a', 'accepted', failOptions);
  for (const mutate of [r => { r.actor = 'system'; }, r => { r.waitTiming.request.artifactSha256 = '0'.repeat(64); },
    r => { r.waitTiming.request.artifactRevision++; }, r => { r.waitTiming.elapsedMs++; },
    r => { r.waitTiming.decidedAt = '2020-01-01T00:00:00Z'; }, r => { r.waitTiming.request.id = 'bad'; }]) {
    await patchReview(root, review, mutate);
    await assert.rejects(deriveExecutionObservation(root, request(review)));
  }
  assert.equal((await readExecutionEvents(root)).length, 0);
});
test('media drift blocks new derivation and cannot overwrite existing observation', async t => {
  const root = await fixture(t); await submitForReview(root, 'a');
  const review = await approveArtifact(root, 'a', 'accepted');
  const before = JSON.stringify(await readExecutionEvents(root));
  await writeFile(join(root, 'brief', 'a.txt'), 'changed media');
  await assert.rejects(deriveExecutionObservation(root, request(review)), /checksum changed/);
  assert.equal(JSON.stringify(await readExecutionEvents(root)), before);
});
test('rework produces a new request; old request no longer matches and new wait is a separate observation', async t => {
  const root = await fixture(t); await submitForReview(root, 'a');
  const rejected = await rejectArtifact(root, 'a', 'no', 'revise');
  await updateState(root, s => { const a = s.artifacts[0]; a.status = 'rework'; delete a.rejectedByReviewId; a.revision++; });
  await submitForReview(root, 'a');
  const accepted = await approveArtifact(root, 'a', 'yes');
  assert.notEqual(accepted.waitTiming.request.id, rejected.waitTiming.request.id);
  await assert.rejects(deriveExecutionObservation(root, request(rejected)), /matching current/);
  assert.equal((await readExecutionEvents(root)).filter(e => e.type === 'execution_observation.recorded').length, 2);
});
test('dry run verifies measured evidence without initializing ledger or writing receipt', async t => {
  const root = await fixture(t); await submitForReview(root, 'a');
  const review = await approveArtifact(root, 'a', 'accepted', failOptions);
  const plan = await planExecutionObservationDerivation(root, request(review));
  assert.equal(plan.observation.timing.humanWaitMs, review.waitTiming.elapsedMs);
  assert.equal((await readExecutionEvents(root)).length, 0);
  await assert.rejects(readFile(join(root, plan.evidencePath)), { code: 'ENOENT' });
});
