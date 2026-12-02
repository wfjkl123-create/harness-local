import test from 'node:test';
import assert from 'node:assert/strict';
import {
  nodeOwnOutputUrl, nodeKeyFromOutput, keyframeSlots, pickKeyframesEvenly, largestKeyframeGap, upsertPlanEntries, mosaicFilter, MAGI2_MAX_IMAGES
} from '../../src/domain/film-keyframes.js';

test('only the node\'s own data.url counts; reference images in params never do (1126 批 10003)', () => {
  const empty = { data: { url: [], params: { imageList: [{ url: 'https://cdn/upstream-ref.png' }] }, upstream: [{ url: 'https://cdn/scene.png' }] } };
  assert.equal(nodeOwnOutputUrl(empty), null);
  assert.equal(nodeOwnOutputUrl({ data: { url: '' } }), null);
  assert.equal(nodeOwnOutputUrl({ data: { url: ['https://cdn/own.png'] } }), 'https://cdn/own.png');
  assert.equal(nodeOwnOutputUrl({ data: { url: 'https://cdn/own2.png' } }), 'https://cdn/own2.png');
  assert.equal(nodeOwnOutputUrl(null), null);
});

test('nodeKey is read from JSON or the first JSON line', () => {
  assert.equal(nodeKeyFromOutput('{"nodeKey":"abc"}'), 'abc');
  assert.equal(nodeKeyFromOutput('{"step":"create","nodeKey": "k1"}\n{"step":"run","nodeKey":"k1","taskId":"9"}'), 'k1');
  assert.equal(nodeKeyFromOutput('error: fetch failed'), null);
});

test('over the MAGI-2 image cap keyframes are picked evenly, never cut from the middle (1126-1 S1)', () => {
  // 1126-1 S1 shape: 0–13 s, 12 keyframes about every second, face + 1 card fixed.
  const frames = Array.from({ length: 12 }, (_, i) => ({ name: `k${i}`, t: i * 1.1 }));
  const slots = keyframeSlots({ fixed: 2 });
  assert.equal(slots, MAGI2_MAX_IMAGES - 2);
  const picked = pickKeyframesEvenly(frames, { start: 0, end: 13, slots });
  assert.equal(picked.length, slots);
  assert.equal(picked[0].t, 0);
  assert.equal(picked.at(-1).name, 'k11');
  assert.ok(largestKeyframeGap(picked, { start: 0, end: 13 }) <= 2.2, 'no long hole');
  // The old way (drop the middle ones) leaves a hole of several seconds.
  const middleCut = [...frames.slice(0, 4), ...frames.slice(-4)];
  assert.ok(largestKeyframeGap(middleCut, { start: 0, end: 13 }) > 5);
  assert.deepEqual(pickKeyframesEvenly(frames.slice(0, 3), { start: 0, end: 13, slots }).map(f => f.name), ['k0', 'k1', 'k2']);
  assert.equal(pickKeyframesEvenly(frames, { start: 0, end: 13, slots: 1 }).length, 1);
  assert.deepEqual(pickKeyframesEvenly(frames, { start: 0, end: 13, slots: 0 }), []);
  assert.equal(new Set(picked).size, picked.length, 'no frame picked twice');
});

test('plan entries merge by name and keep earlier fields', () => {
  const plan = [{ t: 2, name: 'b', prompt: 'p/b.txt' }, { t: 1, name: 'a' }];
  const next = upsertPlanEntries(plan, [{ name: 'b', node: 'n2', status: 'ok' }, { t: 0.5, name: 'c', fixOnly: true }]);
  assert.deepEqual(next.map(e => e.name), ['c', 'a', 'b']);
  assert.deepEqual(next[2], { t: 2, name: 'b', prompt: 'p/b.txt', node: 'n2', status: 'ok' });
  assert.throws(() => upsertPlanEntries([], [{ t: 1 }]), /name/);
});

test('mosaic filter is whole-frame nearest-neighbour blocks', () => {
  assert.equal(mosaicFilter(24), 'scale=trunc(iw/24):trunc(ih/24),scale=iw*24:ih*24:flags=neighbor');
  assert.throws(() => mosaicFilter(1));
});
