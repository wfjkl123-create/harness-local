import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { classifyUnscoredHumanRejection, readClassifiedGate5Rejection } from '../../src/services/unscored-human-rejection-service.js';
import { assertUnscoredHumanRejection } from '../../src/domain/unscored-human-rejection.js';

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'unscored-rejection-'));
  await mkdir(join(root, 'reviews'));
  const bytes = 'isolated historical video bytes';
  await writeFile(join(root, 'old.mp4'), bytes);
  const artifact = { id: 'old-video', type: 'video_segment', segmentId: 'S01', revision: 1,
    status: 'rejected', path: 'old.mp4', sha256: createHash('sha256').update(bytes).digest('hex'), rejectedByReviewId: 'review-old' };
  const review = { id: 'review-old', artifactId: artifact.id, actor: 'human', decision: 'rejected',
    artifactSha256: artifact.sha256, note: 'User rejected the performance.', correction: 'Rebuild the performance plan.', createdAt: '2026-10-22T00:00:00Z' };
  await writeFile(join(root, 'reviews/review-old.json'), JSON.stringify(review));
  await writeFile(join(root, 'project-state.json'), JSON.stringify({ projectId: 'isolated-test', artifacts: [artifact] }));
  return { root, artifact, review };
}

const input = { artifactId: 'old-video', note: 'Classify an existing rejection, without scoring or approving it.',
  failureObservation: { category: 'user_creative_rejection', rootCauseKey: 'PROMPT_DENSITY_OVERLOAD',
    responsibilityStage: 'prompt', returnStage: 'story', retryKind: 'none' } };

test('unscored rejection remains unclassified until exact supplementary evidence exists', async () => {
  const f = await fixture();
  assert.equal(await readClassifiedGate5Rejection(f.root, f.artifact, f.review), null);
  const stateBefore = await readFile(join(f.root, 'project-state.json'), 'utf8');
  const reviewBefore = await readFile(join(f.root, 'reviews/review-old.json'), 'utf8');
  const classification = await classifyUnscoredHumanRejection(f.root, input);
  const result = await readClassifiedGate5Rejection(f.root, f.artifact, f.review);
  assert.equal(result.decision, 'rejected');
  assert.equal(result.kind, 'unscored_human_rejection');
  assert.equal(result.scores, undefined);
  assert.equal(classification.automaticPaidRetryAllowed, false);
  assert.equal(await readFile(join(f.root, 'project-state.json'), 'utf8'), stateBefore);
  assert.equal(await readFile(join(f.root, 'reviews/review-old.json'), 'utf8'), reviewBefore);
  assert.deepEqual(await classifyUnscoredHumanRejection(f.root, input), classification);
});

test('cannot classify approval, changed review bytes, changed artifact bytes, or a retry', async () => {
  const f = await fixture();
  const c = await classifyUnscoredHumanRejection(f.root, input);
  assert.throws(() => assertUnscoredHumanRejection({ ...f.review, decision: 'approved' }, f.artifact, c, c.reviewSha256), /human rejection/);
  assert.throws(() => assertUnscoredHumanRejection(f.review, f.artifact, { ...c, decision: 'approved' }, c.reviewSha256), /bind unchanged/);
  assert.throws(() => assertUnscoredHumanRejection(f.review, f.artifact, { ...c, failureObservation: { ...input.failureObservation, retryKind: 'paid' } }, c.reviewSha256), /retry/);
  await writeFile(join(f.root, 'reviews/review-old.json'), JSON.stringify({ ...f.review, note: 'changed' }));
  await assert.rejects(readClassifiedGate5Rejection(f.root, f.artifact, f.review), /bind unchanged/);
  await writeFile(join(f.root, 'old.mp4'), 'changed');
  await assert.rejects(classifyUnscoredHumanRejection(f.root, input), /checksum|SHA|changed/i);
});
