import { currentArtifactsOf } from '../domain/current-artifact.js';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { realpath } from 'node:fs/promises';
import { assertArtifact } from '../domain/artifact.js';
import { assertProjectState } from '../domain/project-state.js';
import { readJson, writeJsonAtomic } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { sha256File } from '../storage/checksum.js';
import { verifyLockedArtifact } from './artifact-file-service.js';
import { storyPlanSegmentationFingerprint } from '../domain/story-plan.js';
import { validateSegmentPlan, assertNotCoarseSegmentation } from './segment-service.js';
import { isDeepStrictEqual } from 'node:util';

const SHA256 = /^[a-f0-9]{64}$/;

function validateStoryPlanBinding(value) {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('storyPlanBinding must be an object');
  if (typeof value.storyPlanId !== 'string' || value.storyPlanId.trim() === '') throw new TypeError('storyPlanBinding.storyPlanId must be a non-empty string');
  if (!SHA256.test(value.storyPlanSemanticSha256 ?? '')) throw new TypeError('storyPlanBinding.storyPlanSemanticSha256 must be a lowercase SHA-256');
  return { storyPlanId: value.storyPlanId, storyPlanSemanticSha256: value.storyPlanSemanticSha256 };
}

export function isPathInside(base, candidate, pathApi = { relative, isAbsolute, sep }) {
  const value = pathApi.relative(base, candidate);
  return value !== '..' && !value.startsWith(`..${pathApi.sep}`) && !pathApi.isAbsolute(value);
}

function validateSegments(segments) {
  if (!Array.isArray(segments) || segments.length === 0) throw new Error('segments must be a non-empty array');
  for (const [index, segment] of segments.entries()) {
    if (segment?.id !== `segment-${String(index + 1).padStart(3, '0')}`) throw new Error('each segment requires a sequential canonical segment ID');
    if (!Number.isFinite(segment.duration) || segment.duration <= 0 || segment.duration > 15) throw new Error(`${segment.id} duration must be at most 15 seconds`);
    if (segment.status !== 'awaiting_review') throw new Error(`${segment.id} must enter awaiting_review`);
  }
}

// The ID exception is proven at persistence, never granted by input syntax.
export async function validateReviewedStoryIds(root, state, segments, binding) {
  const current = currentArtifactsOf(state.artifacts.filter(a => a.type === 'story_plan'))
    .filter(a => a.status === 'locked' && !a.invalidatedByScopeRevisionId);
  if (!binding || current.length !== 1 || current[0].id !== binding.storyPlanId) {
    throw new Error('noncanonical segment IDs require the current locked bound Story Plan');
  }
  const file = await verifyLockedArtifact(root, current[0]);
  const plan = await readJson(file.path);
  if (storyPlanSegmentationFingerprint(plan) !== binding.storyPlanSemanticSha256) {
    throw new Error('Story Plan semantic fingerprint mismatch');
  }
  const approved = plan.videoSegments;
  if (!Array.isArray(approved) || !approved.length
    || approved.some(unit => !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(unit?.segmentId ?? ''))
    || new Set(approved.map(unit => unit.segmentId)).size !== approved.length) {
    throw new Error('locked Story Plan requires unique ordered videoSegments');
  }
  if (segments.some(segment => !['locked', 'awaiting_review'].includes(segment.status))) throw new Error('reviewed story segments must be locked or awaiting review');
  const validated = validateSegmentPlan(segments.map(segment => ({ ...segment, status: 'awaiting_review' })), { reviewedStorySegments: approved, reviewedVideoGenerationProfile: plan.finalExecutionDecision?.videoGenerationProfile });
  for (const [index, segment] of validated.entries()) {
    const unit = approved[index];
    if (!Number.isFinite(unit.startSec) || !Number.isFinite(unit.endSec)
      || Math.abs(segment.duration - (unit.endSec - unit.startSec)) > 1e-9
      || segment.startState.sourceStartSec !== unit.startSec
      || segment.endState.sourceEndSec !== unit.endSec
      || (segment.timeRange !== undefined && !isDeepStrictEqual(segment.timeRange, [unit.startSec, unit.endSec]))
      || !isDeepStrictEqual(segment.generationCoverage, unit.generationCoverage)) {
      throw new Error('segment duration, source boundaries and generationCoverage must match locked Story Plan');
    }
    const frames = unit.depthTransport?.sourceFrameRange;
    if (frames && (segment.startState.sourceStartFrame !== frames[0]
      || segment.endState.sourceEndFrameExclusive !== frames[1])) {
      throw new Error('segment source frames must match locked Story Plan');
    }
  }
}

export function persistSegmentation(root, input) {
  assertNotCoarseSegmentation(input?.segments ?? []);
  const retainsReviewedIds = Boolean(input?.storyPlanBinding && input?.segments?.some(s => s.duration > 15)) || Array.isArray(input?.segments) && input.segments.some(
    (segment, index) => segment.id !== `segment-${String(index + 1).padStart(3, '0')}`
  );
  if (!retainsReviewedIds) validateSegments(input?.segments);
  const storyPlanBinding = validateStoryPlanBinding(input?.storyPlanBinding);
  const artifact = assertArtifact({
    id: input.id, type: 'segmentation', revision: input.revision ?? 1,
    status: 'draft', path: input.path
  });
  return withProjectLock(root, async () => {
    const rootPath = resolve(root);
    const output = resolve(rootPath, artifact.path);
    const requestedSegments = join(rootPath, 'segments');
    if (!isPathInside(requestedSegments, output) || output === requestedSegments) {
      throw new Error('segmentation path must stay in the project segments directory');
    }
    const [actualRoot, actualSegments, actualParent] = await Promise.all([
      realpath(rootPath), realpath(requestedSegments), realpath(dirname(output))
    ]);
    if (!isPathInside(actualRoot, actualSegments) || !isPathInside(actualSegments, actualParent)) {
      throw new Error('segmentation path symlink must stay in the project segments directory');
    }
    const statePath = join(rootPath, 'project-state.json');
    const state = assertProjectState(await readJson(statePath));
    if (retainsReviewedIds) {
      if (input.segments.some(segment => segment.status !== 'awaiting_review')) throw new Error('segments must enter awaiting_review');
      await validateReviewedStoryIds(rootPath, state, input.segments, storyPlanBinding);
    }
    if (state.artifacts.some(({ id }) => id === artifact.id)) throw new Error(`artifact already exists: ${artifact.id}`);
    await writeJsonAtomic(output, {
      segments: structuredClone(input.segments),
      ...(storyPlanBinding ? { storyPlanBinding } : {})
    });
    state.artifacts.push({ ...artifact, sha256: await sha256File(output) });
    state.updatedAt = new Date().toISOString();
    await writeJsonAtomic(statePath, state);
    return state.artifacts.at(-1);
  });
}
