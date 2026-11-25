import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { assertCanonicalPromptSource } from '../domain/canonical-prompt-source.js';
import { assertProjectState } from '../domain/project-state.js';
import { assertShotNarration } from '../domain/shot-narration.js';
import { resolveCurrentArtifacts } from '../domain/current-artifact.js';
import { inspectArtifactFile, verifyLockedArtifact } from './artifact-file-service.js';
import { readJson } from '../storage/json-store.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';
import { withProjectLock } from '../storage/project-lock.js';

function requireText(value, field) {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError(`${field} must be a non-empty string`);
}

function projectPath(root, value, field) {
  requireText(value, field);
  if (isAbsolute(value)) throw new Error(`${field} must be project-relative`);
  const target = resolve(root, value);
  const rel = relative(root, target);
  if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new Error(`${field} must stay inside project root`);
  return target;
}

function evidenceSha256(value) {
  return createHash('sha256').update(`${JSON.stringify(value, null, 2)}\n`).digest('hex');
}

// Restore only missing registration metadata; never alter narration bytes or reviews.
export async function repairDraftShotNarrationMissingSegmentScope(root, input) {
  root = resolve(root);
  for (const field of ['artifactId', 'priorArtifactId', 'note']) requireText(input?.[field], field);
  for (const field of ['expectedArtifactSha256', 'expectedPriorSha256']) {
    if (!/^[a-f0-9]{64}$/.test(input?.[field] ?? '')) throw new TypeError(`${field} must be a lowercase SHA-256`);
  }
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const statePath = join(root, 'project-state.json');
    const state = assertProjectState(await readJson(statePath));
    const artifact = state.artifacts.find(a => a.id === input.artifactId);
    const prior = state.artifacts.find(a => a.id === input.priorArtifactId);
    const scopeFields = ['segmentId', 'sceneId', 'characterId', 'productId', 'scopeKey'];
    if (!artifact || !prior || artifact.type !== 'shot_narration' || prior.type !== 'shot_narration'
      || artifact.status !== 'draft' || artifact.lockedByReviewId !== undefined
      || scopeFields.some(field => artifact[field] !== undefined)
      || artifact.invalidatedByScopeRevisionId !== undefined
      || artifact.supersedesArtifactId !== prior.id || artifact.revision <= prior.revision
      || prior.status !== 'locked' || !prior.segmentId
      || scopeFields.slice(1).some(field => prior[field] !== undefined)) {
      throw new Error('repair requires an unscoped draft shot narration superseding its locked segment predecessor');
    }
    if (artifact.sha256 !== input.expectedArtifactSha256 || prior.sha256 !== input.expectedPriorSha256) {
      throw new Error('repair expected artifact/prior SHA does not match registration');
    }
    let beforeError;
    try { resolveCurrentArtifacts(state.artifacts); } catch (error) { beforeError = error; }
    if (beforeError?.message !== `artifact ${artifact.id} cannot supersede a different scope`) {
      throw new Error('repair requires the exact current missing-scope lineage failure');
    }
    const remaining = resolveCurrentArtifacts(state.artifacts.filter(a => a.id !== artifact.id));
    const predecessors = remaining.current.filter(a => a.type === 'shot_narration' && a.segmentId === prior.segmentId);
    if (predecessors.length !== 1 || predecessors[0].id !== prior.id) {
      throw new Error('repair requires the unique current locked segment predecessor');
    }
    await verifyLockedArtifact(root, prior);
    const payloads = [];
    for (const descriptor of [artifact, prior]) {
      const inspected = await inspectArtifactFile(root, descriptor.path);
      const bytes = await readFile(inspected.path);
      const sha256 = createHash('sha256').update(bytes).digest('hex');
      if (sha256 !== descriptor.sha256) throw new Error(`artifact checksum changed for ${descriptor.id}`);
      const body = assertShotNarration(JSON.parse(bytes.toString('utf8')));
      if (body.id !== descriptor.id || body.revision !== descriptor.revision || body.segmentId !== prior.segmentId
        || body.sourceSegmentId !== prior.segmentId || (descriptor === artifact && body.status !== 'draft')
        || (body.projectId !== undefined && body.projectId !== state.projectId)) {
        throw new Error('narration payload identity, revision or segment does not prove the missing scope');
      }
      payloads.push({ id: descriptor.id, path: descriptor.path, sha256, segmentId: body.segmentId });
    }
    const repairedState = structuredClone(state);
    repairedState.artifacts.find(a => a.id === artifact.id).segmentId = prior.segmentId;
    repairedState.updatedAt = new Date().toISOString();
    assertProjectState(repairedState);
    const after = resolveCurrentArtifacts(repairedState.artifacts);
    const id = `draft-narration-scope-repair-${randomUUID()}`;
    const base = `evidence/lineage-repairs/${id}`;
    const evidence = { schemaVersion: 1, id, kind: 'draft_shot_narration_missing_segment_scope_repair',
      actor: 'system', projectId: state.projectId, createdAt: repairedState.updatedAt, note: input.note,
      artifactId: artifact.id, priorArtifactId: prior.id, payloads, priorReviewId: prior.lockedByReviewId,
      beforeError: beforeError.message, beforeStatePath: `${base}.before.json`, afterStatePath: `${base}.after.json`,
      beforeStateSha256: evidenceSha256(state), afterStateSha256: evidenceSha256(repairedState),
      beforeDescriptor: artifact, afterDescriptor: repairedState.artifacts.find(a => a.id === artifact.id),
      action: 'add only missing draft descriptor.segmentId from matching validated payloads and locked predecessor',
      afterCurrentArtifactIds: after.current.map(a => a.id), evidenceSha256: null };
    evidence.evidenceSha256 = evidenceSha256(evidence);
    await commitJsonTransaction(root, id, [
      { path: join(root, `${base}.before.json`), value: state },
      { path: join(root, `${base}.after.json`), value: repairedState },
      { path: join(root, `${base}.json`), value: evidence },
      { path: statePath, value: repairedState }
    ]);
    return { repairId: id, artifactId: artifact.id, segmentId: prior.segmentId,
      evidencePath: `${base}.json`, evidenceSha256: evidence.evidenceSha256 };
  });
}

// Restore only a missing same-scope asset successor pointer when the original
// locked descriptor already proves the intended revision replacement. Preserve
// both media files, both artifacts, every review and the complete before/after
// state as transaction evidence; never use this to choose between forked assets.
export async function repairMissingAssetSupersession(root, input) {
  root = resolve(root);
  for (const field of ['artifactId', 'priorArtifactId', 'note']) requireText(input?.[field], field);
  for (const field of ['expectedArtifactSha256', 'expectedPriorSha256']) {
    if (!/^[a-f0-9]{64}$/.test(input?.[field] ?? '')) throw new TypeError(`${field} must be a lowercase SHA-256`);
  }
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const statePath = join(root, 'project-state.json');
    const state = assertProjectState(await readJson(statePath));
    const artifact = state.artifacts.find(a => a.id === input.artifactId);
    const prior = state.artifacts.find(a => a.id === input.priorArtifactId);
    const assetTypes = new Set(['project_asset', 'segment_asset']);
    const scopeFields = ['segmentId', 'sceneId', 'characterId', 'productId', 'scopeKey'];
    if (!artifact || !prior || !assetTypes.has(artifact.type) || artifact.type !== prior.type
      || artifact.assetType !== prior.assetType || artifact.mediaKind !== prior.mediaKind
      || scopeFields.some(field => artifact[field] !== prior[field])
      || artifact.status !== 'locked' || prior.status !== 'locked'
      || artifact.invalidatedByScopeRevisionId !== undefined || prior.invalidatedByScopeRevisionId !== undefined
      || artifact.supersedesArtifactId !== undefined
      || artifact.revision !== prior.revision + 1 || artifact.supersedesRevision !== prior.revision
      || typeof artifact.repairReason !== 'string' || artifact.repairReason.trim() === ''
      || artifact.sha256 !== input.expectedArtifactSha256 || prior.sha256 !== input.expectedPriorSha256) {
      throw new Error('asset supersession repair requires exact locked same-scope consecutive revisions with a declared replacement and matching SHA');
    }
    if (state.artifacts.some(a => a.supersedesArtifactId === artifact.id || a.supersedesArtifactId === prior.id)) {
      throw new Error('asset supersession repair refuses an existing successor or a fork');
    }
    const remaining = resolveCurrentArtifacts(state.artifacts.filter(a => a.id !== artifact.id));
    const predecessors = remaining.current.filter(a => a.type === prior.type && a.assetType === prior.assetType
      && a.status === 'locked' && scopeFields.every(field => a[field] === prior[field]));
    if (predecessors.length !== 1 || predecessors[0].id !== prior.id) {
      throw new Error('asset supersession repair requires the unique current locked predecessor');
    }
    for (const descriptor of [prior, artifact]) await verifyLockedArtifact(root, descriptor);
    const [priorReview, artifactReview] = await Promise.all([
      readJson(join(root, 'reviews', `${encodeURIComponent(prior.lockedByReviewId)}.json`)),
      readJson(join(root, 'reviews', `${encodeURIComponent(artifact.lockedByReviewId)}.json`))
    ]);
    if (!Number.isFinite(Date.parse(priorReview.createdAt)) || !Number.isFinite(Date.parse(artifactReview.createdAt))
      || Date.parse(artifactReview.createdAt) < Date.parse(priorReview.createdAt)) {
      throw new Error('asset supersession repair requires chronologically ordered lock reviews');
    }

    const repairedState = structuredClone(state);
    repairedState.artifacts.find(a => a.id === artifact.id).supersedesArtifactId = prior.id;
    repairedState.updatedAt = new Date().toISOString();
    assertProjectState(repairedState);
    const after = resolveCurrentArtifacts(repairedState.artifacts);
    if (!after.supersededIds.includes(prior.id) || !after.current.some(a => a.id === artifact.id)) {
      throw new Error('asset supersession repair did not produce the declared successor lineage');
    }
    const id = `asset-supersession-repair-${randomUUID()}`;
    const base = `evidence/lineage-repairs/${id}`;
    const evidence = {
      schemaVersion: 1, id, kind: 'missing_asset_supersession_repair', actor: 'system',
      projectId: state.projectId, createdAt: repairedState.updatedAt, note: input.note,
      artifactId: artifact.id, artifactSha256: artifact.sha256, priorArtifactId: prior.id, priorArtifactSha256: prior.sha256,
      assetType: artifact.assetType, priorReviewId: prior.lockedByReviewId, artifactReviewId: artifact.lockedByReviewId,
      beforeStatePath: `${base}.before.json`, afterStatePath: `${base}.after.json`,
      beforeStateSha256: evidenceSha256(state), afterStateSha256: evidenceSha256(repairedState),
      beforeDescriptor: artifact, afterDescriptor: repairedState.artifacts.find(a => a.id === artifact.id),
      action: 'add only the proven missing descriptor.supersedesArtifactId; preserve media, artifacts and reviews',
      preservesFilesReviewsAndBothArtifacts: true,
      afterCurrentArtifactIds: after.current.map(a => a.id), afterSupersededArtifactIds: after.supersededIds,
      evidenceSha256: null
    };
    evidence.evidenceSha256 = evidenceSha256({ ...evidence, evidenceSha256: null });
    await commitJsonTransaction(root, id, [
      { path: join(root, `${base}.before.json`), value: state },
      { path: join(root, `${base}.after.json`), value: repairedState },
      { path: join(root, `${base}.json`), value: evidence },
      { path: statePath, value: repairedState }
    ]);
    return { repairId: id, artifactId: artifact.id, priorArtifactId: prior.id,
      evidencePath: `${base}.json`, evidenceSha256: evidence.evidenceSha256,
      currentArtifactIds: after.current.map(a => a.id), supersededArtifactIds: after.supersededIds };
  });
}

/**
 * Repairs only an already-proven legacy cross-scope supersession pointer.
 * It preserves both historical artifacts and records why the invalid pointer
 * was removed, rather than silently rewriting either artifact's identity.
 */
export async function repairLegacyCrossScopeSupersession(root, input) {
  root = resolve(root);
  for (const field of ['artifactId', 'priorArtifactId', 'segmentAliasPath', 'note']) requireText(input?.[field], field);
  const aliasPath = projectPath(root, input.segmentAliasPath, 'segmentAliasPath');

  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const statePath = join(root, 'project-state.json');
    const state = assertProjectState(await readJson(statePath));
    const artifactIndex = state.artifacts.findIndex(item => item.id === input.artifactId);
    const priorIndex = state.artifacts.findIndex(item => item.id === input.priorArtifactId);
    if (artifactIndex === -1 || priorIndex === -1) throw new Error('both artifactId and priorArtifactId must exist');

    const artifact = state.artifacts[artifactIndex];
    const prior = state.artifacts[priorIndex];
    if (artifact.supersedesArtifactId !== prior.id) throw new Error('artifact does not supersede the declared prior artifact');
    if (artifact.type !== prior.type) throw new Error('legacy repair only applies to same-type supersession records');
    if (!artifact.segmentId || !prior.segmentId || artifact.segmentId === prior.segmentId) {
      throw new Error('legacy repair requires distinct non-empty segment scopes');
    }

    let beforeError;
    try {
      resolveCurrentArtifacts(state.artifacts);
    } catch (error) {
      beforeError = error;
    }
    if (!beforeError || !beforeError.message.includes(`artifact ${artifact.id} cannot supersede a different scope`)) {
      throw new Error('legacy repair is only allowed for the current exact cross-scope lineage failure');
    }

    const aliasInspection = await inspectArtifactFile(root, input.segmentAliasPath);
    const alias = await readJson(aliasPath);
    if (alias?.kind !== 'segment_id_alias' || alias?.projectId !== state.projectId || alias?.oneToOne !== true
      || alias?.storyPlanSegmentId !== prior.segmentId || alias?.canonicalSegmentId !== artifact.segmentId) {
      throw new Error('segment alias does not prove the requested one-to-one legacy scope mapping');
    }

    const repairedArtifact = { ...artifact };
    delete repairedArtifact.supersedesArtifactId;
    const repairedState = structuredClone(state);
    repairedState.artifacts[artifactIndex] = repairedArtifact;
    repairedState.updatedAt = new Date().toISOString();
    assertProjectState(repairedState);
    const after = resolveCurrentArtifacts(repairedState.artifacts);

    const repairId = `lineage-repair-${artifact.id}-${randomUUID()}`;
    const evidence = {
      schemaVersion: 1,
      id: repairId,
      kind: 'legacy_cross_scope_supersession_repair',
      projectId: state.projectId,
      createdAt: repairedState.updatedAt,
      actor: 'system',
      note: input.note,
      reason: 'A legacy narration record used a story-plan label while its successor used the canonical execution segment ID. The locked one-to-one alias proves both labels refer to the same segment, but singleton lineage requires matching stored scopes.',
      removedSupersession: {
        artifactId: artifact.id,
        artifactType: artifact.type,
        artifactSegmentId: artifact.segmentId,
        priorArtifactId: prior.id,
        priorSegmentId: prior.segmentId,
        originalSupersedesArtifactId: artifact.supersedesArtifactId
      },
      segmentAlias: {
        path: input.segmentAliasPath,
        sha256: aliasInspection.sha256,
        id: alias.id,
        storyPlanSegmentId: alias.storyPlanSegmentId,
        canonicalSegmentId: alias.canonicalSegmentId,
        oneToOne: alias.oneToOne
      },
      beforeError: beforeError.message,
      afterCurrentArtifactIds: after.current.map(item => item.id),
      afterSupersededArtifactIds: after.supersededIds,
      evidenceSha256: null
    };
    evidence.evidenceSha256 = evidenceSha256({ ...evidence, evidenceSha256: null });

    await commitJsonTransaction(root, repairId, [
      { path: join(root, 'evidence', 'lineage-repairs', `${repairId}.json`), value: evidence },
      { path: statePath, value: repairedState }
    ]);

    return {
      repairId,
      artifactId: artifact.id,
      removedSupersedesArtifactId: prior.id,
      evidencePath: `evidence/lineage-repairs/${repairId}.json`,
      evidenceSha256: evidence.evidenceSha256,
      currentArtifactIds: after.current.map(item => item.id),
      supersededArtifactIds: after.supersededIds
    };
  });
}


// Recover only the official canonical author's proven source->compiled-stage
// pointer bug. Preserve publication/media/reviews and archive the removed link.
export async function repairCanonicalSourceCrossStageSupersession(root, input) {
  root = resolve(root);
  for (const field of ['artifactId', 'priorArtifactId', 'note']) requireText(input?.[field], field);
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const statePath = join(root, 'project-state.json');
    const state = assertProjectState(await readJson(statePath));
    const artifact = state.artifacts.find(a => a.id === input.artifactId);
    const prior = state.artifacts.find(a => a.id === input.priorArtifactId);
    if (!artifact || !prior || artifact.type !== 'seedance_prompt' || prior.type !== 'seedance_prompt'
      || !artifact.segmentId || artifact.segmentId !== prior.segmentId
      || artifact.supersedesArtifactId !== prior.id
      || ['compiled', 'compiled_execution'].includes(artifact.promptStage) || artifact.scopeKey === 'compiled_execution'
      || artifact.sourcePromptId || artifact.executionPackagePath
      || !artifact.canonicalAuthorEventId || !artifact.canonicalAuthorOutputSha256
      || !(prior.promptStage === 'compiled' && prior.scopeKey === undefined
        || prior.promptStage === 'compiled_execution' && prior.scopeKey === 'compiled_execution')) {
      throw new Error('canonical-stage repair requires an exact official source superseding its same-segment compiled execution');
    }
    await verifyLockedArtifact(root, artifact);
    await verifyLockedArtifact(root, prior);
    const publications = state.artifacts.filter(a => a.type === 'canonical_prompt_source' && a.status === 'locked'
      && a.segmentId === artifact.segmentId && a.sourcePromptArtifactId === artifact.id);
    if (publications.length !== 1) throw new Error('canonical-stage repair requires the exact locked author publication');
    await verifyLockedArtifact(root, publications[0]);
    const publication = assertCanonicalPromptSource(await readJson(join(root, publications[0].path)));
    if (publication.projectId !== state.projectId || publication.segmentId !== artifact.segmentId
      || publication.id !== publications[0].id || publication.revision !== publications[0].revision
      || publication.authorRequestFingerprint !== artifact.canonicalAuthorRequestFingerprint
      || publication.authorRequestFingerprint !== publications[0].authorRequestFingerprint
      || publication.skillTreeSha256 !== artifact.canonicalSkillTreeSha256
      || publication.skillTreeSha256 !== publications[0].skillTreeSha256
      || publication.authorEvent?.id !== artifact.canonicalAuthorEventId || publication.sourcePrompt?.id !== artifact.id || publication.sourcePrompt?.sha256 !== artifact.sha256
      || publication.sourceBodySha256 !== artifact.sha256 || artifact.canonicalAuthorOutputSha256 !== artifact.sha256) {
      throw new Error('canonical-stage repair publication bytes do not bind the exact source');
    }
    for (const a of [artifact, publications[0]]) {
      const receipt = await readJson(join(root, 'reviews', `${encodeURIComponent(a.lockedByReviewId)}.json`));
      if (receipt.actor !== 'system' || receipt.autoLocked !== true || receipt.machineReviewed !== true
        || receipt.authorEventId !== publication.authorEvent.id
        || receipt.submittedArtifactSha256 !== a.sha256) {
        throw new Error('canonical-stage repair requires exact official author publication receipts');
      }
    }
    let beforeError;
    try { resolveCurrentArtifacts(state.artifacts); } catch (error) { beforeError = error; }
    if (!beforeError?.message.includes(`artifact ${artifact.id} cannot supersede a different scope`)) {
      throw new Error('canonical-stage repair requires the current exact cross-stage lineage failure');
    }
    const repairedState = structuredClone(state);
    delete repairedState.artifacts.find(a => a.id === artifact.id).supersedesArtifactId;
    repairedState.updatedAt = new Date().toISOString();
    const after = resolveCurrentArtifacts(repairedState.artifacts);
    assertProjectState(repairedState);
    const id = `canonical-stage-lineage-repair-${randomUUID()}`;
    const evidence = { schemaVersion: 1, id, kind: 'canonical_source_cross_stage_lineage_repair', actor: 'system',
      projectId: state.projectId, createdAt: repairedState.updatedAt, note: input.note,
      artifactId: artifact.id, artifactSha256: artifact.sha256, priorArtifactId: prior.id, priorArtifactSha256: prior.sha256,
      publicationId: publications[0].id, publicationSha256: publications[0].sha256,
      removedSupersedesArtifactId: prior.id, beforeError: beforeError.message,
      reason: 'Canonical source and compiled execution are separate scopes; official author previously selected compiled output as source predecessor.',
      preservesFilesReviewsAndBothArtifacts: true, afterCurrentArtifactIds: after.current.map(a => a.id) };
    const path = `evidence/lineage-repairs/${id}.json`;
    await commitJsonTransaction(root, id, [{ path: join(root, path), value: evidence }, { path: statePath, value: repairedState }]);
    return { repairId: id, artifactId: artifact.id, removedSupersedesArtifactId: prior.id, evidencePath: path };
  });
}

// Recover a compiled prompt chain that was registered without its execution
// scope, causing the canonical author to treat it as a source prompt. This is
// deliberately restricted to one verified chain and preserves every artifact.
export async function repairCompiledPromptStageChain(root, input) {
  root = resolve(root);
  const segmentId = requireText(input?.segmentId, 'segmentId') || input.segmentId;
  const note = requireText(input?.note, 'note') || input.note;
  const compiledIds = input?.compiledIds;
  if (!Array.isArray(compiledIds) || compiledIds.length < 2 || compiledIds.some(id => typeof id !== 'string' || !id)) {
    throw new Error('compiledIds must name at least two exact artifacts');
  }
  requireText(input.canonicalId, 'canonicalId');
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const statePath = join(root, 'project-state.json');
    const state = assertProjectState(await readJson(statePath));
    const byId = new Map(state.artifacts.map(a => [a.id, a]));
    const chain = compiledIds.map(id => byId.get(id));
    const canonical = byId.get(input.canonicalId);
    if (chain.some(a => !a) || !canonical) throw new Error('named prompt artifact is missing');
    for (const [index, artifact] of chain.entries()) {
      if (artifact.type !== 'seedance_prompt' || artifact.segmentId !== segmentId || artifact.status !== 'locked'
        || !new RegExp(`^prompts/${segmentId}/execution-prompt-v\\d+\\.txt$`).test(artifact.path)
        || (index > 0 && artifact.supersedesArtifactId !== chain[index - 1].id)) {
        throw new Error('compiled prompt chain does not match exact locked execution revisions');
      }
      await verifyLockedArtifact(root, artifact);
    }
    if (chain[0].promptStage || chain[0].scopeKey || chain[0].supersedesArtifactId !== byId.get(chain[0].supersedesArtifactId)?.id
      || byId.get(chain[0].supersedesArtifactId)?.type !== 'seedance_prompt') {
      throw new Error('first compiled prompt does not carry the expected erroneous source link');
    }
    if (canonical.type !== 'seedance_prompt' || canonical.segmentId !== segmentId || canonical.status !== 'locked'
      || !canonical.canonicalAuthorEventId || canonical.supersedesArtifactId !== chain[0].id) {
      throw new Error('canonical prompt does not carry the expected cross-stage link');
    }
    await verifyLockedArtifact(root, canonical);
    const before = [];
    try { resolveCurrentArtifacts(state.artifacts); } catch (error) { before.push(error.message); }
    if (before.length !== 1) throw new Error('lineage repair requires a currently invalid prompt chain');
    const repairedState = structuredClone(state);
    const repairedById = new Map(repairedState.artifacts.map(a => [a.id, a]));
    for (const id of compiledIds) {
      const artifact = repairedById.get(id);
      artifact.promptStage = 'compiled_execution';
      artifact.scopeKey = 'compiled_execution';
    }
    delete repairedById.get(compiledIds[0]).supersedesArtifactId;
    delete repairedById.get(input.canonicalId).supersedesArtifactId;
    repairedState.updatedAt = new Date().toISOString();
    const after = resolveCurrentArtifacts(repairedState.artifacts);
    assertProjectState(repairedState);
    const id = `compiled-prompt-stage-lineage-repair-${randomUUID()}`;
    const path = `evidence/lineage-repairs/${id}.json`;
    const evidence = { schemaVersion: 1, id, kind: 'compiled_prompt_stage_chain_repair', actor: 'system',
      projectId: state.projectId, segmentId, createdAt: repairedState.updatedAt, note,
      compiledIds, canonicalId: input.canonicalId, beforeError: before[0],
      action: 'scope compiled prompts and remove only two cross-stage supersession pointers',
      preservesFilesReviewsAndArtifacts: true, afterCurrentArtifactIds: after.current.map(a => a.id) };
    await commitJsonTransaction(root, id, [{ path: join(root, path), value: evidence }, { path: statePath, value: repairedState }]);
    return { repairId: id, evidencePath: path, compiledIds, canonicalId: input.canonicalId };
  });
}

// Recover legacy mechanical supplement prompts registered without segmentId.
// They all collapse into the unscoped seedance_prompt family and block resume.
// Scope is taken only from the locked mechanical execution package (successors)
// and from each prior's own locked same-directory segment package; the
// successor must be reviewed after its prior. Nothing else is inferred.
export async function repairMechanicalPromptScope(root, input) {
  root = resolve(root);
  for (const field of ['packageId', 'note']) requireText(input?.[field], field);
  const priorIds = input?.priorIds;
  if (!Array.isArray(priorIds) || priorIds.some(id => typeof id !== 'string' || !id)) {
    throw new Error('priorIds must be an array of exact artifact IDs');
  }
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const statePath = join(root, 'project-state.json');
    const state = assertProjectState(await readJson(statePath));
    const byId = new Map(state.artifacts.map(a => [a.id, a]));
    let beforeError;
    try { resolveCurrentArtifacts(state.artifacts); } catch (error) { beforeError = error; }
    if (!beforeError?.message.startsWith('ambiguous current seedance_prompt|||||:')) {
      throw new Error('mechanical prompt scope repair requires the current unscoped seedance_prompt ambiguity');
    }

    const pkg = byId.get(input.packageId);
    if (!pkg || pkg.type !== 'execution_package' || pkg.executionClass !== 'mechanical_asset_prompt') {
      throw new Error('packageId must name a mechanical_asset_prompt execution package');
    }
    await verifyLockedArtifact(root, pkg);
    const packageBody = await readJson(join(root, pkg.path));
    if (packageBody.executionClass !== 'mechanical_asset_prompt' || !Array.isArray(packageBody.segments) || packageBody.segments.length === 0) {
      throw new Error('mechanical package does not list execution segments');
    }
    const reviewTime = async artifact => {
      const review = await readJson(join(root, 'reviews', `${encodeURIComponent(artifact.lockedByReviewId)}.json`));
      const time = Date.parse(review.createdAt);
      if (!Number.isFinite(time)) throw new Error(`review time missing for ${artifact.id}`);
      return time;
    };

    const successors = new Map();
    for (const segment of packageBody.segments) {
      requireText(segment?.id, 'package segment id');
      if (successors.has(segment.id)) throw new Error(`mechanical package repeats segment ${segment.id}`);
      const matches = state.artifacts.filter(a => a.type === 'seedance_prompt' && a.path === segment.executionPrompt?.path);
      if (matches.length !== 1) throw new Error(`segment ${segment.id} prompt must match exactly one registered artifact`);
      const successor = matches[0];
      if (successor.segmentId || successor.scopeKey || successor.supersedesArtifactId || successor.sha256 !== segment.executionPrompt.sha256) {
        throw new Error(`segment ${segment.id} prompt is not the exact unscoped packaged revision`);
      }
      await verifyLockedArtifact(root, successor);
      successors.set(segment.id, { successor, time: await reviewTime(successor) });
    }

    const priors = new Map();
    for (const priorId of priorIds) {
      const prior = byId.get(priorId);
      if (!prior || prior.type !== 'seedance_prompt' || prior.segmentId || prior.scopeKey || prior.supersedesArtifactId) {
        throw new Error(`prior ${priorId} must be an unscoped legacy seedance_prompt`);
      }
      if ([...successors.values()].some(item => item.successor.id === priorId)) throw new Error(`prior ${priorId} is a packaged successor`);
      await verifyLockedArtifact(root, prior);
      const priorText = (await readFile(join(root, prior.path), 'utf8'));
      const directory = dirname(prior.path);
      const bound = [];
      for (const candidate of state.artifacts.filter(a => a.type === 'execution_package' && a.status === 'locked' && dirname(a.path) === directory)) {
        await verifyLockedArtifact(root, candidate);
        const body = await readJson(join(root, candidate.path));
        if (typeof body.segmentId === 'string' && typeof body.input?.prompt === 'string' && body.input.prompt.trim() === priorText.trim()) {
          bound.push({ packageId: candidate.id, packageSha256: candidate.sha256, segmentId: body.segmentId });
        }
      }
      const segments = [...new Set(bound.map(item => item.segmentId))];
      if (segments.length !== 1) throw new Error(`prior ${priorId} is not bound to exactly one segment by a locked package`);
      const segmentId = segments[0];
      const target = successors.get(segmentId);
      if (!target) throw new Error(`prior ${priorId} segment ${segmentId} is not in the mechanical package`);
      if (priors.has(segmentId)) throw new Error(`segment ${segmentId} has more than one prior; order is not proven`);
      if (prior.revision > target.successor.revision || await reviewTime(prior) >= target.time) {
        throw new Error(`prior ${priorId} was not reviewed before its packaged successor`);
      }
      priors.set(segmentId, { prior, bound });
    }

    const repairedState = structuredClone(state);
    const repairedById = new Map(repairedState.artifacts.map(a => [a.id, a]));
    const scoped = [];
    for (const [segmentId, { successor }] of successors) {
      repairedById.get(successor.id).segmentId = segmentId;
      const prior = priors.get(segmentId);
      if (prior) {
        repairedById.get(prior.prior.id).segmentId = segmentId;
        repairedById.get(successor.id).supersedesArtifactId = prior.prior.id;
      }
      scoped.push({ segmentId, successorId: successor.id, successorSha256: successor.sha256,
        priorId: prior?.prior.id ?? null, priorSha256: prior?.prior.sha256 ?? null, priorBoundBy: prior?.bound ?? [] });
    }
    repairedState.updatedAt = new Date().toISOString();
    assertProjectState(repairedState);
    const after = resolveCurrentArtifacts(repairedState.artifacts);
    const id = `mechanical-prompt-scope-repair-${randomUUID()}`;
    const path = `evidence/lineage-repairs/${id}.json`;
    const evidence = { schemaVersion: 1, id, kind: 'mechanical_prompt_scope_repair', actor: 'system',
      projectId: state.projectId, createdAt: repairedState.updatedAt, note: input.note,
      packageId: pkg.id, packageSha256: pkg.sha256, beforeError: beforeError.message, scoped,
      action: 'add segmentId from locked package bindings and link each packaged successor to its earlier same-segment prior',
      preservesFilesReviewsAndArtifacts: true,
      afterCurrentArtifactIds: after.current.map(a => a.id), afterSupersededArtifactIds: after.supersededIds,
      evidenceSha256: null };
    evidence.evidenceSha256 = evidenceSha256({ ...evidence, evidenceSha256: null });
    await commitJsonTransaction(root, id, [{ path: join(root, path), value: evidence }, { path: statePath, value: repairedState }]);
    return { repairId: id, evidencePath: path, scoped };
  });
}
