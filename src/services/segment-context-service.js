import { assertProjectState } from '../domain/project-state.js';
import { readJson } from '../storage/json-store.js';
import { readScopedJson, MAX_CONTEXT_STATE_BYTES } from './context-evidence-service.js';
import { currentLockedSegmentVideos } from './current-segment-video-service.js';
import { resolveCurrentArtifacts } from '../domain/current-artifact.js';
import { verifyLockedArtifact } from './artifact-file-service.js';

export function assertContextSegmentId(segmentId) {
  if (typeof segmentId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,191}$/.test(segmentId)) {
    throw new TypeError('segmentId must be a safe identifier');
  }
  return segmentId;
}

export function contextProjectInfo(state) {
  return Object.fromEntries([
    'projectId', 'phase', 'activeSegmentId', 'executionMode', 'blockedReason', 'updatedAt',
    'workflowVersion', 'workflowProfile', 'routeDecision', 'directionRevision',
    'remakeControlSelection', 'assetSelection', 'promptAuditPolicy'
  ].map(key => [key, state[key] ?? null]));
}

export function contextArtifactReference(a) {
  return {
    id: a.id, type: a.type, revision: a.revision, status: a.status, path: a.path,
    sha256: a.sha256 ?? null, segmentId: a.segmentId ?? null,
    lockedByReviewId: a.lockedByReviewId ?? null,
    evidenceLevel: 'registry_reference_only'
  };
}

/**
 * Build a minimal context bundle for working on a single segment.
 * Returns only what a sub-agent needs: project-level info, this segment's
 * artifacts, and the previous segment's summary card (for continuity).
 *
 * This replaces reading the full 222KB project-state.json when a sub-agent
 * only needs ~4KB of relevant data.
 */
export async function getSegmentContext(root, segmentId) {
  assertContextSegmentId(segmentId);
  const state = assertProjectState((await readScopedJson(root, 'project-state.json', { maxBytes: MAX_CONTEXT_STATE_BYTES })).value);
  const { current, supersededIds } = resolveCurrentArtifacts(state.artifacts);

  // Project-level info (always needed)
  const projectInfo = contextProjectInfo(state);

  // Project-level artifacts (shared across segments: project_asset, quality_rubric, etc.)
  const projectArtifacts = current
    .filter(a => !a.segmentId)
    .map(contextArtifactReference);

  // This segment's artifacts (full detail)
  const segmentArtifacts = current
    .filter(a => a.segmentId === segmentId)
    .map(contextArtifactReference);

  // Previous segment summary (for continuity handoff)
  const segments = await loadSegmentOrder(root, current);
  const segIndex = segments.findIndex(s => s === segmentId);
  if (segments.length > 0 && segIndex === -1) throw new Error(`segmentId ${segmentId} is not in current locked segmentation`);
  let previousSummary = null;
  const issues = [];
  if (segIndex > 0) {
    const previousId = assertContextSegmentId(segments[segIndex - 1]);
    const summary = (await readScopedJson(root, `segments/${previousId}-summary.json`, { optional: true }))?.value ?? null;
    if (summary) {
      const eligibleVideos = await currentLockedSegmentVideos(root, state, previousId);
      const video = eligibleVideos.find(a => a.id === summary.videoArtifactId && a.type === 'video_segment'
        && a.segmentId === previousId && a.status === 'locked' && a.revision === summary.videoRevision
        && a.sha256 === summary.videoSha256 && a.path === summary.videoPath);
      if (video && summary.segmentId === previousId) {
        await verifyLockedArtifact(root, video);
        // A cached summary is never approval or an identity anchor. Only return its
        // verified video reference; stale prompt/handoff claims must not propagate.
        previousSummary = {
          segmentId: previousId, videoArtifactId: video.id, videoRevision: video.revision,
          videoSha256: video.sha256, videoPath: video.path,
          evidenceLevel: 'locked_video_bytes_and_review_verified',
          use: 'continuity_observation_only', provesFinalDelivery: false
        };
      } else issues.push({ code: 'stale_previous_segment_summary', segmentId: previousId });
    }
  }

  return {
    project: projectInfo,
    projectArtifacts,
    segment: { segmentId, artifacts: segmentArtifacts },
    previousSegmentSummary: previousSummary,
    excludedHistoricalArtifactCount: supersededIds.length,
    issues
  };
}

async function loadSegmentOrder(root, current) {
  const segArtifact = current
    .filter(a => a.type === 'segmentation' && a.status === 'locked')
    .sort((a, b) => b.revision - a.revision)[0];
  if (!segArtifact) return [];
  const inspected = await verifyLockedArtifact(root, segArtifact);
  const canonical = await readJson(inspected.path);
  if (!Array.isArray(canonical?.segments)) throw new Error('current segmentation must contain segments');
  return canonical.segments.map(s => assertContextSegmentId(s.id));
}
