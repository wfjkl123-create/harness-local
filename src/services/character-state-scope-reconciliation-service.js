import { randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { assertProjectState } from '../domain/project-state.js';
import { resolveCurrentArtifacts } from '../domain/current-artifact.js';
import { readJson } from '../storage/json-store.js';
import { sha256File } from '../storage/checksum.js';
import { withProjectLock } from '../storage/project-lock.js';
import { commitJsonTransaction, recoverJsonTransactions } from '../storage/transaction-journal.js';
import { verifyArtifactFile, verifyLockedArtifact } from './artifact-file-service.js';

// One recovery, not an inferred migration of historical character lineages.
export const CHARACTER_SCOPE_RECOVERY_PROJECT = 'pencil-woman-aging-orbit45-20261019';
export const CHARACTER_SCOPE_RECOVERY_IDS = Object.freeze([
  'state-young-confident-front', 'state-young-confident-45', 'state-aged-listless-45'
]);
const ensure = (value, message) => { if (!value) throw new Error(message); };

async function inspect(root) {
  const state = assertProjectState(await readJson(join(root, 'project-state.json')));
  ensure(state.projectId === CHARACTER_SCOPE_RECOVERY_PROJECT, 'character scope recovery project mismatch');
  const plan = resolveCurrentArtifacts(state.artifacts.filter(a => a.type === 'story_plan')).current[0];
  ensure(plan, 'current locked story plan required');
  const planFile = await verifyLockedArtifact(root, plan);
  const story = await readJson(planFile.path);
  const declarations = story.assetScope?.requiredBeforeGate3;
  ensure(Array.isArray(declarations), 'story plan assetScope.requiredBeforeGate3 required');
  const states = state.artifacts.filter(a => a.type === 'character_story_state');
  ensure(states.length === CHARACTER_SCOPE_RECOVERY_IDS.length
    && states.every(a => CHARACTER_SCOPE_RECOVERY_IDS.includes(a.id)), 'unexpected character state IDs; recovery refuses unlisted IDs');
  const changes = [];
  for (const id of CHARACTER_SCOPE_RECOVERY_IDS) {
    const asset = states.find(a => a.id === id);
    ensure(asset, `missing character state ${id}`);
    // Match a whole declared ID followed by its description, never a substring.
    ensure(declarations.filter(d => typeof d === 'string' && (d === id || d.startsWith(`${id}：`) || d.startsWith(`${id}:`))).length === 1,
      `state ID not explicitly declared once in locked story plan: ${id}`);
    ensure(asset.characterId === 'woman-a' && asset.mediaKind === 'image' && asset.revision === 1
      && asset.path === `assets/images/${id}-v2.png` && asset.status === 'awaiting_review'
      && !asset.supersedesArtifactId && !asset.invalidatedByScopeRevisionId,
    `unexpected state image, revision, lineage or review status: ${id}`);
    ensure(asset.scopeKey === undefined || asset.scopeKey === id, `conflicting scopeKey for ${id}`);
    await verifyArtifactFile(root, asset);
    if (asset.reviewRequest) ensure(asset.reviewRequest.artifactId === id
      && asset.reviewRequest.artifactRevision === asset.revision && asset.reviewRequest.artifactSha256 === asset.sha256,
    `review request binding mismatch: ${id}`);
    if (asset.scopeKey === undefined) changes.push({ artifactId: id, scopeKey: id, path: asset.path, sha256: asset.sha256 });
  }
  const next = structuredClone(state);
  for (const change of changes) next.artifacts.find(a => a.id === change.artifactId).scopeKey = change.scopeKey;
  assertProjectState(next);
  const current = resolveCurrentArtifacts(next.artifacts).current;
  ensure(CHARACTER_SCOPE_RECOVERY_IDS.every(id => current.some(a => a.id === id)), 'recovered character states must all be current');
  return { state, next, changes, storyPlanId: plan.id, storyPlanSha256: plan.sha256 };
}

export async function reconcileCharacterStateScopes(root, { apply = false } = {}) {
  root = resolve(root);
  const perform = async () => {
    const context = await inspect(root);
    const result = { status: context.changes.length ? (apply ? 'RECONCILED' : 'DRY_RUN') : 'ALREADY_RECONCILED',
      projectId: context.state.projectId, changes: context.changes,
      storyPlanId: context.storyPlanId, storyPlanSha256: context.storyPlanSha256,
      approvalsChanged: false, generationSubmitted: false };
    if (!apply || !context.changes.length) return result;
    const id = `character-state-scopes-${randomUUID()}`;
    const snapshotPath = `versions/character-state-scopes/${id}.before.json`;
    const evidencePath = `evidence/character-state-scopes/${id}.json`;
    const evidence = { ...result, id, kind: 'character_state_scope_reconciliation', recordedAt: new Date().toISOString(),
      previousStateSha256: await sha256File(join(root, 'project-state.json')), snapshotPath };
    await commitJsonTransaction(root, id, [
      { path: join(root, snapshotPath), value: context.state },
      { path: join(root, evidencePath), value: evidence },
      { path: join(root, 'project-state.json'), value: context.next }
    ]);
    return { ...result, snapshotPath, evidencePath };
  };
  if (apply) return withProjectLock(root, async () => { await recoverJsonTransactions(root); return perform(); });
  // Dry-run must not replay pending writes or even create a mutation lock.
  const journals = await readdir(join(root, '.transactions')).catch(e => e.code === 'ENOENT' ? [] : Promise.reject(e));
  for (const name of journals.filter(n => n.endsWith('.json') && !n.startsWith('._'))) {
    ensure((await readJson(join(root, '.transactions', name))).status !== 'PENDING', 'pending transaction requires recovery before dry-run');
  }
  return perform();
}
