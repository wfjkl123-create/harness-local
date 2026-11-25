import { join } from 'node:path';
import { currentArtifactsOf } from '../domain/current-artifact.js';
import { assertArtifact } from '../domain/artifact.js';
import { requireMatchingAssetVisualAudit } from '../domain/asset-visual-audit.js';
import { readJson } from '../storage/json-store.js';
import { verifyArtifactFile, verifyLockedArtifact } from './artifact-file-service.js';

// This is intra-batch image-generation evidence, never Gate 3 approval or video media.
export async function validateImageGenerationIntermediate(root, state, intermediate) {
  assertArtifact(intermediate);
  if (intermediate.type !== 'image_generation_intermediate') throw new Error('expected image generation intermediate');
  const current = currentArtifactsOf(state.artifacts).filter(a => !a.invalidatedByScopeRevisionId);
  if (!current.some(a => a.id === intermediate.id)) throw new Error('image generation intermediate must be current');
  const parent = current.find(a => a.id === intermediate.parentAssetId);
  if (!parent || !['project_asset', 'segment_asset'].includes(parent.type)
    || !['draft', 'awaiting_review', 'rework', 'locked'].includes(parent.status)
    || parent.mediaKind !== 'image' || parent.path !== intermediate.path || parent.sha256 !== intermediate.sha256
    || parent.revision !== intermediate.parentAssetRevision || parent.assetType !== intermediate.assetType) {
    throw new Error('image generation intermediate parent image binding is stale or invalid');
  }
  await verifyArtifactFile(root, parent);
  await verifyArtifactFile(root, intermediate);
  const audit = current.find(a => a.id === intermediate.sourceVisualAuditId);
  if (!audit || (parent.visualAuditId !== undefined && audit.id !== parent.visualAuditId) || audit.decision !== 'PASS') throw new Error('image generation intermediate requires exact current parent PASS audit');
  const matched = requireMatchingAssetVisualAudit({ ...state, artifacts: current }, parent);
  if (matched.id !== audit.id) throw new Error('image generation intermediate audit does not match parent');
  await verifyLockedArtifact(root, audit);
  const stories = current.filter(a => a.type === 'story_plan' && a.status === 'locked');
  if (stories.length !== 1 || stories[0].id !== intermediate.storyPlanId || stories[0].sha256 !== intermediate.storyPlanSha256) {
    throw new Error('image generation intermediate requires exact current locked Story Plan');
  }
  const story = stories[0];
  await verifyLockedArtifact(root, story);
  const review = await readJson(join(root, 'reviews', `${encodeURIComponent(story.lockedByReviewId)}.json`));
  if (review.actor !== 'human') throw new Error('image generation intermediate Story Plan requires human Gate 2 approval');
  return { parentAssetId: parent.id, sourceVisualAuditId: audit.id, storyPlanId: story.id };
}
