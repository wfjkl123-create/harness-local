import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, writeFile, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { initializeProject } from '../../src/services/project-service.js';
import { getResumeContext } from '../../src/services/resume-context-service.js';
import { runResumeContext } from '../../src/commands/resume-context.js';
import { writeJsonAtomic, readJson } from '../../src/storage/json-store.js';
import { claimTaskCheckpoint, failTaskCheckpoint } from '../../src/services/task-checkpoint-service.js';
import { sha256Text } from '../../src/storage/checksum.js';

import { NO_SYMLINK } from '../helpers/platform.js';
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'resume-context-'));
  await initializeProject(root, { projectId: 'RESUME', workflowVersion: 1 });
  return root;
}

async function snapshot(root, prefix = '') {
  const result = {};
  for (const item of await readdir(join(root, prefix), { withFileTypes: true })) {
    const path = join(prefix, item.name);
    if (item.isDirectory()) Object.assign(result, await snapshot(root, path));
    else result[path] = sha256Text(await readFile(join(root, path), 'utf8'));
  }
  return result;
}

test('resume does not initialize a ledger, recover pending transactions or mutate project bytes', async () => {
  const root = await fixture();
  await writeJsonAtomic(join(root, '.transactions', 'test-pending.json'), { id: 'test-pending', status: 'PENDING' });
  const before = await snapshot(root);
  const context = await getResumeContext(root);
  assert.equal(context.readOnly, true);
  assert.equal(context.next.blocked, true);
  assert.equal(context.next.actions[0].id, 'recover_transactions');
  assert.equal(context.rules.paidSubmissionAuthorized, false);
  assert.deepEqual(await snapshot(root), before);
});

test('paid failed and running checkpoints are resumed as evidence without retries or exposed owner tokens', async () => {
  const root = await fixture();
  const identity = { taskType: 'paid_video', inputs: { privateDetail: 'do-not-emit' }, codeVersion: 'test', policy: { paid: true, idempotent: false } };
  const first = await claimTaskCheckpoint(root, identity, { ownerId: 'test-owner', claimToken: 'private-claim' });
  await failTaskCheckpoint(root, first.taskKey, { ownerId: 'test-owner', claimToken: 'private-claim', error: 'private-error-do-not-emit' });
  await claimTaskCheckpoint(root, { ...identity, inputs: { version: 2 } }, { ownerId: 'other-owner', claimToken: 'other-claim' });
  const before = await snapshot(root);
  const context = await getResumeContext(root);
  assert.deepEqual(context.checkpoints.counts, { failed: 1, running: 1 });
  assert.equal(context.checkpoints.items.find(c => c.status === 'failed').disposition, 'no_automatic_paid_retry');
  assert.equal(context.checkpoints.items.find(c => c.status === 'running').disposition, 'inspect_existing_owner_do_not_duplicate');
  assert.doesNotMatch(JSON.stringify(context), /private-claim|other-claim|do-not-emit|private-error/);
  assert.deepEqual(await snapshot(root), before);
});

test('invalid checkpoint evidence is visible and cannot disappear as an empty history', async () => {
  const root = await fixture();
  await writeJsonAtomic(join(root, 'runs', 'checkpoints', 'bad.json'), { status: 'succeeded' });
  const context = await getResumeContext(root);
  assert.equal(context.checkpoints.invalid.length, 1);
  assert.equal(context.next.blocked, true);
  assert.equal(context.next.actions[0].id, 'inspect_context_evidence');
});

test('optional context evidence cannot follow symlinks outside the project', { skip: NO_SYMLINK }, async () => {
  const root = await fixture();
  const outside = await mkdtemp(join(tmpdir(), 'resume-outside-'));
  const file = join(outside, 'secret.json');
  await writeJsonAtomic(file, { private: 'must-not-read' });
  await symlink(file, join(root, 'brief', 'director-interview-v1.json'));
  await assert.rejects(() => getResumeContext(root), /escape project root/);
});

test('stale interview does not feed old answers back as confirmed facts', async () => {
  const root = await fixture();
  await writeJsonAtomic(join(root, 'brief', 'director-interview-v1.json'), {
    projectId: 'OLD', status: 'complete', questions: [{ id: 'wrong', required: true, answer: 'obsolete-answer' }]
  });
  const context = await getResumeContext(root);
  assert.equal(context.interview.status, 'stale');
  assert.equal(context.next.blocked, true);
  assert.doesNotMatch(JSON.stringify(context), /obsolete-answer/);
});

test('a concurrent registry change invalidates the assembled snapshot', async () => {
  const root = await fixture();
  await assert.rejects(() => getResumeContext(root, { determineNextActions: async () => {
    const state = await readJson(join(root, 'project-state.json'));
    state.phase = 'changed';
    await writeJsonAtomic(join(root, 'project-state.json'), state);
    return { blocked: false, actions: [] };
  } }), /project changed during context read/);
});

test('next evidence errors fail closed without leaking raw error contents', async () => {
  const root = await fixture();
  const context = await getResumeContext(root, { determineNextActions: async () => { throw new Error('private-url-and-credentials'); } });
  assert.equal(context.next.blocked, true);
  assert.equal(context.next.actions[0].id, 'repair_project_evidence');
  assert.doesNotMatch(JSON.stringify(context), /private-url-and-credentials/);
});

test('CLI requires a project and validates a supplied segment option', async () => {
  await assert.rejects(() => runResumeContext([]), /--project is required/);
  const root = await fixture();
  await assert.rejects(() => runResumeContext(['--project', root, '--segment']), /--segment requires/);
  const context = await runResumeContext(['--project', root]);
  assert.equal(context.kind, 'resume_context');
  assert.equal(context.interview.status, 'not_recorded');
});

test('oversized interview content is not dumped into context', async () => {
  const root = await fixture();
  await writeFile(join(root, 'brief', 'director-interview-v1.json'), JSON.stringify({ content: 'x'.repeat(600 * 1024) }));
  await assert.rejects(() => getResumeContext(root), /size limit/);
});

test('registry symlinks outside the project are rejected on both snapshot reads', { skip: NO_SYMLINK }, async () => {
  const { unlink } = await import('node:fs/promises');
  for (const replaceDuringRead of [false, true]) {
    const root = await fixture();
    const outside = await fixture();
    const replace = async () => {
      await unlink(join(root, 'project-state.json'));
      await symlink(join(outside, 'project-state.json'), join(root, 'project-state.json'));
    };
    if (!replaceDuringRead) await replace();
    await assert.rejects(() => getResumeContext(root, replaceDuringRead ? {
      determineNextActions: async () => { await replace(); return { blocked: false, actions: [] }; }
    } : {}), /escape project root/);
  }
});

test('mechanical route ignores obsolete interviews but preserves unrelated blockers and future creative checks', async () => {
  const root = await fixture();
  const state = await readJson(join(root, 'project-state.json'));
  state.workflowVersion = 2;
  state.ingressPolicyVersion = 'ingress-route-v1';
  state.routeDecision = { policyVersion: 'ingress-route-v1', harnessRequired: true, reason: 'video_input',
    inputTypes: ['video'], sourceVideoIds: ['source'], referenceRoleStatus: 'authority', executionClass: 'mechanical_asset_prompt' };
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  await writeFile(join(root, 'brief', 'director-interview-v1.json'), 'obsolete-invalid-json');
  const before = await snapshot(root);
  const context = await getResumeContext(root, { determineNextActions: async () => ({ blocked: false, actions: [{ id: 'prepare_mechanical_asset_prompt_package' }] }) });
  assert.equal(context.interview.status, 'not_applicable');
  assert.equal(context.interview.historicalFileRead, false);
  assert.equal(context.next.blocked, false);
  assert.deepEqual(await snapshot(root), before);
  const blocked = await getResumeContext(root, { determineNextActions: async () => ({ blocked: true, actions: [{ id: 'reconcile_libtv_video_run' }] }) });
  assert.equal(blocked.next.blocked, true);
  assert.equal(blocked.next.actions[0].id, 'reconcile_libtv_video_run');
  state.routeDecision.executionClass = 'creative_production';
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  await assert.rejects(getResumeContext(root), /valid JSON/);
});
