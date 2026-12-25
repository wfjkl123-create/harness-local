import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';
import { authorizeLibTvAdditionalAttempt, additionalAttemptClaimWrites, additionalAttemptSnapshotSha } from '../../src/services/libtv-additional-attempt-service.js';
import { commitJsonTransaction } from '../../src/storage/transaction-journal.js';
import { withProjectLock } from '../../src/storage/project-lock.js';

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'informed-additional-attempt-'));
  await mkdir(join(root, 'reviews')); await mkdir(join(root, 'runs'));
  const owner = { status: 'UNCERTAIN', runId: 'old-run', updatedAt: 'unchanged' };
  const oldRun = { id: 'old-run', status: 'UNCERTAIN', paidApprovalId: 'old-approval', nodeKey: 'old-node',
    fingerprint: { sha256: 'a'.repeat(64), generationContract: { model: 'Seedance 2.0 Fast VIP' } } };
  const oldApproval = { id: 'old-approval', maxPaidAttempts: 1, consumedByRunId: 'old-run' };
  const fingerprint = { sha256: 'b'.repeat(64), generationContract: { model: 'Wan 3.0' } };
  const approval = { id: 'new-approval', kind: 'paid_generation_approval', actor: 'human', decision: 'approved', executor: 'libtv',
    maxPaidAttempts: 1, preparedNodeKey: 'new-node', canvasPreparationRunId: 'prep', fingerprint };
  const prep = { id: 'prep', nodeKey: 'new-node', status: 'READY_FOR_USER_CANVAS_GENERATION', paidGenerationTriggered: false,
    fingerprint, taskId: null, outputs: [], verification: { diffs: [], snapshot: { model: 'Wan 3.0', images: ['1','2','3','4','5'] } } };
  for (const [file, value] of [['runs/libtv-video-owner.json', owner], ['runs/old-run.json', oldRun], ['reviews/old-approval.json', oldApproval],
    ['reviews/new-approval.json', approval], ['runs/prep.json', prep]]) await writeJsonAtomic(join(root,file),value);
  const rawRequest = { nodeKey: 'new-node', params: { model: 'Wan 3.0', settings: { resolution: '480P', duration: 4 } }, inputs: ['1','2','3','4','5'] };
  const input = { priorRunId: 'old-run', paidApprovalId: 'new-approval', preparedNodeKey: 'new-node', canvasPreparationRunId: 'prep',
    rawRequest, rawRequestFingerprint: additionalAttemptSnapshotSha(rawRequest), acceptPossiblePriorCharge: true, maxAdditionalAttempts: 1,
    note: 'Human reviewed current node and accepted exactly one extra attempt despite possible old charge.' };
  return { root, owner, oldRun, oldApproval, approval, prep, input, current: { fingerprint } };
}
const claim = (f, grant, overrides = {}) => additionalAttemptClaimWrites(f.root, { owner: f.owner, input: { ...f.input, additionalAttemptGrantId: grant.id },
  current: f.current, approval: f.approval, runId: 'new-run', now: 'now', ...overrides });

test('additional consent preserves uncertain outcome and consumed old approval; claim atomically consumes once and archives owner', async () => {
  const f = await fixture(); const grant = await authorizeLibTvAdditionalAttempt(f.root,f.input);
  assert.deepEqual(await readJson(join(f.root,'runs/libtv-video-owner.json')), f.owner);
  await withProjectLock(f.root, async () => {
    const writes = await claim(f,grant);
    await commitJsonTransaction(f.root,'claim-test', [...writes,
      { path: join(f.root,'runs/libtv-video-owner.json'), value: { status: 'ACTIVE', runId: 'new-run' } }]);
  });
  assert.deepEqual(await readJson(join(f.root,'runs/old-run.json')), f.oldRun);
  assert.deepEqual(await readJson(join(f.root,'reviews/old-approval.json')), f.oldApproval);
  assert.equal((await readJson(join(f.root,'runs/libtv-uncertain-owners/old-run.json'))).oldTaskOutcomeStillUnknown,true);
  assert.equal((await readJson(join(f.root,`reviews/${grant.id}.json`))).consumedByRunId,'new-run');
  await assert.rejects(claim(f,grant),/consumed|changed/);
});
test('ACTIVE owners are never superseded, including by a previously issued grant', async () => {
  const f=await fixture(); const grant=await authorizeLibTvAdditionalAttempt(f.root,f.input);
  await assert.rejects(claim(f,grant,{owner:{...f.owner,status:'ACTIVE'}}),/changed|consumed/);
  await writeJsonAtomic(join(f.root,'runs/libtv-video-owner.json'),{...f.owner,status:'ACTIVE'});
  await assert.rejects(authorizeLibTvAdditionalAttempt(f.root,f.input),/ACTIVE/);
});
test('generic approval cannot create a grant without explicit possible-charge acceptance', async () => {
  const f=await fixture(); await assert.rejects(authorizeLibTvAdditionalAttempt(f.root,{...f.input,acceptPossiblePriorCharge:false}),/explicit informed/);
});
test('same model, same node and consumed new approvals cannot become retries', async () => {
  for(const mutate of [a=>a.fingerprint.generationContract.model='Seedance 2.0 Fast VIP',a=>a.preparedNodeKey='old-node',a=>a.consumedByRunId='other']) {
    const f=await fixture(); mutate(f.approval); await writeJsonAtomic(join(f.root,'reviews/new-approval.json'),f.approval);
    await assert.rejects(authorizeLibTvAdditionalAttempt(f.root,f.input),/different prepared node and model/);
  }
});
test('raw reviewed request drift and prepared readback drift fail before new claim', async () => {
  const f=await fixture(); await assert.rejects(authorizeLibTvAdditionalAttempt(f.root,{...f.input,rawRequestFingerprint:'c'.repeat(64)}),/raw request fingerprint/);
  const grant=await authorizeLibTvAdditionalAttempt(f.root,f.input);
  f.prep.verification.snapshot.images.reverse(); await writeJsonAtomic(join(f.root,'runs/prep.json'),f.prep);
  await assert.rejects(claim(f,grant),/changed/);
});
test('only one grant may cover an uncertain owner; old outcome changes invalidate it', async () => {
  const f=await fixture(); const grant=await authorizeLibTvAdditionalAttempt(f.root,f.input);
  await assert.rejects(authorizeLibTvAdditionalAttempt(f.root,f.input),/already has/);
  await writeJsonAtomic(join(f.root,'runs/old-run.json'),{...f.oldRun,taskId:'123'});
  await assert.rejects(claim(f,grant),/changed/);
});
test('an uncertain owner without a grant remains blocked', async () => {
  const f=await fixture(); await assert.rejects(additionalAttemptClaimWrites(f.root,{owner:f.owner,input:f.input}),/active or uncertain owner/);
});
