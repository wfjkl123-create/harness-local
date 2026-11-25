import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { readJson } from '../storage/json-store.js';
import { verifyLockedArtifact } from './artifact-file-service.js';
import { currentArtifactsOf } from '../domain/current-artifact.js';

const SHA = /^[a-f0-9]{64}$/;
const binding = a => ({ id: a.id, revision: a.revision, sha256: a.sha256, lockedByReviewId: a.lockedByReviewId });
const same = (a, b) => ['id', 'revision', 'sha256', 'lockedByReviewId'].every(k => a?.[k] === b?.[k]);
export const twoAgePayloadSha = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function assertTwoAgeInputContract(c, story, assets, segmentId) {
  const d = c?.document;
  if (!c || !d || d.kind !== 'two_age_identity_input_contract' || d.version !== 1
    || !SHA.test(c.contractBinding?.sha256 ?? '') || !c.contractBinding.lockedByReviewId
    || !Number.isInteger(c.contractBinding.revision) || c.contractBinding.revision < 1
    || c.payloadSha256 !== twoAgePayloadSha(d) || d.id !== c.contractBinding.id
    || d.segmentId !== segmentId || !same(d.storyPlanBinding, story)
    || !SHA.test(story?.sha256 ?? '') || !story.lockedByReviewId
    || !Number.isInteger(story.revision) || story.revision < 1
    || d.inputStrategy !== 'mixed2video' || !d.characterId || d.identityOwnerId === d.ageStateOnlyId
    || !Array.isArray(d.pair) || d.pair.length !== 2 || new Set(d.pair.map(a => a.id)).size !== 2
    || !d.pair.some(a => a.id === d.identityOwnerId) || !d.pair.some(a => a.id === d.ageStateOnlyId)
    || assets.length !== 2) throw new Error('missing exact two-age identity input contract');
  for (const ref of d.pair) {
    const a = assets.find(a => a.id === ref.id);
    if (!a || !same(ref, a) || !SHA.test(ref.sha256 ?? '') || !ref.lockedByReviewId
      || !Number.isInteger(ref.revision) || ref.revision < 1
      || a.characterId !== d.characterId || a.status !== 'locked' || a.mediaKind !== 'image'
      || (a.assetType ?? a.sourceAssetType) !== 'character_front_face_closeup_v1'
      || a.excludeFromGeneration === true || a.generationInputAllowed === false) throw new Error('two-age identity source/review/SHA mismatch');
  }
  return c;
}

export async function loadTwoAgeInputContract(root, project, story, segmentId) {
  const found = [];
  for (const a of currentArtifactsOf(project.artifacts ?? []).filter(a => a.type === 'asset_input_contract' && a.segmentId === segmentId && a.status === 'locked')) {
    await verifyLockedArtifact(root, a);
    const document = await readJson(join(root, a.path));
    if (document.kind !== 'two_age_identity_input_contract') continue;
    const c = { contractBinding: binding(a), document, payloadSha256: twoAgePayloadSha(document) };
    const pair = document.pair?.map(ref => currentArtifactsOf(project.artifacts ?? []).find(a => a.id === ref.id)) ?? [];
    assertTwoAgeInputContract(c, binding(story), pair.filter(Boolean), segmentId);
    for (const input of [story, ...pair]) {
      await verifyLockedArtifact(root, input);
      const review = await readJson(join(root, 'reviews', `${encodeURIComponent(input.lockedByReviewId)}.json`));
      if (review.actor !== 'human') throw new Error('two-age inputs and story require exact human approvals');
    }
    found.push(c);
  }
  if (found.length > 1) throw new Error('multiple current two-age input contracts');
  return found[0] ?? null;
}

export function bindTwoAgeInputContract(project, story, manifest) {
  const c = project.verifiedTwoAgeInputContract;
  if (!c) return manifest;
  const identities = manifest.items.filter(i => i.characterId);
  for (const item of identities) {
    const source = currentArtifactsOf(project.artifacts ?? []).find(a => a.id === item.id);
    if (source) {
      if (!same(source, item) || source.assetType !== 'character_front_face_closeup_v1') throw new Error('two-age manifest source mismatch');
      item.sourceAssetType = source.assetType;
    }
  }
  assertTwoAgeInputContract(c, binding(story), identities, manifest.segmentId);
  manifest.storyPlanBinding = binding(story);
  manifest.twoAgeInputContract = c;
  for (const item of identities) {
    item.sourceAssetType = 'character_front_face_closeup_v1';
    item.responsibility = item.id === c.document.identityOwnerId
      ? 'sole character facial identity and young starting age state'
      : 'same character elderly terminal age state only';
    item.mustNotControl = item.id === c.document.identityOwnerId
      ? ['scene', 'camera', 'story timing', 'text', 'watermarks']
      : ['identity', 'scene', 'camera', 'wardrobe', 'story timing', 'text', 'watermarks'];
  }
  return manifest;
}
