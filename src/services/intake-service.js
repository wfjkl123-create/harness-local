import { POSTPRODUCTION_TEXT_PROFILE, samePostproductionText } from '../domain/postproduction-text-layer.js';
import { verifyPostproductionTextLayer } from './postproduction-text-layer-service.js';
import { SOURCE_FACE_CROP_PROFILE, sameSourceFaceCrop } from '../domain/source-face-crop.js';
import { verifySourceFaceCrop } from './source-face-crop-service.js';
import { join } from 'node:path';
import { assertArtifact } from '../domain/artifact.js';
import { assertProjectState } from '../domain/project-state.js';
import { readJson, writeJsonAtomic } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { inspectArtifactFile, verifyArtifactFile, verifyLockedArtifact } from './artifact-file-service.js';
import { assertAssetVisualAudit, assertCharacterBoardDescriptor, sameSourcePreservation } from '../domain/asset-visual-audit.js';

export async function registerArtifact(root, descriptor) {
  if (!descriptor || typeof descriptor !== 'object' || Array.isArray(descriptor)) throw new TypeError('artifact descriptor must be an object');
  if (!['draft', 'rework'].includes(descriptor.status)) throw new Error('new artifacts must enter as draft or rework');
  const inspected = await inspectArtifactFile(root, descriptor.path);
  const artifact = {
    ...structuredClone(descriptor),
    sha256: inspected.sha256
  };
  assertCharacterBoardDescriptor(artifact);
  if (artifact.assetType === POSTPRODUCTION_TEXT_PROFILE) {
    if (artifact.generationInputAllowed === true) throw new Error('postproduction text cannot enter model media');
    artifact.generationInputAllowed = false;
    if (artifact.type !== 'asset_visual_audit') {
      const state = assertProjectState(await readJson(join(root, 'project-state.json')));
      await verifyPostproductionTextLayer(root, state, artifact);
    }
  }
  if (artifact.assetType === SOURCE_FACE_CROP_PROFILE && artifact.type !== 'asset_visual_audit') {
    const state = assertProjectState(await readJson(join(root, 'project-state.json')));
    await verifySourceFaceCrop(root, state, artifact);
  }
  if (artifact.type === 'asset_visual_audit') {
    const inputAudit = await readJson(inspected.path);
    let context;
    if (inputAudit.assetType === POSTPRODUCTION_TEXT_PROFILE) {
      const state = assertProjectState(await readJson(join(root, 'project-state.json')));
      const asset = state.artifacts.find(a => a.id === inputAudit.assetId);
      if (!asset || asset.sha256 !== inputAudit.assetSha256 || asset.revision !== inputAudit.assetRevision
        || !samePostproductionText(asset.postproductionText, inputAudit.postproductionText)
        || !samePostproductionText(artifact.postproductionText, inputAudit.postproductionText) || artifact.postproductionTextVerified !== true) {
        throw new Error('postproduction text audit descriptor does not match its asset');
      }
      context = { state, postproductionTextProof: await verifyPostproductionTextLayer(root, state, asset) };
    }
    if (inputAudit.assetType === SOURCE_FACE_CROP_PROFILE) {
      const state = assertProjectState(await readJson(join(root, 'project-state.json')));
      const asset = state.artifacts.find(a => a.id === inputAudit.assetId);
      if (!asset || asset.revision !== inputAudit.assetRevision || asset.sha256 !== inputAudit.assetSha256
        || asset.characterId !== inputAudit.characterId || !sameSourceFaceCrop(asset.sourceFaceCrop, inputAudit.sourceFaceCrop)
        || !sameSourceFaceCrop(artifact.sourceFaceCrop, inputAudit.sourceFaceCrop) || artifact.sourceFaceCropVerified !== true) {
        throw new Error('source face crop audit descriptor must match actual asset');
      }
      context = { state, sourceFaceCropProof: await verifySourceFaceCrop(root, state, asset) };
    } else if (artifact.sourceFaceCrop) {
      throw new Error('source face crop provenance requires the scoped profile');
    }
    if (inputAudit.sourcePreservation) {
      const state = assertProjectState(await readJson(join(root, 'project-state.json')));
      const { loadVerifiedCapabilityManifest } = await import('./director-route-service.js');
      const capabilityManifest = (await loadVerifiedCapabilityManifest(root, state, { segmentId: inputAudit.segmentId }))?.manifest;
      for (const id of [inputAudit.sourcePreservation.referenceVideoId, inputAudit.sourcePreservation.storyPlanId]) {
        const bound = state.artifacts.find(item => item.id === id);
        if (!bound) throw new Error(`source preservation binding is missing: ${id}`);
        await verifyLockedArtifact(root, bound);
      }
      const asset = state.artifacts.find(item => item.id === inputAudit.assetId);
      if (!asset || asset.sha256 !== inputAudit.assetSha256 || asset.revision !== inputAudit.assetRevision
        || asset.assetType !== inputAudit.assetType || asset.mediaKind !== inputAudit.mediaKind
        || asset.segmentId !== inputAudit.segmentId || !sameSourcePreservation(asset.sourcePreservation, inputAudit.sourcePreservation)) {
        throw new Error('source preservation audit must match registered asset provenance');
      }
      await verifyArtifactFile(root, asset);
      if (artifact.mediaKind !== inputAudit.mediaKind || artifact.segmentId !== inputAudit.segmentId
        || !sameSourcePreservation(artifact.sourcePreservation, inputAudit.sourcePreservation)) {
        throw new Error('source preservation audit descriptor does not match its file');
      }
      context = { state, capabilityManifest };
    } else if (artifact.sourcePreservation) {
      throw new Error('source preservation audit descriptor does not match its file');
    }
    const audit = assertAssetVisualAudit(inputAudit, context);
    for (const field of ['id', 'assetId', 'assetType', 'assetRevision', 'assetSha256', 'decision', 'inspectionMode', 'inspectorContextMode', 'inspectorTaskId', 'observedIdentityCount', 'blockerCount']) {
      if (artifact[field] !== audit[field]) throw new Error(`asset_visual_audit descriptor ${field} does not match its file`);
    }
  }
  assertArtifact(artifact);
  return withProjectLock(root, async () => {
    const statePath = join(root, 'project-state.json');
    const state = assertProjectState(await readJson(statePath));
    if (state.artifacts.some(({ id }) => id === artifact.id)) throw new Error(`artifact already exists: ${artifact.id}`);
    state.artifacts.push(artifact);
    state.updatedAt = new Date().toISOString();
    assertProjectState(state);
    await writeJsonAtomic(statePath, state);
    return artifact;
  });
}
