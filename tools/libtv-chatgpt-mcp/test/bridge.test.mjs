import '../../../tests/helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Bridge, CONFIRMATION, hash } from '../src/bridge.mjs';

async function fixture({ paid = true, failRun = false, held = false, direct = false, type = 'video' } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'libtv-mcp-test-'));
  const nodes = new Map(), calls = []; let release;
  const heldPromise = new Promise(r => { release = r; });
  const run = async args => {
    calls.push(args);
    if (args[0] === 'model' && args[1] === 'search') return { matches: [{ modelName: 'Test Video' }] };
    if (args[0] === 'model') return { modality: type, schema: { properties: {
      ratio: { enum: ['9:16'] }, resolution: { enum: ['480p', '720p'] }, duration: { min: 4, max: 15, step: 1 }
    } } };
    if (args[0] === 'node' && args[1] === 'create') {
      const key = randomUUID(), params = { prompt: args[args.indexOf('--prompt') + 1], model: 'Test Video', count: 1,
        settings: { ratio: '9:16', resolution: '480p', duration: 5 }, imageList: [], videoList: [], audioList: [] };
      const node = { nodeKey: key, nodeType: type, name: args[2], data: { params } };
      nodes.set(key, node); nodes.set(args[2], node); return { nodeKey: key };
    }
    if (args.includes('--run')) { if (held) await heldPromise; if (failRun) throw new Error('uncertain'); return { status: 'done' }; }
    if (args[0] === 'node') return structuredClone(nodes.get(args[1]));
    throw new Error('Unexpected fake command');
  };
  const bridge = new Bridge({ run, dir, allowPaid: paid, requireConfirmation: !direct }); await bridge.init();
  const prepare = () => bridge.prepare({ project: 'a'.repeat(32), type: 'video', model: 'Test Video', prompt: 'test', ratio: '9:16', duration: 5 });
  const submit = p => bridge.submit({ previewId: p.id, fingerprint: p.fingerprint, confirmation: CONFIRMATION });
  return { dir, bridge, run, nodes, calls, prepare, submit, release };
}
async function terminal(f, id) {
  // Time-bounded rather than 100 tight reads: on Windows each read can delay the job file's
  // replacement (the bridge retries the rename), so a fixed 0.5 s budget is not enough there.
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) { const j = await f.bridge.job(id); if (!['running','checking'].includes(j.status)) return j; await new Promise(r => setTimeout(r, 20)); }
  throw new Error('Fake job did not finish');
}
test('preparation never runs; default video is one 480p result with full readback', async () => {
  const f = await fixture(), p = await f.prepare();
  assert.equal(p.snapshot.params.settings.resolution, '480p'); assert.equal(hash(p.snapshot), p.fingerprint);
  assert.equal(f.calls.some(a => a.includes('--run')), false);
});
test('paid gate blocks even with correct confirmation', async () => {
  const f = await fixture({ paid: false }), p = await f.prepare();
  await assert.rejects(f.submit(p), /PAID_DISABLED/); assert.equal(f.calls.some(a => a.includes('--run')), false);
});
test('wrong confirmation, fingerprint and changed node never run', async () => {
  const f = await fixture(), p = await f.prepare();
  await assert.rejects(f.bridge.submit({ previewId: p.id, fingerprint: p.fingerprint, confirmation: '继续' }), /CONFIRMATION/);
  await assert.rejects(f.submit({ ...p, fingerprint: '0'.repeat(64) }), /FINGERPRINT/);
  f.nodes.get(p.snapshot.node).data.params.prompt = 'changed';
  await assert.rejects(f.submit(p), /NODE_OR_MEDIA_CHANGED/);
  assert.equal(f.calls.some(a => a.includes('--run')), false);
});
test('concurrent different previews submit at most once; replay cannot run again', async () => {
  const f = await fixture({ held: true }), p = await f.prepare(), q = await f.prepare();
  const r = await Promise.allSettled([f.submit(p), f.submit(q)]);
  assert.equal(r.filter(x => x.status === 'fulfilled').length, 1);
  assert.equal(f.calls.filter(a => a.includes('--run')).length, 1);
  f.release(); const successful = r[0].status === 'fulfilled' ? p : q;
  await terminal(f, successful.id);
  // Wait for the worker itself (it releases the lock after saving the job), not a fixed
  // delay: file operations on Windows can outlast a 20 ms sleep. No remote service involved.
  await f.bridge.waitJob(successful.id);
  await f.submit(successful); assert.equal(f.calls.filter(a => a.includes('--run')).length, 1);
});
test('unknown outcome stays locked after restart; no automatic resubmit', async () => {
  const f = await fixture({ failRun: true }), p = await f.prepare(), q = await f.prepare();
  await f.submit(p); assert.equal((await terminal(f, p.id)).status, 'unknown');
  const restarted = new Bridge({ dir: f.dir, run: f.run, allowPaid: true }); await restarted.init();
  await assert.rejects(restarted.submit({ previewId: q.id, fingerprint: q.fingerprint, confirmation: CONFIRMATION }), /LOCKED/);
  assert.equal(f.calls.filter(a => a.includes('--run')).length, 1);
});
test('out-of-range settings and higher resolution rejected before canvas writes', async () => {
  const f = await fixture();
  await assert.rejects(f.bridge.prepare({ project:'a'.repeat(32),type:'video',model:'Test Video',prompt:'t',ratio:'9:16',duration:5,resolution:'720p' }), /480P/);
  assert.equal(f.calls.some(a => a[1] === 'create'), false);
});
test('local IDs cannot escape state directory', async () => {
  const f = await fixture(); await assert.rejects(f.bridge.job('../../config'), /INVALID_LOCAL_ID/);
});

test('Seedream quality maps to a single settings JSON, never dotted CLI fields', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'libtv-image-test-'));
  let saved; const calls=[];
  const run=async args=>{
    calls.push(args);
    if(args[0]==='model' && args[1]==='search') return {matches:[{modelName:'Seedream 5.0 Pro'}]};
    if(args[0]==='model') return {modality:'image',schema:{properties:{ratio:{enum:['16:9']},quality:{enum:['1K','2K'],default:'2K'}}}};
    if(args[1]==='create') {
      assert.equal(args.some(x=>x.startsWith('settings.')),false);
      const settings=JSON.parse(args.find(x=>x.startsWith('settings=')).slice(9));
      saved={nodeKey:'i-testNativeId',nodeType:'image',name:args[2],data:{params:{model:'Seedream 5.0 Pro',prompt:args[args.indexOf('--prompt')+1],count:1,settings}}};return saved;
    }
    return saved;
  };
  const b=new Bridge({dir,run});await b.init();
  const p=await b.prepare({project:'a'.repeat(32),type:'image',model:'Seedream 5.0 Pro',prompt:'diagnostic',ratio:'16:9',resolution:'1K'});
  assert.deepEqual(p.snapshot.params.settings,{ratio:'16:9',quality:'1K'});
  assert.equal(calls.some(a=>a.includes('--run')),false);
  await assert.rejects(b.prepare({project:'a'.repeat(32),type:'image',model:'Seedream 5.0 Pro',prompt:'diagnostic',quality:'4K'}),/INVALID_SETTING_quality/);
});


test('direct generation submits once and a replay returns the existing result', async () => {
  const f = await fixture({ type: 'image' });
  const input = { requestId: randomUUID(), project: 'a'.repeat(32), type: 'image', model: 'Test Video', prompt: 'test', ratio: '9:16', duration: 5 };
  const first = await f.bridge.generate(input);
  assert.equal(first.status, 'cli_finished');
  const replay = await f.bridge.generate(input);
  assert.equal(replay.id, first.id);
  assert.equal(f.calls.filter(a => a.includes('--run')).length, 1);
  assert.equal(f.calls.filter(a => a[1] === 'create').length, 1);
  await assert.rejects(f.bridge.generate({ ...input, prompt: 'changed' }), /REUSED_WITH_CHANGED/);
});
test('direct generation refuses when paid or direct permission is disabled', async () => {
  for (const options of [{paid:false,direct:true},{paid:true,direct:false}]) {
    const f=await fixture(options);
    await assert.rejects(f.bridge.generate({requestId:randomUUID()}), /DISABLED/);
    assert.equal(f.calls.length,0);
  }
});
test('uncertain direct generation cannot be resubmitted with the same request ID', async () => {
  const f = await fixture({ type: 'image', failRun: true });
  const input = { requestId: randomUUID(), project: 'a'.repeat(32), type: 'image', model: 'Test Video', prompt: 'test', ratio: '9:16', duration: 5 };
  assert.equal((await f.bridge.generate(input)).status, 'unknown');
  assert.equal((await f.bridge.generate(input)).status, 'unknown');
  assert.equal(f.calls.filter(a=>a.includes('--run')).length,1);
});

test('legacy direct flag cannot bypass video confirmation', async () => {
  const fixtureData = await fixture({ direct: true });
  await assert.rejects(fixtureData.bridge.generate({ requestId: randomUUID(), type: 'video' }), /DIRECT_VIDEO_GENERATION_DISABLED/);
  const preview = await fixtureData.prepare();
  await assert.rejects(fixtureData.bridge.submit({ previewId: preview.id, fingerprint: preview.fingerprint }), /CONFIRMATION/);
  assert.equal(fixtureData.calls.some(args => args.includes('--run')), false);
  await fixtureData.submit(preview);
  await terminal(fixtureData, preview.id);
  assert.equal(fixtureData.calls.filter(args => args.includes('--run')).length, 1);
});

test('video approval cannot survive model, duration, ratio or resolution changes', async () => {
  for (const change of [
    params => { params.model = 'changed-model'; },
    params => { params.settings.duration = 6; },
    params => { params.settings.ratio = '16:9'; },
    params => { params.settings.resolution = '720p'; }
  ]) {
    const fixtureData = await fixture({ direct: true });
    const preview = await fixtureData.prepare();
    change(fixtureData.nodes.get(preview.snapshot.node).data.params);
    await assert.rejects(fixtureData.submit(preview), /NODE_OR_MEDIA_CHANGED/);
    assert.equal(fixtureData.calls.some(args => args.includes('--run')), false);
  }
});
