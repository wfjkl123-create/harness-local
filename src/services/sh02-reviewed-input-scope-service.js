import { join, resolve } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { readJson } from '../storage/json-store.js';
import { sha256File } from '../storage/checksum.js';
import { withProjectLock } from '../storage/project-lock.js';
import { recoverJsonTransactions, commitJsonTransaction } from '../storage/transaction-journal.js';
import { readFile } from 'node:fs/promises';

const PROJECT = 'nanjiren-family-leakage-ad-20260930';
const BASE = 'planning/sh02-node-preparation-20261012';
export const SH02_SCOPE_ENDPOINTS = Object.freeze([
  ['sh02-first-real-product-v28-r4-crop-r5', '4f8b67b7e11f8b789d2083120ae595b7bb564d4cff91bde3ed7e476ab305a14b', 'review-8876bdd8-3049-4fe6-a3c6-543d7005eebc'],
  ['sh02-end-real-product-v28-r4-crop-r5', 'b9fc3b9701de9d36a3fb98f441a5142fefb5d906fd38d14d132e617d808cc9df', 'review-b1fd1519-47d9-4c98-b443-4886756426de']
]);
const QUOTE = '湿痕这版通过，失败上限改成4次，包含历史2次。接着做后面的剧情，把下一段节点准备好给我审阅。';
const SCOPE = 'SH02 exact reviewed first/last image inputs for 15s 480p node preparation only; no paid submission or dynamic-video acceptance';
function requireValue(value, message) { if (!value) throw new Error(message); }

// Pure preflight is intentionally usable with isolated fixtures: no external account,
// platform, project mutation or credentials are involved.
export function reviewedSh02ScopePreflight(state, human, audit, page, reviews, actualShas) {
  requireValue(state.projectId === PROJECT, 'SH02 scope project mismatch');
  requireValue(human.kind === 'human_current_decision' && human.quote === QUOTE
    && human.failureCap === 4 && human.historicalFailures === 2
    && human.nextNodePreparationAuthorized === true && human.paidSubmissionAuthorized === false,
  'SH02 scope current human decision mismatch');
  requireValue(audit.kind === 'independent_sh02_runtime_scope_fidelity_audit'
    && audit.decision === 'AUTHORIZED_SCOPE_FOR_NODE_PREPARATION_WITH_OFFICIAL_RUNTIME_POLICY_RECONCILIATION_REQUIRED'
    && audit.platformMutation === false && audit.paidSubmission === false,
  'SH02 scope independent evidence mismatch');
  requireValue(page.includes('通过后继续提示词与画布准备') && page.includes('第二场'), 'SH02 historical Gate3 preparation scope missing');
  requireValue(audit.gate3PageSha256 === createHash('sha256').update(page).digest('hex'),
    'SH02 historical Gate3 page checksum changed');
  return SH02_SCOPE_ENDPOINTS.map(([id, sha, reviewId]) => {
    const a = state.artifacts.find(a => a.id === id);
    const r = reviews.find(r => r.id === reviewId);
    const seen = audit.assets.find(a => a.id === id);
    requireValue(a?.status === 'locked' && a.segmentId === 'segment-002' && a.revision === 1
      && a.sha256 === sha && actualShas[id] === sha && a.lockedByReviewId === reviewId
      && a.path === `assets/generated/asset-completion-v28/${id}.png`, `SH02 endpoint identity/SHA mismatch: ${id}`);
    requireValue(r?.actor === 'human' && r.decision === 'approved' && r.artifactId === id
      && r.artifactSha256 === sha && r.submittedArtifactSha256 === sha, `SH02 exact human approval mismatch: ${id}`);
    requireValue(seen?.registeredSha256 === sha && seen.actualSha256 === sha && seen.shaMatches === true,
      `SH02 independent endpoint mismatch: ${id}`);
    requireValue(a.runtimeUsable === false && a.runtimeFrameApproved === false,
      `SH02 dynamic usability must remain unaccepted: ${id}`);
    if (a.generationInputAllowed === true) {
      requireValue(a.generationInputPermissionScope === SCOPE && a.approvedScopeEvidence?.kind === 'sh02_reviewed_input_scope_v1',
        `SH02 eligibility was changed without scoped evidence: ${id}`);
      return { id, changed: false, before: a, after: a };
    }
    requireValue(a.generationInputAllowed === false, `SH02 unexpected eligibility: ${id}`);
    return { id, changed: true, before: a, after: { ...a, generationInputAllowed: true,
      generationInputPermissionScope: SCOPE } };
  });
}

export async function reconcileReviewedSh02InputScope(root) {
  root = resolve(root);
  return withProjectLock(root, async () => {
    await recoverJsonTransactions(root);
    const state = await readJson(join(root, 'project-state.json'));
    const human = await readJson(join(root, BASE, 'human-decision.json'));
    const audit = await readJson(join(root, BASE, 'scope-fidelity-audit.json'));
    const pagePath = '.lavish/gate3-assets-completion-v28/index.html';
    const page = await readFile(join(root, pagePath), 'utf8');
    const reviews = await Promise.all(SH02_SCOPE_ENDPOINTS.map(([, , id]) => readJson(join(root, 'reviews', `${id}.json`))));
    const actualShas = Object.fromEntries(await Promise.all(SH02_SCOPE_ENDPOINTS.map(async ([id]) => [id,
      await sha256File(join(root, `assets/generated/asset-completion-v28/${id}.png`))])));
    const changes = reviewedSh02ScopePreflight(state, human, audit, page, reviews, actualShas);
    if (changes.every(c => !c.changed)) return { status: 'ALREADY_RECONCILED', paidSubmission: false, endpointIds: changes.map(c => c.id) };
    const id = `sh02-input-scope-${randomUUID()}`;
    const evidence = { kind: 'sh02_reviewed_input_scope_v1', id, createdAt: new Date().toISOString(),
      humanQuote: human.quote, paidSubmission: false, dynamicVideoAccepted: false,
      bindings: await Promise.all([`${BASE}/human-decision.json`, `${BASE}/scope-fidelity-audit.json`, pagePath,
        ...SH02_SCOPE_ENDPOINTS.map(([, , r]) => `reviews/${r}.json`)].map(async path => ({ path, sha256: await sha256File(join(root, path)) }))),
      endpoints: changes.map(c => ({ id: c.id, sha256: c.before.sha256, path: c.before.path,
        revision: c.before.revision, lockedByReviewId: c.before.lockedByReviewId })) };
    for (const c of changes.filter(c => c.changed)) {
      c.after.approvedScopeEvidence = { kind: evidence.kind, id, path: `evidence/sh02-input-scopes/${id}.json` };
      state.artifacts[state.artifacts.findIndex(a => a.id === c.id)] = c.after;
    }
    state.updatedAt = evidence.createdAt;
    await commitJsonTransaction(root, id, [
      { path: `versions/sh02-input-scope/${id}.before.json`, value: { projectId: PROJECT, artifacts: changes.map(c => c.before) } },
      { path: `evidence/sh02-input-scopes/${id}.json`, value: evidence },
      { path: 'project-state.json', value: state }
    ]);
    return { status: 'RECONCILED', evidence, paidSubmission: false, dynamicVideoAccepted: false };
  });
}
