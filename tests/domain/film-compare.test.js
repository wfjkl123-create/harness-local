import test from 'node:test';
import assert from 'node:assert/strict';
import { shotsFromCuts, alignShots, judgeShotRows, frozenSpans, frameGlitches, classifySeam, evaluateFilm, detectShots, segmentVoiceCheck } from '../../src/domain/film-compare.js';

const flat = (value, size = 64) => new Uint8Array(size).fill(value);

test('shots cover the whole film and ignore cuts at the very edges', () => {
  const shots = shotsFromCuts([0.01, 2, 2, 5.5, 7.99], 8);
  assert.deepEqual(shots.map(s => [s.start, s.end]), [[0, 2], [2, 5.5], [5.5, 8]]);
});

test('detectShots finds a hard cut between two flat scenes', () => {
  const frames = [...Array(10).fill(flat(20)), ...Array(10).fill(flat(200))];
  const { cuts, shots } = detectShots(frames, 10, 2);
  assert.equal(cuts.length, 1);
  assert.equal(cuts[0].time, 1);
  assert.equal(shots.length, 2);
});

test('alignment keeps later shots paired when the film drops one shot', () => {
  const source = shotsFromCuts([2, 4, 6], 8);
  const film = shotsFromCuts([2, 6], 8); // shot 2–4 and 4–6 merged
  const rows = judgeShotRows(alignShots(source, film));
  assert.equal(rows.filter(r => r.source && r.film).length, 3);
  assert.equal(rows.filter(r => !r.film).length, 1);
  const last = rows.at(-1);
  assert.equal(last.source.start, 6); assert.equal(last.film.start, 6);
  assert.deepEqual(last.issues, []);
});

test('a deliberately shortened remake is judged on the scaled clock', () => {
  const source = shotsFromCuts([2, 4, 6], 8);
  const film = shotsFromCuts([1, 2, 3], 4); // same four shots at half length
  assert.ok(judgeShotRows(alignShots(source, film), undefined, 1).some(r => r.issues.length), 'unscaled: flagged');
  const scaled = judgeShotRows(alignShots(source, film, undefined, 0.5), undefined, 0.5);
  assert.equal(scaled.length, 4);
  assert.ok(scaled.every(r => r.source && r.film && r.issues.length === 0), JSON.stringify(scaled));
  const { findings } = evaluateFilm({ shotRows: scaled, sourceShotCount: 4, filmShotCount: 4, filmDuration: 4, segmentsAudio: [], timeScale: 0.5 });
  assert.equal(findings.length, 0);
});

test('timing issues name the direction and size', () => {
  const rows = judgeShotRows([{ source: { index: 1, start: 0, end: 2, duration: 2 }, film: { index: 1, start: 1.5, end: 5, duration: 3.5 } }]);
  assert.deepEqual(rows[0].issues, ['时长长 1.5s', '起点晚 1.5s']);
});

test('frozen hold is reported only while the source keeps moving', () => {
  const still = Array(25).fill(flat(100));
  const moving = Array.from({ length: 25 }, (_, i) => flat((i * 9) % 250));
  assert.equal(frozenSpans(still, 10, moving).length, 1);
  assert.equal(frozenSpans(still, 10, still).length, 0);
  assert.equal(frozenSpans(still, 10).length, 1, 'without a source any long hold is listed');
});

test('seams: smooth, matching a source cut, or needs a look', () => {
  assert.equal(classifySeam({ diff: 5, time: 10 }).status, 'smooth');
  assert.equal(classifySeam({ diff: 60, time: 10, sourceCutTimes: [10.3] }).status, 'matches_source_cut');
  assert.equal(classifySeam({ diff: 60, time: 10, sourceCutTimes: [12] }).status, 'look');
});

test('findings collect silent segments, seams and length drift', () => {
  const { findings, signal } = evaluateFilm({
    seams: [{ after: 1, time: 15, diff: 40, status: 'look', note: 'x' }],
    filmShotCount: 3, frozen: [],
    segmentsAudio: [{ index: 1, hasAudio: true, peak: 9000 }, { index: 2, hasAudio: false, peak: 0 }],
    filmDuration: 30, sourceDuration: 27
  });
  assert.equal(signal, 'LOOK');
  assert.deepEqual(findings.map(f => f.kind).sort(), ['seam', 'silent_segment', 'total_duration']);
  assert.equal(evaluateFilm({ filmShotCount: 1, segmentsAudio: [{ index: 1, hasAudio: true, peak: 5000 }], filmDuration: 10 }).signal, 'NO_AUTOMATIC_FLAG');
});

// A moving picture: brightness ramps by 3 per frame (diff 3), so the local motion level is 3.
const ramp = n => Array.from({ length: n }, (_, i) => new Uint8Array(16).fill(20 + 3 * i));

test("frame glitches: a repeated frame, a one-frame flash and a sudden jump are told apart from a cut", () => {
  const dup = ramp(30); dup[10] = dup[9];
  assert.deepEqual(frameGlitches(dup, 24).duplicates.map(x => x.time), [0.42]);
  const flash = ramp(30); flash[15] = new Uint8Array(16).fill(250);
  const f = frameGlitches(flash, 24);
  assert.deepEqual(f.flashes.map(x => x.time), [0.63]);
  assert.equal(f.jumps.length, 0, "the way back from a flash is not a second jump");
  const jump = ramp(30).map((x, i) => (i >= 20 ? x.map(v => v + 60) : x));
  assert.deepEqual(frameGlitches(jump, 24).jumps.map(x => x.time), [0.83]);
  assert.equal(frameGlitches(jump, 24, [0.8]).jumps.length, 0, "a jump at a detected cut is the cut");
  const still = Array.from({ length: 30 }, () => new Uint8Array(16).fill(90));
  assert.equal(frameGlitches(still, 24).duplicates.length, 0, "a still picture is not a stutter");
});

test("glitches become findings that point at the motion strips", () => {
  const { findings } = evaluateFilm({ filmShotCount: 1, filmDuration: 5, glitches: { duplicates: [{ time: 1.2 }], flashes: [], jumps: [{ time: 3.4, score: 30 }] } });
  assert.ok(findings.some(x => /重复帧/.test(x.message) && /1.2s/.test(x.message)));
  assert.ok(findings.some(x => /突然跳/.test(x.message) && /motion/.test(x.message)));
});

// Speech-like loudness: bursts of different length and level separated by short pauses (10 ms hops).
function speechEnvelope(seconds, seed) {
  let x = seed; const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
  const env = [];
  while (env.length < seconds * 100) {
    const burst = 8 + Math.floor(rnd() * 30); const level = 500 + rnd() * 3000;
    for (let i = 0; i < burst; i += 1) env.push(level * (0.6 + 0.4 * Math.sin(i / 3)) + rnd() * 100);
    const pause = 3 + Math.floor(rnd() * 15);
    for (let i = 0; i < pause; i += 1) env.push(rnd() * 30);
  }
  return env.slice(0, seconds * 100);
}
const silence = s => Array.from({ length: s * 100 }, () => 5);

test("voice check aligns each segment on its own, so length differences do not pile up (2026-11-25 #5)", () => {
  const source = speechEnvelope(30, 7);
  // like MAGI-2: every clip a bit longer than its source part, with a lead-in or tail of silence
  const s1 = [...source.slice(0, 1050), ...silence(0.8)];
  const s2 = [...silence(0.45), ...source.slice(1050, 1840)];
  const s3 = [...source.slice(1840, 3000), ...silence(0.4)];
  const r = segmentVoiceCheck([{ index: 1, filmStart: 0, env: s1 }, { index: 2, filmStart: 11.3, env: s2 }, { index: 3, filmStart: 19.65, env: s3 }], source);
  assert.equal(r.method, "per_segment_anchor_v1");
  assert.equal(r.verdict, "source_voice_kept", JSON.stringify(r.segments));
  assert.ok(Math.abs(r.segments[1].sourceStart - 10.05) <= 0.2, "second clip found at the right source time despite the lead-in");
  assert.ok(Math.abs(r.segments[2].sourceStart - 18.4) <= 0.2);
});

test("voice check still calls a different voice a replacement and names the segment", () => {
  const source = speechEnvelope(20, 7);
  const other = speechEnvelope(10, 99);
  const r = segmentVoiceCheck([{ index: 1, filmStart: 0, env: source.slice(0, 1000) }, { index: 2, filmStart: 10, env: other }], source);
  assert.equal(r.segments[0].verdict, "source_voice_kept");
  assert.equal(r.segments[1].verdict, "likely_revoiced_or_replaced");
  assert.equal(r.verdict, "likely_revoiced_or_replaced");
  const { findings } = evaluateFilm({ filmShotCount: 1, filmDuration: 20, voice: r });
  assert.match(findings.find(f => f.kind === "voice").message, /第 2 段/);
  assert.doesNotMatch(findings.find(f => f.kind === "voice").message, /第 1 段/);
});

test("voice check marks a clip without sound instead of judging it", () => {
  const source = speechEnvelope(10, 3);
  const r = segmentVoiceCheck([{ index: 1, filmStart: 0, duration: 5, env: [] }, { index: 2, filmStart: 5, env: source.slice(500) }], source);
  assert.equal(r.segments[0].verdict, "no_audio");
  assert.equal(r.segments[1].verdict, "source_voice_kept");
});
