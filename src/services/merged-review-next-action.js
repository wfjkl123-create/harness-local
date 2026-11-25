import { usesMergedReview, isAutomaticAsset } from '../domain/merged-review-policy.js';
import { currentArtifactsOf } from '../domain/current-artifact.js';
import { requireMatchingAssetVisualAudit } from '../domain/asset-visual-audit.js';
import { verifyArtifactFile, verifyLockedArtifact } from './artifact-file-service.js';
import { loadMergedPlanningBundle } from './merged-planning-review-service.js';
import { readJson } from '../storage/json-store.js';
import { isAssetAnchoredReferenceWorkflow } from '../domain/reference-workflow.js';
import { workflowProfileIdOf } from '../domain/workflow-profile.js';

// Asset IDs bound by the current locked segmentation, followed forward through
// each active successor so a replacement asset counts as the same binding.
// Returns null when no locked segmentation exists yet.
async function lockedSegmentationAssetIds(root, state, artifacts) {
  const all = state.artifacts ?? artifacts;
  const segmentation = currentArtifactsOf(all)
    .find(item => item.type === 'segmentation' && item.status === 'locked');
  if (!segmentation) return null;
  const payload = await readJson((await verifyLockedArtifact(root, segmentation)).path);
  const ids = new Set();
  for (const segment of payload.segments ?? []) {
    for (const start of [...(segment.projectAssetIds ?? []), ...(segment.segmentAssetRequirements ?? [])]) {
      let current = start;
      while (current && !ids.has(current)) {
        ids.add(current);
        current = all.find(item => item.supersedesArtifactId === current
          && typeof item.invalidatedByScopeRevisionId !== 'string')?.id;
      }
    }
  }
  return ids;
}

export async function mergedReviewNextAction(root, state, artifacts) {
  if (!usesMergedReview(state) || state.routeDecision?.executionClass === 'mechanical_asset_prompt') return null;
  const creative = artifacts.find(item => item.type === 'creative_brief');
  const story = artifacts.find(item => item.type === 'story_plan');
  if (!creative) return null;
  if (creative.status !== 'locked' || !story || story.status !== 'locked') {
    if (!story && state.routeDecision?.referenceRoleStatus === 'authority' && workflowProfileIdOf(state) !== 'simple_remake') {
      const inspected = await verifyArtifactFile(root, creative);
      const brief = await readJson(inspected.path);
      if (!isAssetAnchoredReferenceWorkflow(brief.creativeDecision?.referenceWorkflow, brief.creativeDecision)) {
        const missing = state.routeDecision.sourceVideoIds.filter(sourceVideoId => !artifacts.some(item => item.type === 'source_fact_analysis'
          && item.status === 'locked' && item.sourceVideoId === sourceVideoId));
        if (missing.length) return { blocked: false, actions: [{ id: 'prepare_source_fact_analysis', sourceVideoIds: missing, creativeBriefId: creative.id }] };
      }
    }
    if (!story) return { blocked: false, actions: [{ id: 'prepare_story_plan', creativeBriefId: creative.id,
      reason: '从当前创意草稿编写故事与镜头，两份内容在立项时合并审核，不先停在门1' }] };
    try {
      await loadMergedPlanningBundle(root, state, story.id);
    } catch (error) {
      if (/comparator/i.test(error.message)) return { blocked: false, actions: [{ id: 'run_source_comparator_audit', storyPlanId: story.id, reason: error.message }] };
      return { blocked: true, actions: [{ id: 'repair_planning_bundle', reason: error.message,
        creativeBriefId: creative.id, storyPlanId: story.id }] };
    }
    const pending = [creative, story].filter(item => item.status !== 'locked');
    const submitted = pending.every(item => item.status === 'awaiting_review');
    return { blocked: false, actions: [{ id: submitted ? 'human_review' : 'submit_planning_review',
      checkpoint: 'checkpoint_planning', artifactIds: [creative.id, story.id],
      reason: '创意方向、完整剧本与镜头计划在同一立项审核中一次确认' }] };
  }
  const failedAuditOf = asset => artifacts.find(item => item.type === 'asset_visual_audit' && item.assetId === asset.id
    && item.assetSha256 === asset.sha256 && item.assetRevision === asset.revision && item.decision === 'FAIL');
  // Once a locked segmentation names the assets the cut actually binds, a
  // failed or rejected asset outside that set is retained failure evidence
  // only.  It no longer blocks production, and it never becomes usable input.
  const referenced = await lockedSegmentationAssetIds(root, state, artifacts);
  const retired = item => referenced !== null && !referenced.has(item.id)
    && (Boolean(failedAuditOf(item)) || ['rejected', 'blocked'].includes(item.status));
  const asset = artifacts.find(item => isAutomaticAsset(item.type) && item.status !== 'locked' && !retired(item));
  if (!asset) return null;
  const failedAudit = failedAuditOf(asset);
  if (failedAudit) return { blocked: true, actions: [{ id: 'rework_asset', artifactId: asset.id, visualAuditId: failedAudit.id,
    reason: '当前精确版本审查FAIL，回修对应资产，不转人工批准或自动付费重试' }] };
  if (['rejected', 'blocked'].includes(asset.status)) return { blocked: true, actions: [{ id: 'rework_asset', artifactId: asset.id,
    reason: '资产未通过，修复并生成新证据；不转人工审核，不自动付费重试' }] };
  try {
    await verifyArtifactFile(root, asset);
    const audit = requireMatchingAssetVisualAudit(state, asset);
    if (audit.exception) throw new Error('automatic audit requires PASS');
    await verifyLockedArtifact(root, audit);
    return { blocked: false, actions: [{ id: 'auto_review_asset', artifactId: asset.id, visualAuditId: audit.id }] };
  } catch (error) {
    return { blocked: false, actions: [{ id: 'run_asset_visual_audit', artifactId: asset.id, reason: error.message }] };
  }
}
