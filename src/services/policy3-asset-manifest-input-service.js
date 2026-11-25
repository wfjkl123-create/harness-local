import { isDeepStrictEqual } from 'node:util';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { currentArtifactsOf } from '../domain/current-artifact.js';
import { assertAssetVisualAudit, requireMatchingAssetVisualAudit } from '../domain/asset-visual-audit.js';
import { readJson } from '../storage/json-store.js';
import { canonicalProjectAssetType } from './asset-service.js';
import { verifyLockedArtifact } from './artifact-file-service.js';
import { loadMergedPlanningBundle } from './merged-planning-review-service.js';

function machineReceipt(review) {
  return review?.actor === 'system' || review?.machineReviewed === true || review?.machineEvidence !== undefined;
}

async function legacyImageKind(path, artifact, item) {
  if ([artifact.mediaKind, item.mediaKind].some(kind => kind !== undefined && kind !== 'image')) return false;
  if (artifact.mediaKind === 'image' && item.mediaKind === 'image') return true;
  const file = await open(path, 'r');
  try {
    const header = Buffer.alloc(12);
    const { bytesRead } = await file.read(header, 0, header.length, 0);
    return (bytesRead >= 8 && header.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')))
      || (bytesRead >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff);
  } finally { await file.close(); }
}

// The ordinary policy-3 image bridge retains each real input review. It never
// turns a machine review into human adoption or grants generation permission.
// False leaves the existing human-only and specialized contract paths intact.
export async function verifyPolicy3AssetManifestInputs(root, project, manifest, options = {}) {
  if (project.reviewPolicyVersion !== 3) return false;
  const reviews = await Promise.all((manifest.items ?? []).map(item =>
    readJson(join(root, 'reviews', `${encodeURIComponent(item.lockedByReviewId ?? '')}.json`)).catch(() => null)));
  if (!reviews.some(machineReceipt)) return false;
  for (const [index, review] of reviews.entries()) {
    if (machineReceipt(review) && (review.actor !== 'system' || review.machineReviewed !== true || review.reviewPolicyVersion !== 3)) {
      throw new Error(`asset manifest item ${manifest.items[index].id} lacks an exact human approval or policy 3 system approval`);
    }
  }

  let bundle;
  if (options.allowHistoricalPlanning === true) {
    const storyId = manifest.sourceArtifactIds?.script;
    const matches = (project.artifacts ?? []).filter(a => a.id === storyId && a.type === 'story_plan' && a.status === 'locked');
    if (matches.length !== 1 || manifest.sourceArtifactIds?.shotlist !== storyId) throw new Error('historical manifest requires one exact locked story');
    const story = matches[0];
    const storyFile = await verifyLockedArtifact(root, story);
    const payload = await readJson(storyFile.path);
    const creatives = (project.artifacts ?? []).filter(a => a.id === payload.creativeBriefId && a.type === 'creative_brief' && a.status === 'locked');
    if (payload.id !== story.id || creatives.length !== 1 || payload.creativeBriefSha256 !== creatives[0].sha256) throw new Error('historical manifest creative binding changed');
    bundle = { story, creative: creatives[0] };
  } else bundle = await loadMergedPlanningBundle(root, project);
  const { creative, story } = bundle;
  if (manifest.sourceArtifactIds?.script !== story.id || manifest.sourceArtifactIds?.shotlist !== story.id) {
    throw new Error('policy 3 manifest must bind the current merged planning story');
  }
  const planningBindings = [creative, story].map(({ id, revision, sha256 }) => ({ id, revision, sha256 }));
  for (const artifact of [creative, story]) {
    if (artifact.status !== 'locked') throw new Error('policy 3 manifest requires locked merged planning');
    await verifyLockedArtifact(root, artifact);
    const review = await readJson(join(root, 'reviews', `${encodeURIComponent(artifact.lockedByReviewId)}.json`));
    if (review.actor !== 'human' || review.decision !== 'approved' || review.artifactId !== artifact.id
      || review.artifactSha256 !== artifact.sha256) throw new Error('policy 3 manifest planning must retain exact human approvals');
    if (artifact.id === story.id && (review.reviewPolicyVersion !== 3 || !isDeepStrictEqual(review.planningBindings, planningBindings))) {
      throw new Error('policy 3 manifest requires the exact current merged planning approval');
    }
  }

  const current = new Map(currentArtifactsOf(project.artifacts ?? []).map(artifact => [artifact.id, artifact]));
  if (new Set(manifest.items.map(item => item.id)).size !== manifest.items.length) {
    throw new Error('policy 3 manifest inputs must be unique current assets');
  }
  for (const [index, item] of manifest.items.entries()) {
    const artifact = current.get(item.id);
    const expectedType = item.scope === 'project' ? 'project_asset' : item.scope === 'segment' ? 'segment_asset' : null;
    if (!artifact || !expectedType || artifact.type !== expectedType || artifact.status !== 'locked' || item.status !== 'locked'
      || item.sourceDerivation || artifact.humanVisualExceptionId
      || artifact.generationInputAllowed === false || artifact.excludeFromGeneration === true
      || artifact.revision !== item.revision || artifact.path !== (item.outputPath ?? item.path)
      || artifact.sha256 !== item.sha256 || artifact.lockedByReviewId !== item.lockedByReviewId
      || canonicalProjectAssetType(artifact) !== item.type
      || (expectedType === 'segment_asset' && artifact.segmentId !== manifest.segmentId)) {
      throw new Error(`policy 3 manifest input must match one current locked image without exceptions: ${item.id}`);
    }
    const inputFile = await verifyLockedArtifact(root, artifact);
    if (!await legacyImageKind(inputFile.path, artifact, item)) {
      throw new Error(`policy 3 manifest requires an image kind or verified legacy PNG/JPEG signature: ${item.id}`);
    }
    const review = reviews[index];
    if (!review || review.decision !== 'approved' || review.artifactId !== artifact.id || review.artifactSha256 !== artifact.sha256) {
      throw new Error(`policy 3 manifest input review binding changed: ${item.id}`);
    }
    if (review.actor === 'human' && !machineReceipt(review)) continue;
    if (review.actor !== 'system' || review.machineReviewed !== true || review.reviewPolicyVersion !== 3) {
      throw new Error(`policy 3 manifest requires the real policy 3 system review: ${item.id}`);
    }

    const audit = requireMatchingAssetVisualAudit(project, artifact);
    if (audit.exception || !current.has(audit.id) || audit.decision !== 'PASS'
      || audit.inspectionMode !== 'multimodal_pixels' || audit.inspectorContextMode !== 'clean_zero_context'
      || review.machineEvidence?.assetSha256 !== artifact.sha256
      || review.machineEvidence?.visualAuditId !== audit.id || review.machineEvidence?.visualAuditSha256 !== audit.sha256) {
      throw new Error(`policy 3 manifest requires current independent exact pixel PASS: ${item.id}`);
    }
    const file = await verifyLockedArtifact(root, audit);
    const payload = assertAssetVisualAudit(await readJson(file.path), { state: project });
    for (const key of ['id', 'assetId', 'assetType', 'assetRevision', 'assetSha256', 'decision', 'inspectionMode',
      'inspectorContextMode', 'inspectorTaskId', 'observedIdentityCount', 'blockerCount']) {
      if (payload[key] !== audit[key]) throw new Error(`policy 3 manifest pixel audit payload ${key} mismatch: ${item.id}`);
    }
    if (payload.checks.some(check => check.result === 'FAIL')
      || (audit.checkIds !== undefined && !isDeepStrictEqual(payload.checks.filter(check => check.result === 'PASS').map(check => check.id), audit.checkIds))
      || (audit.failedCheckIds !== undefined && !isDeepStrictEqual(payload.checks.filter(check => check.result === 'FAIL').map(check => check.id), audit.failedCheckIds))) {
      throw new Error(`policy 3 manifest pixel audit checks do not match PASS: ${item.id}`);
    }
  }
  return true;
}
