import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createPreSubmitLoadReconciler, reconcileVerifiedLibTvPreSubmitLoadFailure } from '../../src/services/libtv-pre-submit-load-reconciliation-service.js';
import { writeJsonAtomic } from '../../src/storage/json-store.js';

const fixtures = new URL('../fixtures/libtv-pre-submit-load/airport/', import.meta.url);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), 'libtv-load-reconcile-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const manifest = JSON.parse(await readFile(new URL('manifest.json', fixtures)));
  const data = {};
  for (const [key, binding] of Object.entries(manifest.productionCopies)) {
    const bytes = await readFile(new URL(key + '.json', fixtures));
    assert.equal(hash(bytes), binding.sha256, 'fixture must preserve original bytes: ' + key);
    const path = join(root, binding.path);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
    data[key] = JSON.parse(bytes);
  }
  const evidence = {
    diagnostic: { ...manifest.productionCopies.diagnostic },
    independentReview: { ...manifest.productionCopies.independentReview }
  };
  const sources = [];
  for (const [key, binding] of Object.entries(manifest.sources)) {
    const bytes = await readFile(new URL(binding.path, fixtures));
    assert.equal(hash(bytes), binding.sha256);
    const path = 'reviews/load-source-' + key + '.txt';
    await mkdir(join(root, 'reviews'), { recursive: true });
    await writeFile(join(root, path), bytes);
    evidence[key] = { path, sha256: binding.sha256 };
    sources.push(bytes);
  }
  const input = {
    kind: 'libtv_verified_pre_submit_load_failure_v1',
    runId: data.run.id, nodeKey: data.run.nodeKey,
    binaryPath: '/offline-test-binary', evidence
  };
  const inputPath = 'reviews/load-input.json';
  await writeJsonAtomic(join(root, inputPath), input);
  // Isolated fake binary only; production's inspector hashes the real executable.
  const binary = { bytes: Buffer.concat(sources), sha256: data.independentReview.binary.sha256, mtimeMs: 1, ctimeMs: 1 };
  const reconcile = createPreSubmitLoadReconciler({ inspectBinary: async () => binary });
  const args = { runId: data.run.id, nodeKey: data.run.nodeKey, note: 'offline exact-incident evidence check', inputPath };
  return { root, manifest, data, input, inputPath, binary, reconcile, args };
}

async function editJson(x, path, edit) {
  const value = JSON.parse(await readFile(join(x.root, path)));
  edit(value);
  await writeJsonAtomic(join(x.root, path), value);
  return value;
}

async function editPart(x, key, edit) {
  return editJson(x, x.manifest.productionCopies[key].path, edit);
}

async function rebind(x, key) {
  x.input.evidence[key].sha256 = hash(await readFile(join(x.root, x.input.evidence[key].path)));
  await writeJsonAtomic(join(x.root, x.inputPath), x.input);
}

async function assertRejectedUnchanged(x, error) {
  const paths = Object.values(x.manifest.productionCopies).map(b => b.path);
  const before = await Promise.all(paths.map(p => readFile(join(x.root, p))));
  await assert.rejects(x.reconcile(x.root, x.args), error);
  for (const [i, path] of paths.entries()) assert.deepEqual(await readFile(join(x.root, path)), before[i], path + ' must be unchanged');
  await assert.rejects(readFile(join(x.root, 'runs/.reconciliation-history/' + x.data.run.id + '-pre-submit-load.json')), { code: 'ENOENT' });
}

test('exact load failure archives original run/owner, releases owner, and preserves consumed approval bytes', async t => {
  const x = await setup(t);
  const approvalPath = join(x.root, x.manifest.productionCopies.approval.path);
  const approvalBefore = await readFile(approvalPath);
  const result = await x.reconcile(x.root, x.args);
  assert.equal(result.status, 'RECONCILED_NOT_SUBMITTED');
  assert.equal(result.reconciliation.actor, 'system');
  assert.equal(result.reconciliation.decision, 'verified_pre_submit_load_failure');
  assert.equal(result.reconciliation.paidApprovalRestored, false);
  assert.equal(result.reconciliation.automaticRetryAllowed, false);
  assert.equal(result.reconciliation.billingVerified, false);
  assert.equal(result.taskId, null);
  assert.deepEqual(result.outputs, []);
  const archive = JSON.parse(await readFile(join(x.root, 'runs/.reconciliation-history/' + x.data.run.id + '-pre-submit-load.json')));
  assert.deepEqual(archive, { run: x.data.run, owner: x.data.owner });
  const owner = JSON.parse(await readFile(join(x.root, x.manifest.productionCopies.owner.path)));
  assert.equal(owner.status, 'RELEASED');
  assert.equal(owner.runId, x.data.run.id);
  assert.deepEqual(await readFile(approvalPath), approvalBefore);
  assert.equal(JSON.parse(approvalBefore).consumedByRunId, x.data.run.id);
  await assert.rejects(x.reconcile(x.root, x.args), /uncertain no-task\/no-output run required/);
  assert.deepEqual(await readFile(approvalPath), approvalBefore);
});

for (const [name, mutate] of [
  ['wrong run', async x => { x.args.runId = 'other-run'; }],
  ['wrong node', async x => { x.args.nodeKey = 'v-AAAAAAAAAA'; }],
  ['wrong input run', async x => { x.input.runId = 'other'; await writeJsonAtomic(join(x.root, x.inputPath), x.input); }],
  ['wrong input kind', async x => { x.input.kind = 'human-confirmation'; await writeJsonAtomic(join(x.root, x.inputPath), x.input); }],
  ['existing task', x => editPart(x, 'run', r => { r.taskId = '123'; })],
  ['existing output', x => editPart(x, 'run', r => { r.outputs = [{ url: 'offline-existing' }]; })],
  ['extra run invocation', x => editPart(x, 'run', r => { r.commands.push(r.commands.at(-1)); })],
  ['wrong failed invocation', x => editPart(x, 'run', r => { r.commands.at(-1).args[1] = 'v-AAAAAAAAAA'; })],
  ['wrong invocation executable', x => editPart(x, 'run', r => { r.commands.at(-1).executable = 'other'; })],
  ['wrong owner', x => editPart(x, 'owner', r => { r.runId = 'other'; })],
  ['released owner', x => editPart(x, 'owner', r => { r.status = 'RELEASED'; })],
  ['wrong preparation identity', x => editPart(x, 'prepared', r => { r.id = 'other'; })],
  ['wrong preparation fingerprint', x => editPart(x, 'prepared', r => { r.fingerprint.sha256 = '0'.repeat(64); })],
  ['preparation already triggered', x => editPart(x, 'prepared', r => { r.paidGenerationTriggered = true; })],
  ['preparation has task', x => editPart(x, 'prepared', r => { r.taskId = '123'; })],
  ['preparation verification diff', x => editPart(x, 'prepared', r => { r.verification.diffs = ['changed']; })],
  ['wrong approval identity', x => editPart(x, 'approval', r => { r.id = 'other'; })],
  ['wrong approval owner', x => editPart(x, 'approval', r => { r.consumedByRunId = 'other'; })],
  ['wrong approval executor', x => editPart(x, 'approval', r => { r.executor = 'other'; })],
  ['wrong approval project', x => editPart(x, 'approval', r => { r.libtvProjectUuid = 'other'; })],
  ['wrong approval node name', x => editPart(x, 'approval', r => { r.nodeName = 'other'; })],
  ['wrong approval attempt budget', x => editPart(x, 'approval', r => { r.maxPaidAttempts = 2; })],
  ['wrong binary hash', async x => { x.binary.sha256 = '0'.repeat(64); }],
  ['new binary mtime', async x => { x.binary.mtimeMs = Date.parse(x.data.run.createdAt) + 1; }],
  ['new binary ctime', async x => { x.binary.ctimeMs = Date.parse(x.data.run.createdAt) + 1; }],
  ['missing binary source membership', async x => { x.binary.bytes = Buffer.from('unrelated executable'); }],
  ['missing source binding', async x => { delete x.input.evidence.requestJson; await writeJsonAtomic(join(x.root, x.inputPath), x.input); }],
  ['missing source file', x => rm(join(x.root, x.input.evidence.refetchCanvasAndRunNode.path))],
  ['source path traversal', async x => { x.input.evidence.requestJson.path = '../escape.txt'; await writeJsonAtomic(join(x.root, x.inputPath), x.input); }]
]) test('rejects ' + name + ' without durable state changes', async t => {
  const x = await setup(t);
  await mutate(x);
  await assertRejectedUnchanged(x);
});

test('rejects missing independent evidence instead of accepting confirmation', async t => {
  const x = await setup(t);
  delete x.input.evidence.independentReview;
  await writeJsonAtomic(join(x.root, x.inputPath), x.input);
  await assertRejectedUnchanged(x, /missing evidence: independentReview/);
});

test('rejects modified source even when input hash and binary membership are rebound', async t => {
  const x = await setup(t);
  const edited = Buffer.from('async function getCanvasDetail() { return { ok: true }; }');
  await writeFile(join(x.root, x.input.evidence.getCanvasDetail.path), edited);
  x.binary.bytes = Buffer.concat([x.binary.bytes, edited]);
  await rebind(x, 'getCanvasDetail');
  await assertRejectedUnchanged(x, /audited binary\/source mismatch: getCanvasDetail/);
});

test('rejects generation-frame stderr with a rebound diagnostic SHA', async t => {
  const x = await setup(t);
  await editJson(x, x.input.evidence.diagnostic.path, d => {
    d.stderr = d.stderr.replace('getCanvasDetail', 'createGenerationTaskCli');
    d.stderrBytes = Buffer.byteLength(d.stderr);
  });
  await rebind(x, 'diagnostic');
  await assertRejectedUnchanged(x, /original exact load diagnostic mismatch/);
});

test('rejects synchronized diagnostic, report, input and raw-run rebinding', async t => {
  const x = await setup(t);
  await editJson(x, x.input.evidence.diagnostic.path, d => { d.capturedAt = '2030-01-01T00:00:00.000Z'; });
  await rebind(x, 'diagnostic');
  await editPart(x, 'run', r => { r.cliFailureDiagnostic.sha256 = x.input.evidence.diagnostic.sha256; });
  await editJson(x, x.input.evidence.independentReview.path, r => {
    r.diagnostic.sha256 = x.input.evidence.diagnostic.sha256;
    r.run.sha256 = '0'.repeat(64);
  });
  // Bind the report to the actual edited run bytes rather than merely an arbitrary hash.
  const runSha = hash(await readFile(join(x.root, x.manifest.productionCopies.run.path)));
  await editJson(x, x.input.evidence.independentReview.path, r => { r.run.sha256 = runSha; });
  await rebind(x, 'independentReview');
  await assertRejectedUnchanged(x, /original exact run bytes mismatch/);
});

for (const [name, edit] of [
  ['negative control executes downstream', r => { r.offlineControls[0].downstreamExecuteCalls = 1; }],
  ['negative control resolves node', r => { r.offlineControls[0].downstreamNodeResolutionCalls = 1; }],
  ['positive control fails to execute downstream', r => { r.offlineControls[1].downstreamExecuteCalls = 0; }],
  ['positive control fails to resolve node', r => { r.offlineControls[1].downstreamNodeResolutionCalls = 0; }],
  ['controls reordered', r => { r.offlineControls.reverse(); }],
  ['real network control', r => { r.offlineControls[0].realNetworkCalls = 1; }],
  ['different diagnostic binding', r => { r.diagnostic.sha256 = '0'.repeat(64); }]
]) test('rejects rehashed independent report with ' + name, async t => {
  const x = await setup(t);
  await editJson(x, x.input.evidence.independentReview.path, edit);
  await rebind(x, 'independentReview');
  await assertRejectedUnchanged(x, /original independent review SHA mismatch/);
});

test('production inspector rejects an unknown local binary without invoking it', async t => {
  const x = await setup(t);
  x.input.binaryPath = join(x.root, x.inputPath);
  await writeJsonAtomic(join(x.root, x.inputPath), x.input);
  x.reconcile = reconcileVerifiedLibTvPreSubmitLoadFailure;
  await assertRejectedUnchanged(x, /official CLI binary is not the audited version/);
});

test('CLI requires the new decision to be mutually exclusive with existing recovery decisions', async () => {
  const { runReconcileLibTvRun } = await import('../../src/commands/reconcile-libtv-run.js');
  for (const other of ['--verified-pre-submit-validation-failure', '--confirmed-no-side-effects']) {
    await assert.rejects(runReconcileLibTvRun([
      '--project', '/tmp', '--run', 'safe-run', '--note', 'offline test',
      '--verified-pre-submit-load-failure', other
    ]), /choose exactly one LibTV reconciliation decision/);
  }
});
