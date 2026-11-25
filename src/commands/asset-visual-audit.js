import { POSTPRODUCTION_TEXT_PROFILE, samePostproductionText } from '../domain/postproduction-text-layer.js';
import { verifyPostproductionTextLayer } from '../services/postproduction-text-layer-service.js';
import { SOURCE_FACE_CROP_PROFILE, sameSourceFaceCrop } from '../domain/source-face-crop.js';
import { verifySourceFaceCrop } from '../services/source-face-crop-service.js';
import { loadVerifiedCapabilityManifest } from '../services/director-route-service.js';
import { verifyArtifactFile, verifyLockedArtifact } from '../services/artifact-file-service.js';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { readJson } from '../storage/json-store.js';
import { assertAssetVisualAudit, sameSourcePreservation } from '../domain/asset-visual-audit.js';
import { registerArtifact } from '../services/intake-service.js';
import { option } from './args.js';
import { autoLockArtifact } from '../services/review-service.js';
import { readJson as readProjectJson } from '../storage/json-store.js';
import { join } from 'node:path';
import { hasPreciseVerifiedDirectorRoute } from '../domain/director-route-state.js';
import { usesMergedReview, isAutomaticAsset } from '../domain/merged-review-policy.js';

function outside(root, candidate) {
  const value = relative(root, candidate);
  return value === '..' || value.startsWith(`..${sep}`) || isAbsolute(value);
}

export async function runAssetVisualAudit(args) {
  const root = resolve(option(args, 'project'));
  const input = resolve(option(args, 'input'));
  if (outside(root, input)) throw new Error('asset visual audit input must stay inside project root');
  const inputAudit = await readJson(input);
  const auditState = await readProjectJson(join(root, 'project-state.json'));
  const targetAsset = auditState.artifacts.find(item => item.id === inputAudit.assetId);
  if (targetAsset?.mediaKind === 'audio') inputAudit.mediaKind = 'audio';
  let capabilityManifest;
  if (inputAudit.sourcePreservation) {
    capabilityManifest = (await loadVerifiedCapabilityManifest(root, auditState, { segmentId: inputAudit.segmentId }))?.manifest;
    for (const id of [inputAudit.sourcePreservation.referenceVideoId, inputAudit.sourcePreservation.storyPlanId, inputAudit.assetId]) {
      const bound = auditState.artifacts.find(item => item.id === id);
      if (!bound) throw new Error(`source preservation binding is missing: ${id}`);
      // The asset is not yet locked at audit time; its SHA is checked below.
      if (id !== inputAudit.assetId) await verifyLockedArtifact(root, bound);
      else await verifyArtifactFile(root, bound);
    }
    const asset = auditState.artifacts.find(item => item.id === inputAudit.assetId);
    if (asset.sha256 !== inputAudit.assetSha256 || asset.revision !== inputAudit.assetRevision
      || asset.mediaKind !== inputAudit.mediaKind || asset.segmentId !== inputAudit.segmentId
      || !sameSourcePreservation(asset.sourcePreservation, inputAudit.sourcePreservation)) {
      throw new Error('source preservation audit must match registered asset provenance');
    }
  }
  let postproductionTextProof;
  if (inputAudit.assetType === POSTPRODUCTION_TEXT_PROFILE) {
    const asset = auditState.artifacts.find(a => a.id === inputAudit.assetId);
    if (!asset || asset.revision !== inputAudit.assetRevision || asset.sha256 !== inputAudit.assetSha256
      || !samePostproductionText(asset.postproductionText, inputAudit.postproductionText)) {
      throw new Error('postproduction text audit must match registered asset');
    }
    postproductionTextProof = await verifyPostproductionTextLayer(root, auditState, asset);
  }
  let sourceFaceCropProof;
  if (inputAudit.assetType === SOURCE_FACE_CROP_PROFILE) {
    const asset = auditState.artifacts.find(a => a.id === inputAudit.assetId);
    if (!asset || asset.revision !== inputAudit.assetRevision || asset.sha256 !== inputAudit.assetSha256
      || asset.characterId !== inputAudit.characterId || !sameSourceFaceCrop(asset.sourceFaceCrop, inputAudit.sourceFaceCrop)) {
      throw new Error('source face crop audit must match registered asset provenance');
    }
    sourceFaceCropProof = await verifySourceFaceCrop(root, auditState, asset);
  }
  const audit = assertAssetVisualAudit(inputAudit, { state: auditState, capabilityManifest, sourceFaceCropProof, postproductionTextProof });
  const artifact = await registerArtifact(root, {
    id: audit.id,
    type: 'asset_visual_audit',
    revision: audit.assetRevision,
    status: 'draft',
    path: relative(root, input).split(sep).join('/'),
    assetId: audit.assetId,
    assetType: audit.assetType,
    assetRevision: audit.assetRevision,
    assetSha256: audit.assetSha256,
    decision: audit.decision,
    inspectionMode: audit.inspectionMode,
    inspectorContextMode: audit.inspectorContextMode,
    inspectorTaskId: audit.inspectorTaskId,
    ...(targetAsset?.mediaKind === 'audio' ? { mediaKind: 'audio' } : {}),
    ...(audit.characterMedium ? { characterMedium: audit.characterMedium } : {}),
    ...(audit.sourcePreservation ? { mediaKind: audit.mediaKind, segmentId: audit.segmentId,
      sourcePreservation: structuredClone(audit.sourcePreservation) } : {}),
    ...(sourceFaceCropProof ? { mediaKind: 'image', characterId: audit.characterId, segmentId: audit.sourceFaceCrop.segmentId,
      sourceFaceCrop: structuredClone(audit.sourceFaceCrop), sourceFaceCropVerified: true } : {}),
    ...(postproductionTextProof ? { mediaKind: 'svg', generationInputAllowed: false,
      postproductionText: structuredClone(audit.postproductionText), postproductionTextVerified: true } : {}),
    observedIdentityCount: audit.observedIdentityCount,
    blockerCount: audit.blockerCount,
    checkIds: audit.checks.filter(check => check.result === 'PASS').map(check => check.id),
    failedCheckIds: audit.checks.filter(check => check.result === 'FAIL').map(check => check.id)
  });
  const state = await readProjectJson(join(root, 'project-state.json'));
  if (audit.decision === 'PASS' && (hasPreciseVerifiedDirectorRoute(state) || usesMergedReview(state))) {
    const review = await autoLockArtifact(root, artifact.id, 'auto-locked: clean-zero-context multimodal pixel audit passed for the exact asset revision and SHA');
    const refreshed = await readProjectJson(join(root, 'project-state.json'));
    const auditedAsset = refreshed.artifacts.find(candidate => candidate.id === audit.assetId
      && (candidate.type === 'storyboard_panel' || usesMergedReview(refreshed) && isAutomaticAsset(candidate.type))
      && (candidate.assetType ?? candidate.type) === audit.assetType
      && candidate.revision === audit.assetRevision
      && candidate.sha256 === audit.assetSha256
      && (!candidate.visualAuditId || candidate.visualAuditId === audit.id));
    // Atomic storyboard intermediates and panel-only support controls never
    // wait for a separate human click. Both remain internal and are excluded
    // from the canonical Gate 4 media manifest; the canonical sheet remains
    // the only storyboard asset presented at Gate 3.
    const assetReview = auditedAsset
      ? await autoLockArtifact(root, auditedAsset.id, 'auto-locked: exact atomic storyboard panel has a locked clean-zero-context multimodal pixel PASS')
      : null;
    return {
      artifact: { ...artifact, status: 'locked', lockedByReviewId: review.id },
      review,
      ...(assetReview ? { auditedStoryboardPanelReview: assetReview } : {})
    };
  }
  return { artifact, review: null };
}
