import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeVideoSourceDiff, correlation, findingWindows, VIDEO_DIFF_THRESHOLDS } from '../../src/domain/video-source-diff.js';

const W = 64; const H = 48;

// A textured background with a bright square that walks right one pixel per frame.
function frame(t, { patch = false, flat = false, shift = 0 } = {}) {
  const f = new Uint8Array(W * H);
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) f[y * W + x] = flat ? 90 : ((x * 7 + y * 13 + shift) % 64) + 40;
  const x0 = 4 + t;
  for (let y = 18; y < 30; y += 1) for (let x = x0; x < x0 + 12 && x < W; x += 1) f[y * W + x] = 230;
  if (patch) for (let y = 4; y < 10; y += 1) for (let x = 50; x < 58; x += 1) f[y * W + x] = 10;
  return f;
}

function clip(frames) { return { width: W, height: H, frames }; }
function rgb(gray) {
  const out = new Uint8Array(gray.length * 3);
  gray.forEach((v, i) => { out[i * 3] = v; out[i * 3 + 1] = v; out[i * 3 + 2] = v; });
  return out;
}
function colorClip(frames) { return { width: W, height: H, frames: frames.map(rgb) }; }

const N = 40;
const source = Array.from({ length: N }, (_, t) => frame(t));

test('correlation is 1 for identical signals and 0 for a constant one', () => {
  const a = Float32Array.from([1, 2, 3, 4]);
  assert.equal(Number(correlation(a, a).toFixed(6)), 1);
  assert.equal(correlation(a, Float32Array.from([5, 5, 5, 5])), 0);
});

test('a small faithful swap raises no automatic flag', () => {
  const output = source.map((_, t) => frame(t, { patch: true }));
  const r = analyzeVideoSourceDiff({ source: clip(source), output: clip(output), sourceColor: colorClip(source), outputColor: colorClip(output), mode: 'swap' });
  assert.equal(r.signal, 'NO_AUTOMATIC_FLAG', JSON.stringify(r.findings));
  assert.ok(r.metrics.changedArea > VIDEO_DIFF_THRESHOLDS.changedArea.swap[0]);
  assert.ok(r.metrics.motionCorrelation > 0.9);
});

test('an unchanged output is reported as change missing', () => {
  const r = analyzeVideoSourceDiff({ source: clip(source), output: clip(source), sourceColor: colorClip(source), outputColor: colorClip(source), mode: 'swap' });
  assert.ok(r.findings.some(f => f.kind === 'change_missing'));
});

test('a divergent tail is reported with the number of frames, never trimmed', () => {
  const output = source.map((f, t) => (t >= N - 6 ? frame(0, { flat: true }) : frame(t, { patch: true })));
  const r = analyzeVideoSourceDiff({ source: clip(source), output: clip(output), mode: 'swap' });
  const tail = r.findings.find(f => f.kind === 'tail_drift');
  assert.ok(tail, JSON.stringify(r.findings));
  assert.equal(tail.endFrame, N - 1);
  assert.equal(tail.trimFrames, N - tail.startFrame);
  assert.equal(r.outputFrames, N, 'analysis never alters the clip');
});

test('frames spliced in from earlier are reported as jumps', () => {
  const output = source.map((_, t) => (t >= 20 && t < 26 ? frame(t - 18, { patch: true }) : frame(t, { patch: true })));
  const r = analyzeVideoSourceDiff({ source: clip(source), output: clip(output), mode: 'swap' });
  const jumps = r.findings.filter(f => f.kind === 'jump').map(f => f.startFrame);
  assert.ok(jumps.includes(20) && jumps.includes(26), JSON.stringify(jumps));
});

test('a frozen output while the source moves is reported', () => {
  const output = source.map((_, t) => frame(t >= 10 && t < 20 ? 10 : t, { patch: true }));
  const r = analyzeVideoSourceDiff({ source: clip(source), output: clip(output), mode: 'motion' });
  assert.ok(r.findings.some(f => f.kind === 'frozen'), JSON.stringify(r.findings));
});

test('a restyle that only re-grades keeps the source structure and is flagged', () => {
  const output = source.map(f => f.map(v => Math.min(255, v + 20)));
  const r = analyzeVideoSourceDiff({ source: clip(source), output: clip(output), mode: 'restyle' });
  assert.ok(r.findings.some(f => f.kind === 'restyle_incomplete'));
});

test('unknown modes and mismatched widths are rejected', () => {
  assert.throws(() => analyzeVideoSourceDiff({ source: clip(source), output: clip(source), mode: 'magic' }), /mode must be one of/);
  assert.throws(() => analyzeVideoSourceDiff({ source: clip(source), output: { width: 32, height: H, frames: [] }, mode: 'swap' }), TypeError);
});

test('finding windows are padded and merged', () => {
  const windows = findingWindows([
    { kind: 'jump', startFrame: 20, endFrame: 20 },
    { kind: 'tail_drift', startFrame: 30, endFrame: 39 },
    { kind: 'change_missing' }
  ], 40, 6);
  assert.deepEqual(windows, [{ start: 14, end: 39, kinds: ['jump', 'tail_drift'] }]);
});
