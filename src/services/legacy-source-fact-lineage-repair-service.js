import { createHash, randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { assertProjectState } from '../domain/project-state.js';
import { currentArtifactsOf } from '../domain/current-artifact.js';
import { assertSourceFactAnalysis } from '../domain/source-fact-analysis.js';
import { verifyLockedArtifact } from './artifact-file-service.js';
import { readJson } from '../storage/json-store.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';
import { withProjectLock } from '../storage/project-lock.js';

function text(value, field) {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError(`${field} must be a non-empty string`);
  return value.trim();
}

function sha256(value, field) {
  const normalized = text(value, field);
  if (!/^[a-f0-9]{64}$/.test(normalized)) throw new TypeError(`${field} must be a lowercase SHA-256`);
  return normalized;
}

function sameRange(left, right) {
  return Array.isArray(left) && left.length === 2
    && Number.isFinite(left[0]) && Number.isFinite(left[1])
    && left[0] === right.startSec && left[1] === right.endSec;
}

function assertLegacySourceFactEnvelope(value, successor) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('legacy source fact file must be an object');
  if (value.kind !== 'source_fact_analysis') throw new Error('legacy source fact file does not use the retired source_fact_analysis envelope');
  const authority = value.sourceAuthority;
  if (!authority || typeof authority !== 'object' || Array.isArray(authority)) throw new Error('legacy source fact file lacks sourceAuthority');
  if (text(authority.artifactId, 'legacy sourceAuthority.artifactId') !== successor.referenceVideo.artifactId
    || sha256(authority.sha256, 'legacy sourceAuthority.sha256') !== successor.referenceVideo.artifactSha256
    || !sameRange(authority.range, successor.sourceRange)) {
    throw new Error('legacy source fact authority does not exactly match the typed successor');
  }
}

function evidenceSha256(value) {
  return createHash('sha256').update(`${JSON.stringify(value, null, 2)}\n`).digest('hex');
}

/**
 * Retires one pre-schema source-fact artifact in favor of an already-locked
 * adaptive_source_analysis artifact with the same source authority.  The
 * content files and their checksums are untouched; only canonical lineage is
 * repaired and evidenced transactionally.
 */
export async function repairLegacySourceFactLineage(root, input) {
  root = resolve(root);
  const successorArtifactId = text(input?.successorArtifactId, 'successorArtifactId');
  const legacyArtifactId = text(input?.legacyArtifactId, 'legacyArtifactId');
  const note = text(input?.note, 'note');

  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const statePath = join(root, 'project-state.json');
    const state = assertProjectState(await readJson(statePath));
    const successorIndex = state.artifacts.findIndex(item => item.id === successorArtifactId);
    const legacyIndex = state.artifacts.findIndex(item => item.id === legacyArtifactId);
    if (successorIndex === -1 || legacyIndex === -1) throw new Error('both successorArtifactId and legacyArtifactId must exist');
    const successorArtifact = state.artifacts[successorIndex];
    const legacyArtifact = state.artifacts[legacyIndex];
    if (successorArtifact.type !== 'source_fact_analysis' || legacyArtifact.type !== 'source_fact_analysis') {
      throw new Error('legacy source-fact lineage repair requires two source_fact_analysis artifacts');
    }
    if (successorArtifact.status !== 'locked' || legacyArtifact.status !== 'locked') {
      throw new Error('legacy source-fact lineage repair requires both artifacts to be locked');
    }
    if (successorArtifact.supersedesArtifactId !== undefined) {
      throw new Error('typed successor already has a supersession pointer');
    }

    const successorFile = await verifyLockedArtifact(root, successorArtifact);
    const legacyFile = await verifyLockedArtifact(root, legacyArtifact);
    const successor = assertSourceFactAnalysis(await readJson(successorFile.path));
    const legacy = await readJson(legacyFile.path);
    try {
      assertSourceFactAnalysis(legacy);
      throw new Error('legacy source fact is already a valid adaptive_source_analysis artifact');
    } catch (error) {
      if (error.message === 'legacy source fact is already a valid adaptive_source_analysis artifact') throw error;
    }
    assertLegacySourceFactEnvelope(legacy, successor);

    const beforeCurrent = currentArtifactsOf(state.artifacts, item => item.type === 'source_fact_analysis' && item.status === 'locked');
    if (beforeCurrent.some(item => ![successorArtifactId, legacyArtifactId].includes(item.id))) {
      throw new Error('legacy source-fact lineage repair refuses to hide additional current source facts');
    }
    const repairedState = structuredClone(state);
    repairedState.artifacts[successorIndex] = {
      ...successorArtifact,
      supersedesArtifactId: legacyArtifactId
    };
    repairedState.updatedAt = new Date().toISOString();
    assertProjectState(repairedState);
    const afterCurrent = currentArtifactsOf(repairedState.artifacts, item => item.type === 'source_fact_analysis' && item.status === 'locked');
    if (afterCurrent.length !== 1 || afterCurrent[0].id !== successorArtifactId) {
      throw new Error('legacy source-fact lineage repair did not leave exactly one typed current source fact');
    }

    const repairId = `source-fact-lineage-repair-${randomUUID()}`;
    const evidence = {
      schemaVersion: 1,
      id: repairId,
      kind: 'legacy_source_fact_lineage_repair',
      projectId: state.projectId,
      createdAt: repairedState.updatedAt,
      actor: 'system',
      note,
      legacyArtifact: {
        id: legacyArtifact.id,
        sha256: legacyFile.sha256,
        path: legacyArtifact.path,
        retiredEnvelopeKind: legacy.kind
      },
      typedSuccessor: {
        id: successorArtifact.id,
        sha256: successorFile.sha256,
        path: successorArtifact.path,
        analysisMode: successor.analysisMode,
        sourceVideo: successor.referenceVideo,
        sourceRange: successor.sourceRange
      },
      beforeCurrentArtifactIds: beforeCurrent.map(item => item.id).sort(),
      afterCurrentArtifactIds: afterCurrent.map(item => item.id),
      evidenceSha256: null
    };
    evidence.evidenceSha256 = evidenceSha256({ ...evidence, evidenceSha256: null });
    await commitJsonTransaction(root, repairId, [
      { path: join(root, 'evidence', 'lineage-repairs', `${repairId}.json`), value: evidence },
      { path: statePath, value: repairedState }
    ]);
    return {
      repairId,
      successorArtifactId,
      legacyArtifactId,
      evidencePath: `evidence/lineage-repairs/${repairId}.json`,
      evidenceSha256: evidence.evidenceSha256,
      currentSourceFactArtifactId: afterCurrent[0].id
    };
  });
}
