import { isDeepStrictEqual } from 'node:util';
import { readJson } from '../storage/json-store.js';
import { verifyLockedArtifact } from './artifact-file-service.js';
import { validateReviewedStoryIds } from './segmentation-workflow-service.js';

// Object identity carries a read-only proof from the actual locked files. A
// caller-supplied array/flag cannot grant editorial IDs to asset compilation.
const proofs = new WeakMap();

export async function loadVerifiedStoryBoundSegments(root, state, artifact) {
  const registered = state.artifacts.find(item => item.id === artifact.id && item.type === 'segmentation'
    && item.status === 'locked' && !item.invalidatedByScopeRevisionId);
  if (!registered || !isDeepStrictEqual(registered, artifact)) throw new Error('current locked segmentation is required');
  const file = await verifyLockedArtifact(root, registered);
  const payload = await readJson(file.path);
  if (!Array.isArray(payload.segments) || payload.segments.some(segment => segment.status !== 'locked')) {
    throw new Error('locked inner segments are required');
  }
  await validateReviewedStoryIds(root, state, payload.segments, payload.storyPlanBinding);
  const story = state.artifacts.find(item => item.id === payload.storyPlanBinding.storyPlanId);
  proofs.set(payload.segments, { segments: structuredClone(payload.segments),
    story: structuredClone(story), segmentation: structuredClone(registered) });
  return payload.segments;
}

export function hasVerifiedStorySegmentOrder(segments, project = null) {
  const proof = Array.isArray(segments) ? proofs.get(segments) : null;
  if (!proof || !isDeepStrictEqual(proof.segments, segments)) return false;
  if (!project) return true;
  return [proof.story, proof.segmentation].every(expected =>
    isDeepStrictEqual(project.artifacts?.find(item => item.id === expected.id), expected));
}
