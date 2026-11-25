import { join, resolve } from 'node:path';
import { assertUnscoredHumanRejection } from '../domain/unscored-human-rejection.js';
import { assertQualityReview } from '../domain/quality-review.js';
import { readJson } from '../storage/json-store.js';
import { sha256File } from '../storage/checksum.js';
import { verifyArtifactFile } from './artifact-file-service.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';

function classificationPath(id) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,255}$/.test(id ?? '')) throw new Error('invalid rejection review id');
  return `reviews/rejection-classifications/${encodeURIComponent(id)}.json`;
}

// Classification supplements an existing rejection; it never invents scores,
// changes that decision, mutates artifact state, or creates a paid grant.
export async function readClassifiedGate5Rejection(root, artifact, review) {
  if (review?.kind === 'quality_review') return assertQualityReview(review);
  const path = classificationPath(review?.id);
  const classification = await readJson(join(root, path)).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
  const reviewSha256 = await sha256File(join(root, 'reviews', `${encodeURIComponent(review.id)}.json`));
  return assertUnscoredHumanRejection(review, artifact, classification, reviewSha256);
}

export async function classifyUnscoredHumanRejection(root, input) {
  root = resolve(root);
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const state = await readJson(join(root, 'project-state.json'));
    const artifact = state.artifacts.find(item => item.id === input.artifactId);
    if (!artifact || artifact.status !== 'rejected' || !['video_segment', 'final_edit'].includes(artifact.type)) {
      throw new Error('classification target must remain a rejected video');
    }
    await verifyArtifactFile(root, artifact);
    const id = artifact.rejectedByReviewId;
    const reviewPath = join(root, 'reviews', `${encodeURIComponent(id)}.json`);
    const review = await readJson(reviewPath);
    const classification = {
      kind: 'unscored_human_rejection_classification_v1', projectId: state.projectId,
      reviewId: id, reviewSha256: await sha256File(reviewPath),
      artifactId: artifact.id, artifactSha256: artifact.sha256,
      decision: 'rejected', automaticPaidRetryAllowed: false,
      failureObservation: structuredClone(input.failureObservation), note: input.note,
      createdAt: new Date().toISOString()
    };
    assertUnscoredHumanRejection(review, artifact, classification, classification.reviewSha256);
    const path = join(root, classificationPath(id));
    const prior = await readJson(path).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
    if (prior) {
      assertUnscoredHumanRejection(review, artifact, prior, classification.reviewSha256);
      if (JSON.stringify(prior.failureObservation) !== JSON.stringify(classification.failureObservation)
        || prior.note !== classification.note) throw new Error('rejection already has a different classification');
      return prior;
    }
    await commitJsonTransaction(root, `classify-unscored-${id}`, [{ path, value: classification }]);
    return classification;
  });
}
