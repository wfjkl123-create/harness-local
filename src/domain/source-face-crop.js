import { currentArtifactsOf } from './current-artifact.js';

export const SOURCE_FACE_CROP_PROFILE = 'character_identity_source_face_crop_v1';
const SHA = /^[a-f0-9]{64}$/;
const fields = ['kind', 'referenceVideoId', 'referenceVideoSha256', 'storyPlanId', 'storyPlanSha256', 'segmentId', 'characterId', 'sourceFrameIndex', 'decodedRgbSha256'];

export function sameSourceFaceCrop(a, b) {
  return Boolean(a && b && fields.every(key => a[key] === b[key])
    && ['x', 'y', 'width', 'height'].every(key => a.cropBounds?.[key] === b.cropBounds?.[key]));
}

export function assertSourceFaceCrop(value, state) {
  if (value.assetType !== SOURCE_FACE_CROP_PROFILE) throw new Error('source face crop requires the scoped profile');
  const p = value.sourceFaceCrop;
  if (value.mediaKind !== 'image' || p?.kind !== 'exact_source_face_crop_v1' || value.sourcePreservation) {
    throw new Error('source face crop requires image provenance, never source-preservation video');
  }
  for (const key of ['referenceVideoId', 'storyPlanId', 'segmentId', 'characterId']) {
    if (typeof p[key] !== 'string' || !p[key].trim()) throw new Error(`source face crop ${key} is required`);
  }
  if (value.characterId !== p.characterId || (value.segmentId !== undefined && value.segmentId !== p.segmentId)) {
    throw new Error('source face crop character/segment binding mismatch');
  }
  for (const key of ['referenceVideoSha256', 'storyPlanSha256', 'decodedRgbSha256']) {
    if (!SHA.test(p[key] ?? '')) throw new Error(`source face crop ${key} is invalid`);
  }
  if (!Number.isInteger(p.sourceFrameIndex) || p.sourceFrameIndex < 0) throw new Error('source face crop frame is invalid');
  for (const key of ['x', 'y', 'width', 'height']) {
    const n = p.cropBounds?.[key];
    if (!Number.isInteger(n) || n < (['width', 'height'].includes(key) ? 1 : 0)) throw new Error('source face crop bounds are invalid');
  }
  if (state) {
    const artifacts = currentArtifactsOf(state.artifacts ?? []);
    for (const [type, id, sha] of [['reference_video', p.referenceVideoId, p.referenceVideoSha256], ['story_plan', p.storyPlanId, p.storyPlanSha256]]) {
      if (!artifacts.some(a => a.type === type && a.id === id && a.sha256 === sha && a.status === 'locked'
        && !a.invalidatedByScopeRevisionId)) throw new Error('source face crop requires current locked source/story SHA bindings');
    }
  }
  return p;
}
