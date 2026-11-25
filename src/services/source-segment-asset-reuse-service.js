import { isDeepStrictEqual } from 'node:util';
import { join } from 'node:path';
import { readJson } from '../storage/json-store.js';
import { verifyLockedArtifact } from './artifact-file-service.js';
import { requireMatchingAssetVisualAudit } from '../domain/asset-visual-audit.js';

const proofs = new WeakMap();
const current = a => a.status === 'locked' && !a.invalidatedByScopeRevisionId;
async function humanFile(root, artifact) {
  const file = await verifyLockedArtifact(root, artifact);
  const review = await readJson(join(root, 'reviews', `${encodeURIComponent(artifact.lockedByReviewId)}.json`));
  if (review.actor !== 'human') throw new Error('source asset reuse requires exact human review');
  return file;
}
const shotWithoutSegment = ({ segmentId, ...shot }) => shot;

// Proof lives on the actual compilation context, never on caller-supplied flags.
export async function verifySourceSegmentAssetReuse(root, project, storyArtifact, story) {
  proofs.delete(project);
  const declaration = story?.sourceSegmentAssetReuse;
  if (declaration === undefined) return;
  if (declaration.version !== 1 || !Array.isArray(declaration.entries) || declaration.entries.length === 0) throw new Error('invalid sourceSegmentAssetReuse');
  const latest = project.artifacts.filter(a => a.type === 'story_plan' && current(a)).sort((a,b) => b.revision-a.revision);
  if (latest[0]?.id !== storyArtifact.id || latest.filter(a => a.revision === latest[0].revision).length !== 1) throw new Error('reuse requires latest current locked story');
  const targetFile = await humanFile(root, latest[0]);
  if (!isDeepStrictEqual(await readJson(targetFile.path), story)) throw new Error('reuse story payload differs from locked bytes');
  const source = project.artifacts.find(a => a.id === declaration.sourceStoryPlanId && a.type === 'story_plan' && current(a));
  if (!source || source.sha256 !== declaration.sourceStoryPlanSha256 || source.id === storyArtifact.id) throw new Error('reuse source story binding mismatch');
  const sourceStory = await readJson((await humanFile(root, source)).path);
  if (!isDeepStrictEqual(story.sourceFactContract, sourceStory.sourceFactContract) || !isDeepStrictEqual(story.creativeDecision, sourceStory.creativeDecision) || story.creativeBriefId !== sourceStory.creativeBriefId) throw new Error('reuse cannot change source or creative scope');
  for (const id of story.sourceFactContract?.sourceVideoIds ?? []) {
    const video = project.artifacts.find(a => a.id === id && current(a));
    if (!video) throw new Error('reuse requires locked source video');
    await verifyLockedArtifact(root, video);
  }
  if (!story.sourceFactContract?.sourceVideoIds?.length) throw new Error('reuse requires source video authority');
  if (story.directorPlan?.transformMode !== 'local_edit' || story.creativeDecision?.referenceWorkflow?.referenceIntent !== 'source_modification' || story.creativeDecision?.referenceWorkflow?.sourceRole !== 'authority') throw new Error('reuse requires source-authority local edit');
  const grants = [];
  const seen = new Set();
  for (const e of declaration.entries) {
    const asset = project.artifacts.find(a => a.id === e.artifactId && current(a));
    if (!asset || asset.type !== 'segment_asset' || !['character_product_state','depth_video_reference'].includes(asset.assetType) || asset.mediaKind !== (asset.assetType === 'character_product_state' ? 'image' : 'video') || asset.segmentId !== e.sourceSegmentId || asset.revision !== e.artifactRevision || asset.sha256 !== e.artifactSha256 || asset.lockedByReviewId !== e.sourceGate3ReviewId || e.purpose !== 'unchanged_source_shot_reference') throw new Error('reuse asset binding or purpose mismatch');
    if (seen.has(asset.id)) throw new Error('duplicate reused asset');
    seen.add(asset.id);
    const oldSegment = sourceStory.videoSegments.find(s => s.segmentId === e.sourceSegmentId);
    const target = story.videoSegments.find(s => s.segmentId === e.targetSegmentId);
    const range = story.sourceFactContract.sourceRange;
    if (!oldSegment || !target || e.sourceStartSec !== oldSegment.startSec || e.sourceEndSec !== oldSegment.endSec || oldSegment.startSec < target.startSec || oldSegment.endSec > target.endSec || oldSegment.startSec < range.startSec || oldSegment.endSec > range.endSec || e.sourceSegmentId === e.targetSegmentId) throw new Error('reuse source range outside target coverage');
    const oldShots = sourceStory.shotPlanning.shots.filter(s => s.segmentId === e.sourceSegmentId);
    if (!oldShots.length || !isDeepStrictEqual(e.shotIds, oldShots.map(s => s.shotId))) throw new Error('reuse exact source shot coverage required');
    for (const shot of oldShots) {
      const next = story.shotPlanning.shots.find(s => s.shotId === shot.shotId && s.segmentId === e.targetSegmentId);
      if (!next || !isDeepStrictEqual(shotWithoutSegment(next), shotWithoutSegment(shot))) throw new Error('reuse cannot change shot purpose or source facts');
    }
    await humanFile(root, asset);
    const audit = requireMatchingAssetVisualAudit(project, asset);
    if (audit.audit) throw new Error('reuse requires pixel PASS without exception');
    if (audit.invalidatedByScopeRevisionId) throw new Error('reuse audit is invalidated');
    await verifyLockedArtifact(root, audit);
    grants.push({ asset: structuredClone(asset), targetSegmentId: e.targetSegmentId });
  }
  proofs.set(project, { story: structuredClone(latest[0]), payload: structuredClone(story), artifacts: structuredClone(project.artifacts), grants });
}
export function isVerifiedSourceSegmentAssetReuse(project, asset, targetSegmentId) {
  const proof = proofs.get(project);
  return Boolean(proof && isDeepStrictEqual(project.artifacts, proof.artifacts)
    && (!project.verifiedStoryPlanPayload || isDeepStrictEqual(project.verifiedStoryPlanPayload, proof.payload))
    && isDeepStrictEqual(project.artifacts.find(a => a.id === proof.story.id), proof.story)
    && proof.grants.some(g => g.targetSegmentId === targetSegmentId && isDeepStrictEqual(g.asset, asset)));
}

// The CLI adds compilation-only fields by spreading the state. Transfer the
// nonserializable proof only from its original verified object and same state.
export function carryVerifiedSourceSegmentAssetReuse(source, target) {
  const proof = proofs.get(source);
  if (!proof) return;
  if (!isDeepStrictEqual(source.artifacts, proof.artifacts) || !isDeepStrictEqual(target.artifacts, proof.artifacts)
    || (target.verifiedStoryPlanPayload && !isDeepStrictEqual(target.verifiedStoryPlanPayload, proof.payload))) throw new Error('cannot carry source reuse proof across changed state');
  proofs.set(target, proof);
}
