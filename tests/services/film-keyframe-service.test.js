import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { filmStart, libtvCli } from '../../src/services/film-service.js';
import { filmKeyframe, filmKeyframeCheck, filmKeyframePick, filmMosaic, updateKeyframePlan } from '../../src/services/film-keyframe-service.js';
import { runFilm } from '../../src/commands/film.js';

async function started() {
  const dir = await mkdtemp(join(tmpdir(), 'film-kf-'));
  const root = join(dir, 'p');
  await filmStart(root, { title: '关键帧', kind: 'A', libtvProject: 'canvas-1' });
  const prompt = join(dir, 'kf.txt');
  await writeFile(prompt, '在底图上只改人物姿势。');
  return { dir, root, prompt };
}

/** Fake official CLI.  `outputs` maps a created node name to its own data.url (empty = blocked). */
function fakeLibtv(outputs = {}) {
  const nodes = new Map(); const calls = { create: [], download: [], upload: [] };
  let n = 0;
  return {
    nodes, calls,
    createImageNode: async (name, opts) => {
      calls.create.push({ name, ...opts });
      const key = `img-${n += 1}`;
      // Blocked or not, the readback still lists the upstream references the node was built from.
      nodes.set(key, { nodeKey: key, data: { type: 'image', name, url: outputs[name] ?? [], params: { imageList: opts.refs.map(r => ({ nodeId: r, url: `https://cdn/${r}.png` })) } } });
      return { stdout: `{"step":"create","nodeKey":"${key}"}\n{"step":"run","nodeKey":"${key}"}` };
    },
    readNode: async key => structuredClone(nodes.get(key)),
    download: async (key, dir) => { calls.download.push(key); await writeFile(join(dir, `${key}.png`), `png of ${key}`); return { stdout: 'ok' }; },
    upload: async (name, file) => { calls.upload.push({ name, file }); return { stdout: `{"nodeKey":"up-${calls.upload.length}"}` }; }
  };
}

const plan = async root => JSON.parse(await readFile(join(root, 'work', 'kf', 'plan.json'), 'utf8'));

test('a keyframe is taken only from its own node output and recorded in the plan', async () => {
  const { root, prompt } = await started();
  const libtv = fakeLibtv({ 'K-3.2': ['https://cdn/own-k.png'] });
  const result = await filmKeyframe(root, { name: 'K-3.2', t: 3.2, promptFile: prompt, refs: ['scene', 'face', 'mosaic-3.2'] }, libtv);
  assert.equal(result.url, 'https://cdn/own-k.png');
  assert.equal(result.file, 'work/kf/out/K-3.2.png');
  assert.equal(await readFile(join(root, result.file), 'utf8'), 'png of img-1');
  assert.equal(libtv.calls.create[0].libtvProject, 'canvas-1');
  assert.equal(libtv.calls.create[0].model, 'Seedream 5.5');
  const [entry] = await plan(root);
  assert.equal(entry.status, 'ok'); assert.equal(entry.node, 'img-1'); assert.equal(entry.t, 3.2);
});

test('an empty keyframe node errors, downloads nothing, and is never picked (1126 批: 3 submissions refused, 10003)', async () => {
  const { root, prompt } = await started();
  const libtv = fakeLibtv({});
  await assert.rejects(filmKeyframe(root, { name: 'K-5', t: 5, promptFile: prompt, refs: ['scene-ref'] }, libtv), /data\.url 为空/);
  assert.deepEqual(libtv.calls.download, []);
  assert.equal(existsSync(join(root, 'work', 'kf', 'out', 'K-5.png')), false);
  const [entry] = await plan(root);
  assert.equal(entry.status, 'empty'); assert.equal(entry.url, null);
  const pick = await filmKeyframePick(root, { from: 0, to: 10, fixed: 2 });
  assert.equal(pick.candidates, 0);
});

test('parallel plan writes keep every entry (1126 批: kfx.sh lost one)', async () => {
  const { root } = await started();
  await Promise.all(Array.from({ length: 12 }, (_, i) => updateKeyframePlan(root, [{ name: `k${i}`, t: i }])));
  assert.equal((await plan(root)).length, 12);
});

test('parallel filmKeyframe runs all land in the plan', async () => {
  const { root, prompt } = await started();
  const names = Array.from({ length: 6 }, (_, i) => `K-${i}`);
  const libtv = fakeLibtv(Object.fromEntries(names.map(n => [n, [`https://cdn/${n}.png`]])));
  await Promise.all(names.map((name, i) => filmKeyframe(root, { name, t: i, promptFile: prompt, refs: ['base'] }, libtv)));
  const entries = await plan(root);
  assert.deepEqual(entries.map(e => e.name), names);
  assert.ok(entries.every(e => e.status === 'ok'));
});

test('kf --check marks nodes that turned out empty and moves their local image aside', async () => {
  const { root, prompt } = await started();
  const libtv = fakeLibtv({ 'K-1': ['https://cdn/k1.png'], 'K-2': ['https://cdn/k2.png'] });
  await filmKeyframe(root, { name: 'K-1', t: 1, promptFile: prompt, refs: ['base'] }, libtv);
  await filmKeyframe(root, { name: 'K-2', t: 2, promptFile: prompt, refs: ['base'] }, libtv);
  libtv.nodes.get('img-2').data.url = [];
  const check = await filmKeyframeCheck(root, libtv);
  assert.deepEqual(check.empty, ['K-2']);
  assert.equal(check.decision, 'fix_empty');
  assert.equal(existsSync(join(root, 'work', 'kf', 'out', 'K-2.png')), false);
  assert.ok(check.rows.find(r => r.name === 'K-2').movedTo.startsWith('work/kf/bad/'));
  assert.equal((await plan(root)).find(e => e.name === 'K-2').status, 'empty');
});

test('kf-pick spreads keyframes over the segment and skips fix-only frames unless asked', async () => {
  const { root } = await started();
  await updateKeyframePlan(root, [
    ...Array.from({ length: 12 }, (_, i) => ({ name: `k${i}`, t: i * 1.1, node: `n${i}`, status: 'ok' })),
    { name: 'A-fix', t: 6, node: 'nf', fixOnly: true }
  ]);
  const pick = await filmKeyframePick(root, { from: 0, to: 13, fixed: 2 });
  assert.equal(pick.slots, 8); assert.equal(pick.picked.length, 8);
  assert.equal(pick.picked[0].name, 'k0'); assert.equal(pick.picked.at(-1).name, 'k11');
  assert.ok(pick.largestGapSec <= 2.2);
  assert.ok(!pick.picked.some(p => p.name === 'A-fix'));
  assert.equal(pick.candidates, 12);
  assert.equal((await filmKeyframePick(root, { from: 0, to: 13, fixed: 2, fix: true })).candidates, 13);
});

test('film mosaic writes a 24 px mosaic clip and stills and spells out the depth route', async () => {
  const { dir, root } = await started();
  const source = join(dir, '原片.mp4');
  await writeFile(source, 'video');
  const media = { calls: [],
    mosaicClip: async (src, out, opts) => { media.calls.push(['clip', opts]); await writeFile(out, 'clip'); },
    mosaicFramePng: async (src, out, t, opts) => { media.calls.push(['still', t, opts]); await writeFile(out, 'png'); } };
  const libtv = fakeLibtv();
  const result = await filmMosaic(root, { source, start: 0, end: 13, frames: [1.5, 9.7], upload: true }, { media, libtv });
  assert.equal(media.calls[0][1].filter, 'scale=trunc(iw/24):trunc(ih/24),scale=iw*24:ih*24:flags=neighbor');
  assert.equal(media.calls[0][1].end, 13);
  assert.equal(result.stills.length, 2);
  assert.ok(existsSync(join(root, result.clip)));
  assert.equal(libtv.calls.upload.length, 3);
  assert.deepEqual(result.uploaded.map(u => u.node), ['up-1', 'up-2', 'up-3']);
  assert.match(result.route.join('\n'), /提深度/);
  const noUpload = await filmMosaic(root, { source, frames: [] }, { media, libtv });
  assert.equal(noUpload.uploaded.length, 0);
  assert.equal(libtv.calls.upload.length, 3);
});

test('film kf / kf-pick / mosaic parse through the command', async () => {
  const { dir, root, prompt } = await started();
  const libtv = fakeLibtv({ 'K-0': ['https://cdn/k0.png'] });
  const made = await runFilm(['kf', '--project', root, '--name', 'K-0', '--t', '0', '--prompt-file', prompt, '--refs', 'a', 'b', '--base'], { libtv });
  assert.equal(made.kind, 'film_keyframe');
  assert.deepEqual(libtv.calls.create[0].refs, ['a', 'b']);
  assert.equal((await plan(root))[0].base, true);
  const pick = await runFilm(['kf-pick', '--project', root, '--from', '0', '--to', '10', '--fixed', '3']);
  assert.equal(pick.picked.length, 1);
  await assert.rejects(runFilm(['mosaic', '--project', root, '--source', join(dir, 'missing.mp4')]), /source not found/);
  assert.match((await runFilm(['help'])).usage, /film mosaic/);
});

test('libtvCli builds image-node and upload calls for the official CLI', async () => {
  const seen = [];
  const cli = libtvCli({ runner: async (cmd, args) => { seen.push([cmd, ...args]); return { code: 0, stdout: '{"nodeKey":"k"}\n' }; } });
  await cli.createImageNode('K-1', { refs: ['r1', 'r2'], prompt: 'p', model: 'Seedream 5.5', settings: { quality: '2K', ratio: '9:16', background: 'auto' }, libtvProject: 'c1' });
  assert.deepEqual(seen[0], ['libtv', 'node', 'create', 'K-1', '-p', 'c1', '-t', 'image', '--left', 'r1', '--left', 'r2', '-s', 'modeType=image2image', '-s', 'model=Seedream 5.5',
    '-s', 'settings={"quality":"2K","ratio":"9:16","background":"auto"}', '--prompt', 'p', '--run']);
  await cli.upload('M', 'f.mp4', { libtvProject: 'c1' });
  assert.deepEqual(seen[1], ['libtv', 'upload', 'M', '-p', 'c1', '-f', 'f.mp4']);
});
