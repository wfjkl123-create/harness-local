import { assertExecutionObservation } from './execution-ledger.js';

export function assertUnscoredHumanRejection(review, artifact, classification, reviewSha256) {
  if (!review || review.kind !== undefined || review.actor !== 'human' || review.decision !== 'rejected'
    || review.id !== artifact.rejectedByReviewId || review.artifactId !== artifact.id
    || review.artifactSha256 !== artifact.sha256
    || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,255}$/.test(review.id ?? '')
    || !['note', 'correction'].every(key => typeof review[key] === 'string' && review[key].trim())
    || !Number.isFinite(Date.parse(review.createdAt))) {
    throw new Error('unscored rejection requires the exact existing human rejection and artifact SHA');
  }
  if (!classification) return null;
  if (classification.kind !== 'unscored_human_rejection_classification_v1'
    || classification.reviewId !== review.id || classification.reviewSha256 !== reviewSha256
    || classification.artifactId !== artifact.id || classification.artifactSha256 !== artifact.sha256
    || classification.decision !== 'rejected' || classification.automaticPaidRetryAllowed !== false
    || typeof classification.note !== 'string' || !classification.note.trim()) {
    throw new Error('unscored rejection classification must bind unchanged rejection evidence');
  }
  const failure = assertExecutionObservation({ subjectId: review.id, scope: 'segment', stage: 'gate5',
    failure: classification.failureObservation }).failure;
  if (failure.retryKind !== 'none') throw new Error('rejection classification cannot claim or authorize a retry');
  return { ...review, kind: 'unscored_human_rejection', failureObservation: failure };
}
