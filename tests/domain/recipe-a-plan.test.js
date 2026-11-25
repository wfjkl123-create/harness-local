import test from 'node:test';
import assert from 'node:assert/strict';
import { planSegments, pickKeyframes, fillTemplate, frameName } from '../../src/domain/recipe-a-plan.js';

const spans = segments => segments.map(s => [s.start, s.end]);

test('replay src10: 31.75s with hard cuts splits where the session split it by hand', () => {
  const segments = planSegments({ duration: 31.75, cuts: [3.25, 4.92, 10.45, 20.1], silences: [[1.59, 2.3]] });
  assert.deepEqual(spans(segments), [[0, 10.45], [10.45, 20.1], [20.1, 31.75]]);
  assert.deepEqual(segments[0].cuts, [3.25, 4.92]);
  assert.ok(segments.every(s => s.duration >= 4 && s.duration <= 15 && s.warnings.length === 0));
});

test('replay src08: one hard cut, then speech pauses decide the rest', () => {
  const segments = planSegments({ duration: 36.64, cuts: [12.94], silences: [[1.74, 2.23], [26.06, 26.44]] });
  assert.deepEqual(spans(segments), [[0, 12.94], [12.94, 26.25], [26.25, 36.64]]);
  assert.equal(segments[2].startsOn, 'pause');
});

test('a short clip stays whole; a clip with no cut points gets forced boundaries that are flagged', () => {
  assert.deepEqual(spans(planSegments({ duration: 11.17 })), [[0, 11.17]]);
  const forced = planSegments({ duration: 40 });
  assert.ok(forced.every(s => s.duration >= 4 && s.duration <= 15));
  assert.ok(forced.slice(1).every(s => s.warnings.some(w => /mid-action/.test(w))));
  assert.equal(forced.at(-1).end, 40);
});

test('no segment is left shorter than 4s at the tail', () => {
  const segments = planSegments({ duration: 17, cuts: [14.5] });
  assert.ok(segments.every(s => s.duration >= 4), JSON.stringify(spans(segments)));
});

test('key frames: every shot start is kept, spare frames spread evenly through long shots', () => {
  const multi = pickKeyframes({ duration: 10.45, cuts: [3.25, 4.92] });
  assert.equal(multi.length, 5);
  assert.deepEqual(multi.filter(k => k.isShotStart).map(k => k.time), [0.3, 3.4, 5.07]);
  const single = pickKeyframes({ duration: 9.65, cuts: [] }).map(k => k.time);
  assert.equal(single.length, 5);
  const gaps = single.slice(1).map((t, i) => t - single[i]);
  assert.ok(Math.max(...gaps) - Math.min(...gaps) < 0.05, `uneven: ${single}`);
  assert.ok(single.at(-1) < 9.65);
});

test('key frames: many fast cuts are capped; a very short segment gets fewer frames', () => {
  const fast = pickKeyframes({ duration: 12.7, cuts: [1, 2, 3, 4, 5.71, 7.5, 10.5] });
  assert.equal(fast.length, 5);
  assert.equal(fast[0].time, 0.3);
  assert.ok(pickKeyframes({ duration: 4.2, cuts: [] }).length <= 3);
});

test('template slots and frame names', () => {
  assert.equal(fillTemplate('第__SEG__段 __T__秒 __UNKNOWN__', { SEG: 2, T: '0.80' }), '第2段 0.80秒 __UNKNOWN__');
  assert.equal(frameName(3, 0.8), 'seg03-kf-0.80');
});
