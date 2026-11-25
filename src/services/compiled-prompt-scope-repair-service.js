// Repairs hash-bound compiled scope metadata without changing prompt files or reviews.
import { randomUUID, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { assertProjectState } from '../domain/project-state.js';
import { resolveCurrentArtifacts } from '../domain/current-artifact.js';
import { inspectArtifactFile, verifyLockedArtifact } from './artifact-file-service.js';
import { readJson } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';

const requireValue = (value, message) => { if (!value) throw new Error(message); };
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

// Restore only metadata proved by an already locked execution package.
export async function repairSingleCompiledPromptMissingScope(root, { inputPath, note }) {
  root = resolve(root);
  requireValue(typeof note === 'string' && note.trim(), 'repair note required');
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const inputFile = await inspectArtifactFile(root, inputPath);
    const input = await readJson(inputFile.path);
    requireValue(input.kind === 'single_compiled_prompt_missing_scope_v1', 'invalid repair input');
    const statePath = join(root, 'project-state.json');
    const originalBytes = await readFile(statePath);
    requireValue(sha(originalBytes) === input.expectedStateSha256, 'project state changed since repair proposal');
    const state = assertProjectState(JSON.parse(originalBytes));
    const compiled = state.artifacts.find(a => a.id === input.compiledId);
    const source = state.artifacts.find(a => a.id === input.sourceId);
    const descriptor = state.artifacts.find(a => a.id === input.packageId);
    requireValue(compiled && source && descriptor && compiled.type === 'seedance_prompt'
      && source.type === 'seedance_prompt' && descriptor.type === 'execution_package'
      && compiled.segmentId && compiled.segmentId === source.segmentId && descriptor.segmentId === source.segmentId
      && compiled.revision === source.revision && descriptor.revision === compiled.revision
      && compiled.promptStage === undefined && compiled.scopeKey === undefined
      && compiled.supersedesArtifactId === undefined && !compiled.canonicalAuthorEventId
      && source.canonicalAuthorEventId && source.canonicalAuthorOutputSha256 === source.sha256
      && !['compiled', 'compiled_execution'].includes(source.promptStage) && source.scopeKey === undefined
      && [compiled, source].every(a => !a.sceneId && !a.characterId && !a.productId
        && !a.invalidatedByScopeRevisionId), 'exact unscoped compiled/source pair required');
    for (const a of [compiled, source, descriptor]) await verifyLockedArtifact(root, a);
    requireValue(compiled.sha256 === input.expectedCompiledSha256 && source.sha256 === input.expectedSourceSha256
      && descriptor.sha256 === input.expectedPackageSha256, 'repair artifact binding mismatch');
    const pkg = await readJson(join(root, descriptor.path));
    requireValue(pkg.promptPath === compiled.path && pkg.sourcePromptPath === source.path
      && pkg.compiledBodySha256 === compiled.sha256 && pkg.executionPromptSha256 === compiled.sha256
      && pkg.sourceBodySha256 === source.sha256
      && pkg.governanceBindings?.seedancePrompt?.id === source.id
      && pkg.governanceBindings.seedancePrompt.sha256 === source.sha256
      && pkg.governanceBindings.seedancePrompt.lockedByReviewId === source.lockedByReviewId,
      'locked package does not prove the exact compiled/source roles');
    let beforeError;
    try { resolveCurrentArtifacts(state.artifacts); } catch (error) { beforeError = error.message; }
    requireValue(beforeError === `ambiguous current seedance_prompt|${compiled.segmentId}||||: revision ${compiled.revision} is duplicated`,
      'repair requires the exact missing compiled-scope ambiguity');
    const repaired = structuredClone(state);
    const target = repaired.artifacts.find(a => a.id === compiled.id);
    target.promptStage = 'compiled_execution';
    target.scopeKey = 'compiled_execution';
    repaired.updatedAt = new Date().toISOString();
    assertProjectState(repaired);
    const after = resolveCurrentArtifacts(repaired.artifacts);
    requireValue(after.current.some(a => a.id === compiled.id) && after.current.some(a => a.id === source.id),
      'repair must preserve both current source and compiled execution');
    const id = `single-compiled-scope-repair-${randomUUID()}`;
    const evidencePath = `evidence/lineage-repairs/${id}.json`;
    const evidence = { kind: 'single_compiled_prompt_missing_scope_repair_v1', id, actor: 'system',
      projectId: state.projectId, createdAt: repaired.updatedAt, note: note.trim(), inputPath,
      inputSha256: inputFile.sha256, compiledId: compiled.id, sourceId: source.id, packageId: descriptor.id,
      beforeError, beforeDescriptor: compiled, afterDescriptor: target, originalState: state,
      originalStateSha256: input.expectedStateSha256, changedFields: ['promptStage', 'scopeKey'],
      preservesFilesReviewsAndArtifacts: true, restoresPaidApproval: false, triggersGeneration: false };
    await commitJsonTransaction(root, id, [
      { path: join(root, evidencePath), value: evidence }, { path: statePath, value: repaired }
    ]);
    return { repairId: id, evidencePath, compiledId: compiled.id, changedFields: evidence.changedFields };
  });
}
