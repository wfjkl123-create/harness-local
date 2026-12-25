import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, mkdir, readdir, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initializeProject } from '../../src/services/project-service.js';
import { submitForReview, approveArtifact } from '../../src/services/review-service.js';
import { recordGeneratedOutputFailure } from '../../src/services/generation-failure-service.js';
import { learningDigest, recordLearningCase, captureLearningBestEffort } from '../../src/services/learning-case-service.js';
import { runLearning } from '../../src/commands/learning.js';
import { sha256File } from '../../src/storage/checksum.js';

async function project() {
  const root = await mkdtemp(join(tmpdir(), 'learning-case-'));
  await initializeProject(root, { projectId: 'LEARN-1' });
  await writeFile(join(root, 'brief/script.md'), 'a reviewable isolated script');
  const state = JSON.parse(await readFile(join(root, 'project-state.json')));
  state.artifacts.push({ id: 'script-v1', type: 'script', revision: 1, status: 'draft', path: 'brief/script.md' });
  await writeFile(join(root, 'project-state.json'), JSON.stringify(state));
  return root;
}

function observation(evidence, overrides = {}) {
  return { id: 'case-manual', topic: 'planning', summary: 'An isolated observation with unknown cause.',
    classification: 'failure', attribution: 'unreviewed', evidence, ...overrides };
}

test('human approval capture runs after lock release, is idempotent and remains exact-local acceptance', { timeout: 3000 }, async () => {
  const root = await project();
  await submitForReview(root, 'script-v1');
  const review = await approveArtifact(root, 'script-v1', 'approved exact script');
  await approveArtifact(root, 'script-v1', 'idempotent repeat');
  const digest = await learningDigest(root);
  assert.equal(digest.totalMatching, 1);
  assert.equal(digest.cases[0].classification, 'accepted_result');
  assert.equal(digest.cases[0].acceptanceScope, 'this_exact_human_review_only');
  assert.equal(digest.skillCandidates[0].ruleActivated, false);
  assert.equal(digest.cases[0].evidence[0].sha256, await sha256File(join(root, `reviews/${review.id}.json`)));
  await assert.rejects(access(join(root, '.review-mutation.lock')), { code: 'ENOENT' });
  await writeFile(join(root, 'brief/script.md'), 'changed after acceptance');
  const stale = await learningDigest(root);
  assert.equal(stale.cases[0].evidenceIntact, false);
  assert.deepEqual(stale.skillCandidates, []);
});

test('cannot forge accepted result by copying a review to a different path', async () => {
  const root = await project();
  await submitForReview(root, 'script-v1');
  const review = await approveArtifact(root, 'script-v1', 'approved');
  await writeFile(join(root, 'brief/forged-review.json'), JSON.stringify(review));
  await assert.rejects(recordLearningCase(root, observation([{ path: 'brief/forged-review.json', sha256: await sha256File(join(root, 'brief/forged-review.json')) }], { classification: 'accepted_result' })), /canonical human review/);
});

test('corrupt, empty-evidence, malformed-date and credential-shaped cases do not crash or become candidates', async () => {
  const root = await project();
  await mkdir(join(root, 'runs/learning-cases'));
  const base = { ...observation([]), schemaVersion: 1, kind: 'learning_case', projectId: 'LEARN-1', observedAt: 'not-a-date', acceptanceScope: 'fake' };
  await writeFile(join(root, 'runs/learning-cases/case-manual.json'), JSON.stringify(base));
  await writeFile(join(root, 'runs/learning-cases/corrupt.json'), '{');
  const digest = await learningDigest(root);
  assert.equal(digest.cases.length, 0); assert.equal(digest.issues.length, 2);
  await assert.rejects(learningDigest(root, { since: '2026-02-31' }), /real YYYY/);
  await assert.rejects(runLearning(['digest', '--project', root, '--limit', '0']), /limit/);
  const path = 'brief/script.md'; const evidence = [{ path, sha256: await sha256File(join(root, path)) }];
  await assert.rejects(recordLearningCase(root, observation(evidence, { summary: 'apikey\\_' + 'A'.repeat(32) })), /invalid learning/);
  const result = await captureLearningBestEffort(root, { path: 'missing.json', topic: 'planning', classification: 'failure', attribution: 'unreviewed', summary: 'bounded' }, { onLearningError() { throw new Error('must remain private'); } });
  assert.equal(result.status, 'not_recorded');
});

test('learning write failure cannot roll back approved artifacts or committed immutable failures', { timeout: 3000 }, async () => {
  const root = await project();
  await writeFile(join(root, 'runs/learning-cases'), 'simulate unavailable telemetry storage');
  await submitForReview(root, 'script-v1');
  const review = await approveArtifact(root, 'script-v1', 'approve despite unavailable telemetry');
  const state = JSON.parse(await readFile(join(root, 'project-state.json')));
  assert.equal(state.artifacts[0].status, 'locked'); assert.equal(state.artifacts[0].lockedByReviewId, review.id);
  const event = await recordGeneratedOutputFailure(root, { outputId: 'synthetic-output', outputSha256: 'a'.repeat(64),
    failureType: 'machine_video_veto', observableProblem: 'synthetic visible flaw', expectedLockedRequirement: 'synthetic required result',
    mostLikelyCause: 'unknown', freeRevisionCompleted: 'none', exactTimestampsOrRegions: ['00:01'] }, { id: 'failure-test' });
  assert.equal(event.id, 'failure-test');
  const immutable = JSON.parse(await readFile(join(root, 'runs/generation-failures/failure-test.json')));
  assert.equal(immutable.outputId, 'synthetic-output');
  await assert.rejects(access(join(root, '.review-mutation.lock')), { code: 'ENOENT' });
});

test('failure capture references immutable record and does not promote a failure hypothesis as proven cause', async () => {
  const root = await project();
  await recordGeneratedOutputFailure(root, { outputId: 'synthetic-output', outputSha256: 'a'.repeat(64), failureType: 'machine_video_veto',
    observableProblem: 'synthetic flaw', expectedLockedRequirement: 'synthetic no flaw', mostLikelyCause: 'unverified model hypothesis',
    freeRevisionCompleted: 'none', exactTimestampsOrRegions: ['00:01'] }, { id: 'failure-test' });
  const digest = await learningDigest(root);
  assert.equal(digest.cases.length, 1); assert.equal(digest.cases[0].attribution, 'unreviewed');
  assert.equal(digest.cases[0].evidence[0].path, 'runs/generation-failures/failure-test.json');
  assert.deepEqual(digest.skillCandidates, []);
});
