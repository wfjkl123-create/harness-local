import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { reviewedSh02ScopePreflight, SH02_SCOPE_ENDPOINTS } from '../src/services/sh02-reviewed-input-scope-service.js';

function fixture() {
  const state = { projectId: 'nanjiren-family-leakage-ad-20260930', artifacts: SH02_SCOPE_ENDPOINTS.map(([id, sha, r]) => ({
    id, sha256: sha, path: `assets/generated/asset-completion-v28/${id}.png`, segmentId: 'segment-002',
    revision: 1, status: 'locked', lockedByReviewId: r, generationInputAllowed: false,
    runtimeUsable: false, runtimeFrameApproved: false, runtimeAllowed: false })) };
  const human = { kind: 'human_current_decision', quote: '湿痕这版通过，失败上限改成4次，包含历史2次。接着做后面的剧情，把下一段节点准备好给我审阅。',
    failureCap: 4, historicalFailures: 2, nextNodePreparationAuthorized: true, paidSubmissionAuthorized: false };
  const audit = { kind: 'independent_sh02_runtime_scope_fidelity_audit',
    decision: 'AUTHORIZED_SCOPE_FOR_NODE_PREPARATION_WITH_OFFICIAL_RUNTIME_POLICY_RECONCILIATION_REQUIRED',
    platformMutation: false, paidSubmission: false,
    gate3PageSha256: createHash('sha256').update('第二场；通过后继续提示词与画布准备').digest('hex'),
    assets: SH02_SCOPE_ENDPOINTS.map(([id, sha]) => ({ id, registeredSha256: sha, actualSha256: sha, shaMatches: true })) };
  const reviews = SH02_SCOPE_ENDPOINTS.map(([id, sha, r]) => ({ id: r, artifactId: id, actor: 'human', decision: 'approved', artifactSha256: sha, submittedArtifactSha256: sha }));
  const actualShas = Object.fromEntries(SH02_SCOPE_ENDPOINTS.map(([id, sha]) => [id, sha]));
  return [state, human, audit, '第二场；通过后继续提示词与画布准备', reviews, actualShas];
}
test('isolated metadata upgrade preserves pixels, IDs, dynamic limitations and is idempotent', () => {
  const f = fixture(); const before = structuredClone(f[0]); const changes = reviewedSh02ScopePreflight(...f);
  assert.deepEqual(f[0], before, 'pure preflight must not mutate fixture');
  f[0].artifacts = changes.map(c => ({ ...c.after, approvedScopeEvidence: { kind: 'sh02_reviewed_input_scope_v1' } }));
  for (const a of f[0].artifacts) {
    const old = before.artifacts.find(x => x.id === a.id);
    for (const k of ['id', 'path', 'sha256', 'revision', 'lockedByReviewId', 'runtimeAllowed', 'runtimeUsable', 'runtimeFrameApproved']) assert.deepEqual(a[k], old[k]);
    assert.equal(a.generationInputAllowed, true);
  }
  assert.ok(reviewedSh02ScopePreflight(...f).every(c => !c.changed));
});
test('rejects wrong project, unapproved human decision, SHA drift and mismatched approval', () => {
  for (const change of [f => { f[0].projectId = 'other'; }, f => { f[1].nextNodePreparationAuthorized = false; },
    f => { f[5][SH02_SCOPE_ENDPOINTS[0][0]] = '0'.repeat(64); }, f => { f[4][0].actor = 'system'; },
    f => { f[2].gate3PageSha256 = '0'.repeat(64); }]) {
    const f = fixture(); change(f); assert.throws(() => reviewedSh02ScopePreflight(...f));
  }
});
test('refuses previously unconstrained true input flag and dynamic-pass escalation', () => {
  const a = fixture(); a[0].artifacts[0].generationInputAllowed = true;
  assert.throws(() => reviewedSh02ScopePreflight(...a), /without scoped evidence/);
  const b = fixture(); b[0].artifacts[0].runtimeUsable = true;
  assert.throws(() => reviewedSh02ScopePreflight(...b), /unaccepted/);
});
