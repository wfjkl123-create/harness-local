import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { currentArtifactsOf } from '../domain/current-artifact.js';
import { transitionArtifact } from '../domain/artifact.js';
import { assertCreativeBrief } from '../domain/creative-brief.js';
import { assertStoryPlan } from '../domain/story-plan.js';
import { isDeepStrictEqual } from 'node:util';
import { compileDirectorCapabilityManifest } from '../domain/director-capability.js';
import { isSourceFactMachineDelegated } from '../domain/reference-workflow.js';
import { readJson } from '../storage/json-store.js';
import { commitJsonTransaction } from '../storage/transaction-journal.js';
import { verifyArtifactFile, verifyLockedArtifact } from './artifact-file-service.js';
import { requirePassingSourceComparatorAudit } from './source-comparator-audit-service.js';
import { validateStoryPlanSegmentationCandidate } from './gate2-segmentation-lock-service.js';

export async function loadMergedPlanningBundle(root, state, requestedId) {
  const current = currentArtifactsOf(state.artifacts).filter(item => !item.invalidatedByScopeRevisionId);
  const creative = current.find(item => item.type === 'creative_brief');
  const story = current.find(item => item.type === 'story_plan');
  if (!creative || !story) throw new Error('merged planning review requires both creative brief and story plan');
  if (requestedId && ![creative.id, story.id].includes(requestedId)) throw new Error('merged planning artifact is stale');
  for (const artifact of [creative, story]) {
    if (!['draft', 'rework', 'awaiting_review', 'locked'].includes(artifact.status)) throw new Error('merged planning requires fresh draft/rework artifacts');
    await (artifact.status === 'locked' ? verifyLockedArtifact : verifyArtifactFile)(root, artifact);
  }
  const brief = assertCreativeBrief(await readJson(join(root, creative.path)));
  const plan = assertStoryPlan(await readJson(join(root, story.path)));
  if (plan.schemaVersion !== 2 || plan.creativeBriefId !== creative.id || plan.creativeBriefSha256 !== creative.sha256
    || !isDeepStrictEqual(plan.creativeDecision, brief.creativeDecision) || plan.targetDurationSec !== brief.targetDurationSec) {
    throw new Error('merged planning story must bind the current creative brief revision and SHA');
  }
  if (state.directionRevision && (!brief.directionRevisionBinding
    || brief.directionRevisionBinding.id !== state.directionRevision.id
    || brief.directionRevisionBinding.revision !== state.directionRevision.revision
    || state.directionRevision.status !== 'confirmed')) throw new Error('merged planning direction revision is stale');
  const workflow = plan.creativeDecision.referenceWorkflow;
  if ((workflow?.requiresSourceFactWorkflow === true || workflow?.workflowRoute === 'source_fact')
    && !isSourceFactMachineDelegated(workflow, plan.creativeDecision, plan.sourceFactDelegation?.workflowProfileId ?? null)) {
    await requirePassingSourceComparatorAudit(root, story);
  }
  compileDirectorCapabilityManifest(plan, { storyPlanId: story.id, storyPlanSha256: story.sha256 });
  await validateStoryPlanSegmentationCandidate(root, { storyArtifact: story, plan, storyPlanSha256: story.sha256 });
  return { creative, story };
}

export async function submitMergedPlanning(root, state, requestedId) {
  const { creative, story } = await loadMergedPlanningBundle(root, state, requestedId);
  const requestedAt = new Date().toISOString();
  const bundleId = `planning-request-${randomUUID()}`;
  const bindings = [creative, story].map(({ id, revision, sha256 }) => ({ id, revision, sha256 }));
  for (const artifact of [creative, story].filter(item => item.status !== 'locked')) {
    const index = state.artifacts.findIndex(item => item.id === artifact.id);
    if (artifact.status === 'awaiting_review' && artifact.reviewRequest?.planningBindings) {
      if (!isDeepStrictEqual(artifact.reviewRequest?.planningBindings, bindings)) throw new Error('merged planning request changed; publish a fresh revision');
      continue;
    }
    const requested = { ...artifact, reviewRequest: {
      schemaVersion: 1, id: `review-request-${randomUUID()}`, artifactId: artifact.id,
      artifactRevision: artifact.revision, artifactSha256: artifact.sha256, requestedAt,
      planningBundleId: bundleId, planningBindings: bindings
    } };
    state.artifacts[index] = artifact.status === 'awaiting_review' ? requested : transitionArtifact(requested, 'awaiting_review');
  }
  state.updatedAt = requestedAt;
  await commitJsonTransaction(root, bundleId, [{ path: join(root, 'project-state.json'), value: state }]);
  return state.artifacts.find(item => item.id === requestedId);
}

export async function decideMergedPlanning(root, state, requestedId, decision, note, correction = null) {
  const { creative, story } = await loadMergedPlanningBundle(root, state, requestedId);
  const pending = [creative, story].filter(item => item.status !== 'locked');
  if (!pending.length) return Promise.all([creative, story].map(item => readJson(join(root, 'reviews', `${item.lockedByReviewId}.json`))));
  const bindings = [creative, story].map(({ id, revision, sha256 }) => ({ id, revision, sha256 }));
  if (pending.some(item => item.status !== 'awaiting_review' || !isDeepStrictEqual(item.reviewRequest?.planningBindings, bindings))) {
    throw new Error('submit the current merged planning bundle before deciding it');
  }
  const bundleId = `planning-decision-${randomUUID()}`;
  const snapshot = structuredClone(state);
  const reviews = pending.map(artifact => {
    const review = { id: `review-${randomUUID()}`, artifactId: artifact.id, actor: 'human', decision, note, correction,
      createdAt: new Date().toISOString(), submittedArtifactSha256: artifact.sha256, artifactSha256: artifact.sha256,
      planningBundleId: bundleId, planningBindings: bindings, reviewPolicyVersion: 3 };
    const index = state.artifacts.findIndex(item => item.id === artifact.id);
    state.artifacts[index] = transitionArtifact(artifact, decision === 'approved' ? 'locked' : 'rejected', review.id);
    return review;
  });
  state.updatedAt = new Date().toISOString();
  state.phase = decision === 'approved' ? 'asset_planning' : creative.status === 'locked' ? 'story_planning' : 'intake';
  await commitJsonTransaction(root, bundleId, [
    { path: join(root, 'versions', `${bundleId}.json`), value: snapshot },
    ...reviews.map(review => ({ path: join(root, 'reviews', `${review.id}.json`), value: review })),
    { path: join(root, 'project-state.json'), value: state }
  ]);
  return reviews;
}
