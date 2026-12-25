import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { sha256File } from '../../src/storage/checksum.js';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';
import { resolveCurrentArtifacts } from '../../src/domain/current-artifact.js';
import { runReconcileCharacterStateScopes } from '../../src/commands/reconcile-character-state-scopes.js';
import { CHARACTER_SCOPE_RECOVERY_PROJECT, CHARACTER_SCOPE_RECOVERY_IDS as IDS, reconcileCharacterStateScopes } from '../../src/services/character-state-scope-reconciliation-service.js';

async function fixture(t, declarations = IDS.map(id => `${id}：state description`)) {
  const root = await mkdtemp(join(tmpdir(), 'character-scopes-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'assets/images'), { recursive: true });
  await mkdir(join(root, 'reviews'));
  await writeJsonAtomic(join(root, 'story.json'), { assetScope: { requiredBeforeGate3: declarations } });
  const plan = { id: 'story-plan-v1', type: 'story_plan', revision: 1, status: 'locked', path: 'story.json',
    sha256: await sha256File(join(root, 'story.json')), lockedByReviewId: 'story-review' };
  await writeJsonAtomic(join(root, 'reviews/story-review.json'), { id: 'story-review', actor: 'human', decision: 'approved', artifactId: plan.id, artifactSha256: plan.sha256 });
  const states = [];
  for (const id of IDS) {
    const path = `assets/images/${id}-v2.png`;
    await writeFile(join(root, path), Buffer.from(`fixture image bytes ${id}`));
    const sha256 = await sha256File(join(root, path));
    states.push({ id, type: 'character_story_state', characterId: 'woman-a', mediaKind: 'image', path, sha256, revision: 1, status: 'awaiting_review',
      reviewRequest: { id: `request-${id}`, artifactId: id, artifactRevision: 1, artifactSha256: sha256 } });
  }
  const state = { projectId: CHARACTER_SCOPE_RECOVERY_PROJECT, phase: 'asset_review', activeSegmentId: null, blockedReason: null,
    updatedAt: '2026-10-19T00:00:00Z', artifacts: [plan, ...states], paidAuthorizations: [{ fingerprint: 'unchanged' }] };
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  return { root, state };
}

test('CLI defaults to read-only; apply adds only exact declared scopes, preserves approvals, and is idempotent', async t => {
  const { root, state } = await fixture(t);
  const before = await readFile(join(root, 'project-state.json'), 'utf8');
  const dirs = await readdir(root);
  assert.throws(() => resolveCurrentArtifacts(state.artifacts), /ambiguous current/);
  const preview = await runReconcileCharacterStateScopes(['--project', root]);
  assert.equal(preview.status, 'DRY_RUN');
  assert.deepEqual(preview.changes.map(c => [c.artifactId, c.scopeKey]), IDS.map(id => [id, id]));
  assert.equal(await readFile(join(root, 'project-state.json'), 'utf8'), before);
  assert.deepEqual(await readdir(root), dirs);
  const result = await runReconcileCharacterStateScopes(['--project', root, '--apply']);
  const after = await readJson(join(root, 'project-state.json'));
  const expected = structuredClone(state);
  for (const asset of expected.artifacts.filter(a => a.type === 'character_story_state')) asset.scopeKey = asset.id;
  assert.deepEqual(after, expected);
  assert.deepEqual(resolveCurrentArtifacts(after.artifacts).current.map(a => a.id).sort(), [state.artifacts[0].id, ...IDS].sort());
  assert.deepEqual(await readJson(join(root, result.snapshotPath)), state);
  const evidence = await readJson(join(root, result.evidencePath));
  assert.equal(evidence.approvalsChanged, false);
  assert.equal(evidence.generationSubmitted, false);
  assert.equal(evidence.previousStateSha256, await sha256File(join(root, result.snapshotPath)));
  const committed = await readFile(join(root, 'project-state.json'), 'utf8');
  assert.equal((await reconcileCharacterStateScopes(root, { apply: true })).status, 'ALREADY_RECONCILED');
  assert.equal(await readFile(join(root, 'project-state.json'), 'utf8'), committed);
  assert.equal((await readdir(join(root, 'evidence/character-state-scopes'))).length, 1);
});

test('refuses changed image bytes without changing state or reviews', async t => {
  const { root } = await fixture(t);
  const before = await readFile(join(root, 'project-state.json'), 'utf8');
  await writeFile(join(root, `assets/images/${IDS[0]}-v2.png`), 'changed');
  await assert.rejects(reconcileCharacterStateScopes(root, { apply: true }), /checksum changed/);
  assert.equal(await readFile(join(root, 'project-state.json'), 'utf8'), before);
  assert.deepEqual(await readdir(join(root, 'reviews')), ['story-review.json']);
});

test('rejects a substring declaration and unlisted artifact IDs', async t => {
  const { root, state } = await fixture(t, [`${IDS[0]}-extra：not the exact ID`, ...IDS.slice(1)]);
  await assert.rejects(reconcileCharacterStateScopes(root), /not explicitly declared/);
  state.artifacts[1].id = 'unlisted-state';
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  await assert.rejects(reconcileCharacterStateScopes(root, { apply: true }), /unlisted IDs/);
});

test('rejects a conflicting scope and an altered locked story file', async t => {
  const { root, state } = await fixture(t);
  state.artifacts[1].scopeKey = 'other';
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  await assert.rejects(reconcileCharacterStateScopes(root), /conflicting scopeKey/);
  await writeFile(join(root, 'story.json'), '{}');
  await assert.rejects(reconcileCharacterStateScopes(root), /checksum changed/);
});
