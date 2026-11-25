import { loadTwoAgeInputContract } from './two-age-input-contract-service.js';
import { verifyMultiStateManifest } from './multi-state-character-input-contract-service.js';
import { CANONICAL_TARGET_PROJECT, verifyImportedCanonical } from './reviewed-canonical-import-service.js';
import { assertLockedAssetInputs, assertBodyStateManifestRoles, assertNarrowCharacterManifestRoles } from './asset-service.js';
import { requireMatchingAssetVisualAudit } from '../domain/asset-visual-audit.js';
import { verifySourceSegmentAssetReuse, isVerifiedSourceSegmentAssetReuse } from './source-segment-asset-reuse-service.js';
import { verifySourceDerivative, sourceDerivativeManifestItem } from './source-derivative-service.js';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { currentArtifactsOf } from '../domain/current-artifact.js';
import { readJson } from '../storage/json-store.js';
import { inspectArtifactFile, verifyLockedArtifact } from './artifact-file-service.js';
import { canonicalProjectAssetType, isIdentityStoryStateImage, wardrobeHairException, wardrobeHairManifestAuthority } from './asset-service.js';
import { workflowProfileIdOf } from '../domain/workflow-profile.js';
import { verifyFirstFrameStateManifest } from './first-frame-state-binding-service.js';
import { applyAssetResponsibilityBindings } from './asset-responsibility-binding-service.js';
import { verifyPairedFirstFrameManifest } from './paired-first-frame-input-contract-service.js';
import { verifyPolicy3AssetManifestInputs } from './policy3-asset-manifest-input-service.js';

function itemPath(item) {
  return item.outputPath ?? item.path;
}

async function isCheckpointAssetsBridge(root, review, manifest, project, options = {}) {
  if (review?.actor !== 'system' || review?.machineReviewed !== true || review?.delegatedByCheckpoint !== 'checkpoint_assets') {
    return false;
  }
  const expectedReviewIds = [...new Set((manifest.items ?? []).map(item => item.lockedByReviewId))].sort();
  const suppliedReviewIds = Array.isArray(review.sourceAssetReviewIds)
    ? [...new Set(review.sourceAssetReviewIds)].sort()
    : [];
  if (expectedReviewIds.length === 0 || JSON.stringify(suppliedReviewIds) !== JSON.stringify(expectedReviewIds)) return false;
  if (manifest.pairedFirstFrameInputContract) {
    if (project.reviewPolicyVersion !== 3) return false;
    await verifyPairedFirstFrameManifest(root, project, manifest);
    for (const item of manifest.items ?? []) {
      const artifact = currentArtifactsOf(project.artifacts ?? []).find(candidate => candidate.id === item.id);
      if (!artifact || artifact.status !== 'locked' || artifact.revision !== item.revision
        || artifact.sha256 !== item.sha256 || artifact.lockedByReviewId !== item.lockedByReviewId) return false;
      await verifyLockedArtifact(root, artifact);
      const inputReview = await readJson(join(root, 'reviews', `${encodeURIComponent(item.lockedByReviewId ?? '')}.json`)).catch(() => null);
      const acceptedInputActor = inputReview?.actor === 'human'
        || (inputReview?.actor === 'system' && inputReview.machineReviewed === true && inputReview.reviewPolicyVersion === 3);
      if (!acceptedInputActor || inputReview.decision !== 'approved'
        || inputReview.artifactId !== item.id || inputReview.artifactSha256 !== item.sha256) return false;
    }
    return true;
  }
  if (await verifyPolicy3AssetManifestInputs(root, project, manifest, options)) return true;
  const reuseStory = (project.artifacts ?? []).filter(a => a.type === 'story_plan' && a.status === 'locked' && !a.invalidatedByScopeRevisionId).sort((a,b) => b.revision-a.revision)[0];
  if (reuseStory) await verifySourceSegmentAssetReuse(root, project, reuseStory, await readJson(join(root, reuseStory.path)));
  for (const item of manifest.items ?? []) {
    if (manifest.multiStateInputContract && item.id === 'identity-young-front') {
      const canonical = project.artifacts.find(a => a.id === item.id);
      if (!canonical) return false;
      await verifyImportedCanonical(root, canonical);
      continue;
    }
    if (item.sourceDerivation) {
      const a = project.artifacts.find(x => x.id === item.id);
      if (!a || JSON.stringify(sourceDerivativeManifestItem(a)) !== JSON.stringify(item)) return false;
      await verifySourceDerivative(root, project, a);
      continue;
    }
    const inputReview = await readJson(join(root, 'reviews', `${encodeURIComponent(item.lockedByReviewId ?? '')}.json`)).catch(() => null);
    if (!inputReview || inputReview.actor !== 'human' || inputReview.decision !== 'approved'
      || inputReview.artifactId !== item.id || inputReview.artifactSha256 !== item.sha256) {
      return false;
    }
  }
  return true;
}

export async function verifyAssetManifestEvidence(root, project, manifest, recordedPath, options = {}) {
  assertBodyStateManifestRoles(manifest);
  assertNarrowCharacterManifestRoles(manifest);
  if (manifest.pairedFirstFrameInputContract) await verifyPairedFirstFrameManifest(root, project, manifest);
  if (project.projectId === CANONICAL_TARGET_PROJECT && !manifest.multiStateInputContract) {
    throw new Error('this four-image character scope requires its multi-state manifest contract');
  }
  if (manifest.multiStateInputContract) await verifyMultiStateManifest(root, project, manifest);
  if (manifest.twoAgeInputContract) {
    assertLockedAssetInputs(manifest);
    const story = currentArtifactsOf(project.artifacts ?? []).find(a => a.id === manifest.storyPlanBinding?.id && a.type === 'story_plan' && a.status === 'locked');
    if (!story) throw new Error('two-age locked story missing');
    const actual = await loadTwoAgeInputContract(root, project, story, manifest.segmentId);
    if (JSON.stringify(actual) !== JSON.stringify(manifest.twoAgeInputContract)) throw new Error('two-age contract evidence changed');
  }
  const manifestFile = await inspectArtifactFile(root, recordedPath);
  const review = await readJson(join(root, 'reviews', `${encodeURIComponent(manifest.lockedByReviewId ?? '')}.json`)).catch(() => null);
  const acceptedActor = review?.actor === 'human'
    || (workflowProfileIdOf(project) === 'simple_remake'
      && review?.actor === 'system' && review?.machineReviewed === true && review?.delegatedByProfile === 'simple_remake')
    || await isCheckpointAssetsBridge(root, review, manifest, project, options);
  if (!review || review.artifactKind !== 'asset_manifest' || review.artifactId !== manifest.id
    || review.segmentId !== manifest.segmentId || !acceptedActor || review.decision !== 'approved'
    || review.manifestSha256 !== manifestFile.sha256) {
    throw new Error('asset manifest human review checksum binding does not match');
  }
  if (manifest.multiStateInputContract || manifest.pairedFirstFrameInputContract) return { manifestSha256: manifestFile.sha256, reviewId: review.id };
  for (const item of manifest.items ?? []) {
    if (item.sourceDerivation) {
      const a = project.artifacts.find(x => x.id === item.id);
      if (!a || JSON.stringify(sourceDerivativeManifestItem(a)) !== JSON.stringify(item)) throw new Error('source derivative manifest item mismatch');
      await verifySourceDerivative(root, project, a);
      continue;
    }
    const expectedType = item.scope === 'project' ? 'project_asset' : item.scope === 'segment' ? 'segment_asset' : null;
    const storyStateImage = item.scope === 'project' && item.sourceArtifactType === 'character_story_state';
    const matches = (project.artifacts ?? []).filter(artifact => artifact.id === item.id
      && (storyStateImage ? isIdentityStoryStateImage(artifact) : artifact.type === expectedType));
    if (matches.length !== 1) throw new Error(`asset manifest item ${item.id ?? ''} must map to exactly one project-state artifact`);
    const artifact = matches[0];
    if (['character_body_state_single_view', 'character_front_wardrobe_no_head_v1', 'character_full_body_back_v1'].includes(item.type)) {
      const audit = requireMatchingAssetVisualAudit(project, artifact);
      if (audit.decision !== 'PASS' || item.visualAuditId !== audit.id || item.characterId !== artifact.characterId
        || item.mediaKind !== artifact.mediaKind || item.visualContractVersion !== artifact.visualContractVersion) {
        throw new Error(`body-state manifest exact visual audit binding mismatch for ${item.id}`);
      }
      await verifyLockedArtifact(root, audit);
      const payload = await readJson(join(root, audit.path));
      for (const key of ['assetId', 'assetType', 'assetRevision', 'assetSha256', 'decision', 'inspectionMode', 'inspectorContextMode', 'inspectorTaskId', 'observedIdentityCount', 'blockerCount']) {
        if (payload[key] !== audit[key]) throw new Error(`body-state visual audit payload ${key} mismatch for ${item.id}`);
      }
    }
    const wardrobeException = wardrobeHairException(project, artifact);
    let runtimeType = canonicalProjectAssetType(artifact);
    if (wardrobeException) {
      const expected = wardrobeHairManifestAuthority(artifact, wardrobeException);
      for (const key of ['type', 'sourceAssetType', 'authorityScope', 'humanVisualExceptionBinding', 'responsibility']) {
        if (JSON.stringify(item[key]) !== JSON.stringify(expected[key])) throw new Error(`wardrobe/hair exception manifest ${key} mismatch for ${item.id}`);
      }
      if (!Array.isArray(item.mustNotControl) || expected.mustNotControl.some(role => !item.mustNotControl.includes(role))) {
        throw new Error(`wardrobe/hair exception manifest authority is not narrowed for ${item.id}`);
      }
      await verifyLockedArtifact(root, wardrobeException);
      const exceptionPayload = await readJson(join(root, wardrobeException.path));
      for (const key of ['assetId', 'assetRevision', 'assetSha256', 'visualAuditId', 'acceptedFailedCheckIds', 'authorityScope']) {
        if (JSON.stringify(exceptionPayload[key]) !== JSON.stringify(wardrobeException[key])) throw new Error(`wardrobe/hair exception approved payload ${key} mismatch`);
      }
      const exceptionReview = await readJson(join(root, 'reviews', `${encodeURIComponent(wardrobeException.lockedByReviewId)}.json`));
      if (exceptionReview.actor !== 'human') throw new Error('wardrobe/hair exception requires exact human approval');
      const audit = project.artifacts.find(a => a.id === wardrobeException.visualAuditId);
      await verifyLockedArtifact(root, audit);
      const auditPayload = await readJson(join(root, audit.path));
      const failed = (auditPayload.checks ?? []).filter(check => check.result === 'FAIL').map(check => check.id);
      if (item.visualAuditId !== audit.id || auditPayload.assetId !== artifact.id || auditPayload.assetSha256 !== artifact.sha256
        || auditPayload.assetRevision !== artifact.revision || auditPayload.decision !== 'FAIL' || auditPayload.blockerCount !== 1
        || JSON.stringify(failed) !== JSON.stringify(['front_full_body'])) {
        throw new Error(`wardrobe/hair exception pixel evidence mismatch for ${item.id}`);
      }
      runtimeType = expected.type;
    } else if (item.authorityScope === 'wardrobe_hair_only'
      || (runtimeType === 'character_identity_single_view' && item.type === 'wardrobe_board')) {
      throw new Error(`wardrobe/hair manifest lacks an exact approved exception for ${item.id}`);
    }
    if (item.identityMasterBinding) {
      const b = item.identityMasterBinding;
      const master = currentArtifactsOf(project.artifacts ?? []).find(a => a.id === b.masterArtifactId);
      if (!storyStateImage || item.sourceCharacterId !== artifact.characterId || b.sourceCharacterId !== artifact.characterId
        || b.sourceArtifactId !== artifact.id || b.sourceArtifactRevision !== artifact.revision || b.sourceArtifactSha256 !== artifact.sha256
        || b.characterId !== item.characterId || master?.type !== 'character_acting_master' || master.status !== 'locked'
        || master.revision !== b.masterArtifactRevision || master.sha256 !== b.masterArtifactSha256 || master.characterId !== item.characterId) {
        throw new Error(`identity acting master binding does not match ${item.id}`);
      }
      await verifyLockedArtifact(root, master);
      const payload = await readJson(join(root, master.path));
      if (payload.id !== master.id || payload.characterId !== item.characterId
        || (payload.sourceBindings ?? []).filter(source => source.id === artifact.id && source.revision === artifact.revision && source.sha256 === artifact.sha256).length !== 1) {
        throw new Error(`identity acting master exact source binding is missing for ${item.id}`);
      }
    } else if (item.sourceCharacterId !== undefined) throw new Error('identity source character requires a master binding');
    if (artifact.status !== 'locked' || artifact.revision !== item.revision || runtimeType !== item.type
      || artifact.path !== itemPath(item) || artifact.sha256 !== item.sha256
      || artifact.lockedByReviewId !== item.lockedByReviewId
      || (storyStateImage && (item.mediaKind !== 'image' || (item.identityMasterBinding ? item.sourceCharacterId : item.characterId) !== artifact.characterId))
      || (expectedType === 'segment_asset' && artifact.segmentId !== manifest.segmentId && !isVerifiedSourceSegmentAssetReuse(project, artifact, manifest.segmentId))) {
      throw new Error(`asset manifest item ${item.id} does not match its locked project-state artifact`);
    }
    try {
      const inspected = await verifyLockedArtifact(root, artifact);
      if (storyStateImage) {
        const inputReview = await readJson(join(root, 'reviews', `${encodeURIComponent(artifact.lockedByReviewId)}.json`));
        if (inputReview.actor !== 'human') {
          // Internal story-state images are legitimately auto-locked. Their
          // reuse must descend through the exact source-bound Master to one
          // current human-approved Story, never a fabricated human receipt.
          const b = item.identityMasterBinding;
          const master = b && project.artifacts.find(a => a.id === b.masterArtifactId);
          const payload = master && await readJson(join(root, master.path));
          const current = currentArtifactsOf(project.artifacts ?? []);
          const stories = (payload?.sourceBindings ?? []).map(binding => ({
            binding, artifact: current.find(a => a.id === binding.id && a.type === 'story_plan')
          })).filter(entry => entry.artifact);
          if (inputReview.actor !== 'system' || inputReview.autoLocked !== true || stories.length !== 1) {
            throw new Error('identity story-state image requires exact human-approved story lineage');
          }
          const { artifact: story, binding } = stories[0];
          if (story.status !== 'locked' || story.revision !== binding.revision || story.sha256 !== binding.sha256) {
            throw new Error('identity story-state human story binding is stale');
          }
          await verifyLockedArtifact(root, story);
          const storyReview = await readJson(join(root, 'reviews', `${encodeURIComponent(story.lockedByReviewId)}.json`));
          if (storyReview.actor !== 'human' || storyReview.decision !== 'approved'
            || storyReview.artifactId !== story.id || storyReview.artifactSha256 !== story.sha256) {
            throw new Error('identity story-state image requires exact human story approval');
          }
        }
        const bytes = await readFile(inspected.path);
        const imageBytes = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
          || (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
          || (bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP');
        if (!imageBytes) throw new Error('identity story-state must reference image bytes');
      }
    } catch {
      throw new Error(`artifact review checksum binding does not match for ${item.id}`);
    }
  }
  await verifyFirstFrameStateManifest(root, project, manifest, { allowHistorical: options.allowHistoricalFirstFrame === true });
  if (manifest.responsibilityBindings) {
    const expected = await applyAssetResponsibilityBindings(root, project, manifest, manifest.responsibilityBindings, { allowHistoricalContractAuthority: options.allowHistoricalResponsibilityAuthorities === true });
    if (JSON.stringify(expected.items) !== JSON.stringify(manifest.items)) throw new Error('asset responsibility bindings do not match normalized manifest roles');
  }
  return { manifestSha256: manifestFile.sha256, reviewId: review.id };
}
