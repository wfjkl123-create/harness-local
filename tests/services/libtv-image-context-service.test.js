import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { prepareImageContext, inspectImageContext, recordImageContextResult } from '../../src/services/image-context-service.js';
import { prepareLibTvImageContext, executeLibTvImageContext, reconcileLibTvImageContext } from '../../src/services/libtv-image-context-service.js';
const image = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=gray:s=16x16', '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', 'pipe:1']);

async function fixture({ failRun = false, withInput = false } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'libtv-image-context-'));
  await mkdir(join(root, 'inputs')); await writeFile(join(root, 'inputs/prompt.txt'), '成年人物摄影棚候选。');
  const prompt = await readFile(join(root, 'inputs/prompt.txt'), 'utf8');
  const promptSha256 = createHash('sha256').update(prompt).digest('hex');
  const id = 'test-image';
  const inputBindings = [];
  if (withInput) {
    await writeFile(join(root, 'inputs/source.png'), 'source image');
    inputBindings.push({ id: 'source', path: 'inputs/source.png', sha256: createHash('sha256').update('source image').digest('hex'), role: 'identity only' });
  }
  await writeFile(join(root, 'inputs/plan.json'), JSON.stringify({ requests: [{ atomicAssetId: id, prompt, promptSha256,
    skillsApplied: ['gpt-image-2-style-library', 'seedance-characters'], lint: { decision: 'PASS' }, inputBindings, count: 1, autoRetry: false }] }));
  await prepareImageContext(root, { schemaVersion: 1, id, purpose: 'one candidate', promptPath: 'inputs/prompt.txt', model: 'Seedream 5.0 Pro',
    parameters: { canvasUuid: '01234567890123456789', quality: '2K', ratio: '4:3', count: 1, watermark: false, planPath: 'inputs/plan.json' },
    contextPolicy: { transport: 'libtv-node-references', mainThreadImageBytes: 0 }, inputBindings, maxSubmissions: 1, autoRetry: false });
  let submissions = 0, output = false;
  let sourceUrl = 'https://example.invalid/source-v1.png';
  const node = () => ({ nodeKey: 'i-test', nodeType: 'image', data: { url: output ? ['https://example.invalid/image.png'] : [],
    params: { prompt, model: 'Seedream 5.0 Pro', count: 1, imageListOrder: withInput ? ['i-source'] : [], modeType: withInput ? 'image2image' : 'text2image', settings: { quality: '2K', ratio: '4:3' } } } });
  const adapter = { create: async () => node(), upload: async () => ({ nodeKey: 'i-source', cdnUrl: sourceUrl }),
    graph: async () => ({ edges: withInput ? [{ source: 'i-source', target: 'i-test' }] : [] }),
    inspect: async ({ nodeId } = {}) => nodeId === 'i-source' ? { nodeKey: 'i-source', data: { url: [sourceUrl] } } : node(),
    run: async ({ onProgress }) => { submissions++; await onProgress({ taskId: 'original-task', state: 'running', observedAt: new Date().toISOString() });
      if (failRun) throw new Error('private upstream error'); output = true; return node(); },
    download: async ({ out }) => { await writeFile(join(out, 'generated.png'), image); } };
  return { root, id, adapter, submissions: () => submissions, populate: () => { output = true; }, replaceSource: () => { sourceUrl = 'https://example.invalid/changed-source.png'; } };
}

test('official CLI workflow downloads one output, records a bounded handoff, and rejects a second paid submission', async () => {
  const f = await fixture();
  await prepareLibTvImageContext(f.root, f.id, { adapter: f.adapter });
  await assert.rejects(executeLibTvImageContext(f.root, f.id, { adapter: f.adapter }), /explicit paid/);
  const result = await executeLibTvImageContext(f.root, f.id, { adapter: f.adapter, allowPaidImage: true });
  assert.equal(result.status, 'GENERATED'); assert.equal(f.submissions(), 1);
  assert.ok(result.handoffBytes < 8192);
  const record = await inspectImageContext(f.root, f.id);
  assert.equal(record.taskId, 'original-task'); assert.equal(record.review.status, 'PENDING'); assert.equal(record.review.formalLockGranted, false);
  await assert.rejects(executeLibTvImageContext(f.root, f.id, { adapter: f.adapter, allowPaidImage: true }), /consumed/);
  assert.equal(f.submissions(), 1);
});

test('uncertain CLI completion retains original task identity and never retries', async () => {
  const f = await fixture({ failRun: true });
  await prepareLibTvImageContext(f.root, f.id, { adapter: f.adapter });
  await assert.rejects(executeLibTvImageContext(f.root, f.id, { adapter: f.adapter, allowPaidImage: true }), /requires reconciliation/);
  const record = await inspectImageContext(f.root, f.id);
  assert.equal(record.status, 'UNKNOWN'); assert.equal(record.taskId, 'original-task');
  await assert.rejects(executeLibTvImageContext(f.root, f.id, { adapter: f.adapter, allowPaidImage: true }), /consumed/);
  assert.equal(f.submissions(), 1);
});

test('changed node prompt and canvas edges fail before any paid call', async () => {
  const f = await fixture(); await prepareLibTvImageContext(f.root, f.id, { adapter: f.adapter });
  const inspect = f.adapter.inspect;
  f.adapter.inspect = async () => { const node = await inspect(); node.data.params.prompt = 'changed'; return node; };
  await assert.rejects(executeLibTvImageContext(f.root, f.id, { adapter: f.adapter, allowPaidImage: true }), /fingerprint/);
  f.adapter.inspect = inspect;
  f.adapter.graph = async () => ({ edges: [{ source: 'unexpected', target: 'i-test' }] });
  await assert.rejects(executeLibTvImageContext(f.root, f.id, { adapter: f.adapter, allowPaidImage: true }), /edges changed/);
  assert.equal(f.submissions(), 0);
});

test('preexisting platform output cannot be resubmitted even if the local journal still says planned', async () => {
  const f = await fixture(); await prepareLibTvImageContext(f.root, f.id, { adapter: f.adapter }); f.populate();
  await assert.rejects(executeLibTvImageContext(f.root, f.id, { adapter: f.adapter, allowPaidImage: true }), /reconcile/);
  assert.equal(f.submissions(), 0);
});

test('official taskInfo with no output blocks an accidental duplicate paid run', async () => {
  const f = await fixture(); await prepareLibTvImageContext(f.root, f.id, { adapter: f.adapter });
  const inspect = f.adapter.inspect;
  f.adapter.inspect = async () => { const n = await inspect(); n.data.taskInfo = { taskId: 'platform-original', status: 'RUNNING' }; return n; };
  await assert.rejects(executeLibTvImageContext(f.root, f.id, { adapter: f.adapter, allowPaidImage: true }), /reconcile/);
  assert.equal(f.submissions(), 0);
});

test('remote input replacement with the same node id fails closed before charging', async () => {
  const f = await fixture({ withInput: true }); await prepareLibTvImageContext(f.root, f.id, { adapter: f.adapter });
  f.replaceSource();
  await assert.rejects(executeLibTvImageContext(f.root, f.id, { adapter: f.adapter, allowPaidImage: true }), /reference node content changed/);
  assert.equal(f.submissions(), 0);
});

test('download failure reconciles existing output without a second run and ignores exFAT sidecars', async () => {
  const f = await fixture(); await prepareLibTvImageContext(f.root, f.id, { adapter: f.adapter });
  let downloads = 0;
  f.adapter.download = async ({ out }) => {
    downloads++;
    if (downloads === 1) throw new Error('temporary download failure');
    await writeFile(join(out, 'generated.png'), image); await writeFile(join(out, '._generated.png'), 'apple metadata');
    await mkdir(join(out, 'reviews'));
  };
  const r = await executeLibTvImageContext(f.root, f.id, { adapter: f.adapter, allowPaidImage: true });
  assert.equal(r.status, 'GENERATED'); assert.equal(r.reconciliationOnly, true);
  assert.equal(f.submissions(), 1); assert.equal(downloads, 2);
});

test('platform loading without task id is an uncertain existing submission, never a second run', async () => {
  const f = await fixture(); await prepareLibTvImageContext(f.root, f.id, { adapter: f.adapter });
  const inspect = f.adapter.inspect;
  f.adapter.inspect = async a => { const n = await inspect(a); n.data.taskInfo = { loading: true, status: 0 }; return n; };
  await assert.rejects(executeLibTvImageContext(f.root, f.id, { adapter: f.adapter, allowPaidImage: true }), /reconcile/);
  assert.equal(f.submissions(), 0);
});

test('partial downloads are preserved and re-downloaded to a fresh directory without a paid rerun', async () => {
  const f = await fixture(); await prepareLibTvImageContext(f.root, f.id, { adapter: f.adapter });
  const dirs = [];
  f.adapter.download = async ({ out }) => {
    dirs.push(out);
    if (dirs.length === 1) { await writeFile(join(out, 'generated.png'), Buffer.alloc(0)); throw new Error('truncated transfer'); }
    await writeFile(join(out, 'generated.png'), image);
  };
  const r = await executeLibTvImageContext(f.root, f.id, { adapter: f.adapter, allowPaidImage: true });
  assert.equal(r.status, 'GENERATED'); assert.equal(f.submissions(), 1);
  assert.equal(dirs.length, 2); assert.notEqual(dirs[0], dirs[1]);
  assert.equal((await readFile(join(dirs[0], 'generated.png'))).length, 0);
  assert.ok((await inspectImageContext(f.root, f.id)).output.bytes > 0);
});

test('reconciling identical pixels preserves a failed candidate review rather than hiding it',async()=>{
  const f=await fixture();await prepareLibTvImageContext(f.root,f.id,{adapter:f.adapter});
  await executeLibTvImageContext(f.root,f.id,{adapter:f.adapter,allowPaidImage:true});
  const r=await inspectImageContext(f.root,f.id);
  await recordImageContextResult(f.root,f.id,{fingerprint:r.fingerprint,status:'GENERATED',review:{status:'FAIL',sha256:r.output.sha256,summary:'Observed layout failure; retain the candidate and do not retry.'}});
  await reconcileLibTvImageContext(f.root,f.id,{adapter:f.adapter});
  assert.equal((await inspectImageContext(f.root,f.id)).review.status,'FAIL');assert.equal(f.submissions(),1);
});
