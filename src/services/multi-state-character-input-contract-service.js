import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { currentArtifactsOf } from '../domain/current-artifact.js';
import { assertProjectState } from '../domain/project-state.js';
import { readJson } from '../storage/json-store.js';
import { sha256Text } from '../storage/checksum.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';
import { verifyLockedArtifact, inspectArtifactFile } from './artifact-file-service.js';
import { CANONICAL_TARGET_PROJECT, canonicalBinding as bind, verifyHumanArtifact, verifyImportedCanonical } from './reviewed-canonical-import-service.js';

export const MULTI_STATE_ROLES = Object.freeze({
  'identity-young-front': 'sole_identity',
  'state-young-confident-front': 'confident_front_state',
  'state-young-confident-45': 'young_45_angle_state',
  'state-aged-listless-45': 'aged_45_listless_state'
});
export const MULTI_STATE_CONTROLS = Object.freeze({
  sole_identity: ['identity'], confident_front_state: ['confidence_expression', 'front_angle_state'],
  young_45_angle_state: ['young_age_state', '45_degree_angle_state'],
  aged_45_listless_state: ['elderly_age_state', 'grey_white_hair_state', 'listless_expression', '45_degree_angle_state']
});
const FORBIDDEN = ['unseen full-body proportions', 'wardrobe', 'scene', 'camera movement', 'story timing', 'text', 'watermarks'];
const proofs = new WeakMap();
const ensure = (v, message) => { if (!v) throw new Error(message); };
const same = (a, b) => ['id', 'revision', 'sha256', 'lockedByReviewId'].every(k => a?.[k] === b?.[k]);
export const multiStatePayloadSha = d => sha256Text(JSON.stringify(d));

function storyScope(project, story, payload, segmentId) {
  ensure(project.projectId === CANONICAL_TARGET_PROJECT && story?.type === 'story_plan' && story.status === 'locked'
    && payload.id === story.id && segmentId === 'segment-001'
    && payload.characters?.length === 1 && payload.characters[0].characterId === 'woman-a'
    && payload.videoSegments?.length === 1 && payload.videoSegments[0].segmentId === segmentId
    && payload.assetScope?.identityAuthority === 'pencil-woman-aging-hook-20261019/identity-young-front'
    && payload.assetPlan?.filter(p => p.decision === 'required').length === 1
    && payload.assetPlan.find(p => p.decision === 'required').assetType === 'character_identity_single_view',
  'multi-state contract requires exact single-character four-image locked story scope');
  const declared = payload.assetScope.requiredBeforeGate3;
  for (const id of Object.keys(MULTI_STATE_ROLES).slice(1)) ensure(Array.isArray(declared)
    && declared.filter(d => typeof d === 'string' && (d === id || d.startsWith(`${id}：`) || d.startsWith(`${id}:`))).length === 1,
  `multi-state story lacks explicit state ID ${id}`);
}

export function assertMultiStateInputContract(c, story, assets, segmentId) {
  const d = c?.document;
  ensure(d?.kind === 'multi_state_character_input_contract' && d.version === 1 && d.projectId === CANONICAL_TARGET_PROJECT
    && d.id === c.contractBinding?.id && /^[a-f0-9]{64}$/.test(c.contractBinding?.sha256 ?? '')
    && Number.isInteger(c.contractBinding.revision) && c.contractBinding.revision > 0 && c.contractBinding.lockedByReviewId
    && c.payloadSha256 === multiStatePayloadSha(d) && same(d.storyPlanBinding, story)
    && d.segmentId === segmentId && d.characterId === 'woman-a' && d.inputStrategy === 'mixed2video'
    && d.identityOwnerId === 'identity-young-front' && d.fullBodyAuthority === false
    && Array.isArray(d.inputs) && d.inputs.length === 4 && new Set(d.inputs.map(i => i.id)).size === 4
    && assets.length === 4 && new Set(assets.map(i => i.id)).size === 4,
  'missing exact multi-state character input contract');
  for (const ref of d.inputs) {
    const a = assets.find(a => a?.id === ref.id);
    ensure(MULTI_STATE_ROLES[ref.id] === ref.role && a && same(ref, a)
      && /^[a-f0-9]{64}$/.test(ref.sha256 ?? '') && /^[a-f0-9]{64}$/.test(ref.reviewSha256 ?? '')
      && Number.isInteger(ref.revision) && ref.revision > 0 && ref.lockedByReviewId
      && a.characterId === d.characterId && a.status === 'locked' && a.mediaKind === 'image'
      && a.excludeFromGeneration !== true && a.generationInputAllowed !== false,
    'multi-state input identity/review/SHA/role mismatch');
  }
  ensure(/^[a-f0-9]{64}$/.test(d.canonicalProvenanceSha256 ?? '') && /^[a-f0-9]{64}$/.test(d.storyPlanBinding.reviewSha256 ?? ''),
    'multi-state source provenance and story human review checksum required');
  return c;
}

async function sourceBindings(root, project, story, segmentId) {
  const payload = await readJson((await verifyLockedArtifact(root, story)).path);
  storyScope(project, story, payload, segmentId);
  const storyPlanBinding = await verifyHumanArtifact(root, story);
  const current = currentArtifactsOf(project.artifacts);
  const inputs = [];
  for (const [id, role] of Object.entries(MULTI_STATE_ROLES)) {
    const a = current.find(a => a.id === id);
    ensure(a && a.status === 'locked' && a.characterId === 'woman-a' && a.mediaKind === 'image'
      && !a.invalidatedByScopeRevisionId && a.excludeFromGeneration !== true && a.generationInputAllowed !== false,
    `multi-state current locked image missing: ${id}`);
    if (role === 'sole_identity') {
      ensure(a.canonicalReuse, 'multi-state identity owner requires verified imported canonical');
      await verifyImportedCanonical(root, a);
      const review = await readJson(join(root, 'reviews', `${encodeURIComponent(a.lockedByReviewId)}.json`));
      const { sha256File } = await import('../storage/checksum.js');
      inputs.push({ ...bind(a), role, reviewSha256: await sha256File(join(root, 'reviews', `${encodeURIComponent(a.lockedByReviewId)}.json`)) });
      ensure(review.kind === 'reviewed_canonical_reuse', 'canonical reuse receipt required');
    } else {
      ensure(a.type === 'character_story_state' && a.scopeKey === id && a.path === `assets/images/${id}-v2.png`, 'multi-state state image type/scope/path mismatch');
      inputs.push({ ...await verifyHumanArtifact(root, a), role });
    }
  }
  return { payload, storyPlanBinding, inputs, canonicalProvenanceSha256: current.find(a => a.id === 'identity-young-front').canonicalReuse.provenanceSha256 };
}

export async function loadMultiStateInputContract(root, project, story, segmentId) {
  const candidates = currentArtifactsOf(project.artifacts).filter(a => a.type === 'asset_input_contract' && a.segmentId === segmentId);
  const found = [];
  for (const a of candidates) {
    // Even a second unapproved contract must not silently choose another set.
    const document = await readJson((await inspectArtifactFile(root, a.path)).path);
    if (document.kind === 'multi_state_character_input_contract') found.push({ artifact: a, document });
  }
  ensure(found.length <= 1, 'multiple current multi-state input contracts');
  if (!found.length) return null;
  ensure(candidates.length === 1, 'multi-state contract cannot coexist with another input contract');
  const { artifact, document } = found[0];
  await verifyLockedArtifact(root, artifact);
  const actual = await sourceBindings(root, project, story, segmentId);
  ensure(isDeepStrictEqual(document.storyPlanBinding, actual.storyPlanBinding)
    && isDeepStrictEqual(document.inputs, actual.inputs) && document.canonicalProvenanceSha256 === actual.canonicalProvenanceSha256,
  'multi-state source provenance, story or human reviews changed');
  const c = { contractBinding: bind(artifact), document, payloadSha256: multiStatePayloadSha(document) };
  assertMultiStateInputContract(c, bind(story), document.inputs.map(i => currentArtifactsOf(project.artifacts).find(a => a.id === i.id)), segmentId);
  proofs.set(c, { artifacts: structuredClone(project.artifacts), payload: structuredClone(actual.payload) });
  return c;
}

export async function createMultiStateInputContract(root, { id, segmentId, apply = false }) {
  ensure(typeof id === 'string' && /^[a-zA-Z0-9_-]+$/.test(id), 'safe contract ID required');
  const execute = async () => {
    const state = assertProjectState(await readJson(join(root, 'project-state.json')));
    const story = currentArtifactsOf(state.artifacts).find(a => a.type === 'story_plan');
    ensure(story, 'current story required');
    const existing = await loadMultiStateInputContract(root, state, story, segmentId);
    if (existing) { ensure(existing.document.id === id, 'another multi-state contract already exists'); return { status: 'ALREADY_CREATED', contract: existing.document }; }
    ensure(!state.artifacts.some(a => a.id === id || a.type === 'asset_input_contract' && a.segmentId === segmentId), 'input contract ID or segment already registered');
    const { storyPlanBinding, inputs, canonicalProvenanceSha256 } = await sourceBindings(root, state, story, segmentId);
    const document = { id, kind: 'multi_state_character_input_contract', version: 1, projectId: state.projectId,
      segmentId, characterId: 'woman-a', inputStrategy: 'mixed2video', identityOwnerId: 'identity-young-front',
      fullBodyAuthority: false, storyPlanBinding, canonicalProvenanceSha256, inputs };
    if (!apply) return { status: 'DRY_RUN', contract: document };
    const reviewId = `multi-state-contract-${randomUUID()}`;
    const artifact = { id, type: 'asset_input_contract', revision: 1, segmentId, status: 'locked',
      path: `planning/input-contracts/${id}.json`, sha256: sha256Text(`${JSON.stringify(document, null, 2)}\n`), lockedByReviewId: reviewId };
    const next = structuredClone(state); next.artifacts.push(artifact); assertProjectState(next);
    const review = { id: reviewId, actor: 'system', autoLocked: true, decision: 'approved', artifactId: id,
      artifactSha256: artifact.sha256, note: 'Typed runtime responsibility contract; all four image approvals/source evidence reverified. Grants no generation permission.' };
    await commitJsonTransaction(root, reviewId, [
      { path: join(root, `versions/input-contracts/${reviewId}.before.json`), value: state },
      { path: join(root, artifact.path), value: document },
      { path: join(root, `reviews/${reviewId}.json`), value: review },
      { path: join(root, 'project-state.json'), value: next }
    ]);
    return { status: 'CREATED', artifact, contract: document };
  };
  return apply ? withProjectLock(root, async () => { await recoverJsonTransactions(root); return execute(); }) : execute();
}

export function compileMultiStateManifest(project, story, payload, segment) {
  const c = project.verifiedMultiStateInputContract;
  const proof = proofs.get(c);
  ensure(proof && isDeepStrictEqual(proof.artifacts, project.artifacts) && isDeepStrictEqual(proof.payload, payload),
    'multi-state compilation requires freshly verified runtime proof');
  storyScope(project, story, payload, segment.id);
  ensure(project.verifiedStoryPlanPayloadSha256 === story.sha256 && project.verifiedStoryPlanId === story.id,
    'multi-state story payload must be freshly verified');
  const declared = segment.projectAssetIds ?? [];
  ensure(declared.length === 4 && new Set(declared).size === 4 && declared.every(id => MULTI_STATE_ROLES[id])
    && !(segment.segmentAssetRequirements ?? []).length && !segment.firstFrameAssetId
    && !(project.resolvedCapabilityRequirementsBySegment?.[segment.id] ?? []).some(t => t !== 'character_identity_single_view')
    && !(project.resolvedCapabilityArtifactsBySegment?.[segment.id] ?? []).length, 'multi-state canonical segment must select only exact four images');
  const inputs = c.document.inputs.map(ref => currentArtifactsOf(project.artifacts).find(a => a.id === ref.id));
  assertMultiStateInputContract(c, bind(story), inputs, segment.id);
  const items = inputs.map(a => {
    const role = MULTI_STATE_ROLES[a.id];
    return { ...bind(a), type: role === 'sole_identity' ? 'character_identity_single_view' : 'character_state_reference',
      sourceArtifactType: a.type, sourceAssetType: a.assetType ?? 'character_story_state', scope: 'project',
      status: 'locked', path: a.path, mediaKind: 'image', characterId: 'woman-a', responsibilityRole: role,
      responsibility: role === 'sole_identity' ? 'sole character facial identity only' : `same character ${role} only`,
      mustNotControl: [...(role === 'sole_identity' ? [] : ['identity']), ...FORBIDDEN],
      ...(role === 'sole_identity' ? { canonicalReuse: structuredClone(a.canonicalReuse), visualContractVersion: 1, visualAuditId: a.visualAuditId } : {}) };
  });
  const manifest = { id: `${segment.id}-asset-manifest`, segmentId: segment.id, status: 'awaiting_review',
    storyPlanBinding: bind(story), sourceArtifactIds: { script: story.id, shotlist: story.id },
    multiStateInputContract: c, observedHandoffId: null, canonicalHdRestorationHandoffId: null, handoffReconciliationId: null, items };
  assertMultiStateManifest(manifest);
  return manifest;
}

export function assertMultiStateManifest(manifest) {
  const c = manifest.multiStateInputContract;
  ensure(!manifest.twoAgeInputContract && !manifest.identityAgeCoverage && !manifest.firstFrameState
    && (!manifest.inputMode || manifest.inputMode === 'mixed2video') && manifest.items.length === 4
    && manifest.sourceArtifactIds?.script === manifest.storyPlanBinding?.id
    && manifest.sourceArtifactIds?.shotlist === manifest.storyPlanBinding?.id, 'multi-state manifest authority/image set changed');
  assertMultiStateInputContract(c, manifest.storyPlanBinding, manifest.items, manifest.segmentId);
  for (const item of manifest.items) {
    const role = MULTI_STATE_ROLES[item.id];
    ensure(item.type === (role === 'sole_identity' ? 'character_identity_single_view' : 'character_state_reference')
      && item.sourceArtifactType === (role === 'sole_identity' ? 'project_asset' : 'character_story_state')
      && item.responsibilityRole === role && item.scope === 'project'
      && item.responsibility === (role === 'sole_identity' ? 'sole character facial identity only' : `same character ${role} only`)
      && isDeepStrictEqual(item.mustNotControl, [...(role === 'sole_identity' ? [] : ['identity']), ...FORBIDDEN])
      && (role !== 'sole_identity' || item.canonicalReuse?.provenanceSha256 === c.document.canonicalProvenanceSha256),
    'multi-state manifest responsibility changed');
  }
  return true;
}

export async function verifyMultiStateManifest(root, project, manifest) {
  assertMultiStateManifest(manifest);
  const story = currentArtifactsOf(project.artifacts).find(a => a.type === 'story_plan' && a.id === manifest.storyPlanBinding.id);
  ensure(story, 'multi-state current locked story missing');
  const actual = await loadMultiStateInputContract(root, project, story, manifest.segmentId);
  ensure(isDeepStrictEqual(actual, manifest.multiStateInputContract), 'multi-state runtime contract evidence changed');
  for (const item of manifest.items) {
    const artifact = currentArtifactsOf(project.artifacts).find(a => a.id === item.id);
    ensure(artifact && same(item, artifact) && item.path === artifact.path, 'multi-state manifest current image/path binding changed');
    if (item.id === 'identity-young-front') ensure(isDeepStrictEqual(item.canonicalReuse, artifact.canonicalReuse)
      && item.visualAuditId === artifact.visualAuditId && item.visualContractVersion === 1, 'multi-state canonical provenance/audit changed');
  }
  return actual;
}

// Readiness consumes a fresh verified contract, never a broad story-state alias.
export async function inspectMultiStateAssetReadiness(root, project) {
  if (project.projectId !== CANONICAL_TARGET_PROJECT) return null;
  const current = currentArtifactsOf(project.artifacts);
  const story = current.find(a => a.type === 'story_plan');
  const contract = await loadMultiStateInputContract(root, project, story, 'segment-001');
  if (!contract) {
    ensure(!current.some(a => a.type === 'character_story_state' && a.status === 'locked' && MULTI_STATE_ROLES[a.id]),
      'multi-state readiness requires its current typed input contract');
    return null;
  }
  const readiness = { contractId: contract.document.id, segmentId: contract.document.segmentId,
    readyArtifactIds: contract.document.inputs.map(ref => ref.id) };
  const segmentation = current.find(a => a.type === 'segmentation');
  if (segmentation) {
    const payload = await readJson((await verifyLockedArtifact(root, segmentation)).path);
    ensure(payload.segments?.length === 1 && multiStateReadinessCoversSegment(readiness, payload.segments[0]),
      'multi-state readiness requires the exact current locked single segment');
  }
  return readiness;
}

export function multiStateReadinessCoversSegment(readiness, segment) {
  if (!readiness || readiness.segmentId !== segment.id) return false;
  const selected = segment.projectAssetIds ?? [];
  ensure(selected.length === 4 && new Set(selected).size === 4
    && selected.every(id => readiness.readyArtifactIds.includes(id))
    && !(segment.segmentAssetRequirements ?? []).length && !segment.firstFrameAssetId,
  'multi-state readiness segment image set changed');
  return true;
}
