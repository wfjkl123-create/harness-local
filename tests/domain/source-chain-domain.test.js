import test from 'node:test';
import assert from 'node:assert/strict';
import { frameDiffs, detectHardCuts, fastMotionSpans, activitySpans, planSegments, attachTranscript, riskChecklist, markSuspectCuts } from '../../src/domain/source-inventory.js';
import { meanAbsDiff, unexplainedJumps, audioAlignment, evaluateChunk } from '../../src/domain/chain-qc.js';
import { validateProbe, probeVerdict, probeCoverage } from '../../src/domain/capability-probe.js';
import { validatePlan, chunkFingerprint, submitGate, PREV_LAST_FRAME } from '../../src/domain/chain-plan.js';

const FPS = 30;
const frame = v => new Uint8Array(16).fill(v);
// slow drift with a hard cut at frame index 90 (3.0s)
const clip = (n, cutAt) => Array.from({ length: n }, (_, i) => frame((i % 4) + (i >= cutAt ? 120 : 10)));

test('hard cuts are detected at the right time and listed for human confirmation', () => {
  const { cuts } = detectHardCuts(frameDiffs(clip(150, 90)), FPS);
  assert.equal(cuts.length, 1);
  assert.equal(cuts[0].time, 3);
  assert.equal(cuts[0].status, 'needs_human_confirmation');
});

test('segment plan never exceeds the max length, prefers hard cuts, and avoids fast motion', () => {
  const duration = 23.4; const n = Math.round(duration * FPS);
  const diffs = Array.from({ length: n - 1 }, (_, i) => (i > 7.5 * FPS && i < 9.5 * FPS ? 20 : 2) + (i % 3));
  const fast = fastMotionSpans(diffs, FPS);
  assert.ok(fast.some(s => s.start < 9 && s.end > 8));
  const segments = planSegments({ duration, fps: FPS, diffs, cuts: [{ time: 5.5 }], fast, speech: [], maxSeconds: 10, minSeconds: 4 });
  assert.ok(segments.every(s => s.duration <= 10 + 1e-6));
  assert.equal(segments.at(-1).end, 23.4);
  assert.ok(segments.some(s => s.end === 5.5 && s.splitReason === 'original_hard_cut'));
  assert.ok(segments.every(s => !(s.end > 7.6 && s.end < 9.4)), 'no split inside the fast-motion span');
});

test('a detected cut inside fast motion is marked suspect and not used as a split', () => {
  const diffs = Array.from({ length: 20 * FPS }, (_, i) => (i > 9 * FPS && i < 11 * FPS ? 25 : 2));
  const fast = fastMotionSpans(diffs, FPS);
  const segments = planSegments({ duration: 20, fps: FPS, diffs, cuts: [{ time: 10 }], fast, maxSeconds: 10, minSeconds: 4 });
  assert.ok(!segments.some(s => s.splitReason === 'original_hard_cut'));
  assert.equal(markSuspectCuts([{ time: 10 }], fast)[0].suspect, 'inside_fast_motion_maybe_object_passing');
});

test('the final chunk is never shorter than the minimum', () => {
  const diffs = Array.from({ length: 21 * FPS }, () => 2);
  const segments = planSegments({ duration: 21, fps: FPS, diffs, maxSeconds: 10, minSeconds: 4 });
  assert.ok(segments.every(s => s.duration >= 4 - 1e-6), JSON.stringify(segments.map(s => s.duration)));
});

test('sound activity spans and transcript lines attach to segments; speakers default to unconfirmed', () => {
  const env = [0, 0, 5, 6, 5, 0, 0, 0, 0, 0, 7, 7, 0];
  const spans = activitySpans(env, 0.1, { minGapSeconds: 0.1, minSpanSeconds: 0.1 });
  assert.equal(spans.length, 2);
  const out = attachTranscript([{ start: 0, end: 5 }], [{ start: 1, end: 2, text: ' hi ' }, { start: 6, end: 7, text: 'x' }]);
  assert.deepEqual(out[0].lines, [{ start: 1, end: 2, text: 'hi', speaker: 'unconfirmed' }]);
  assert.ok(riskChecklist().some(r => r.key === 'other_hands'));
});

test('chunk QC flags seam jumps, jumps the source does not have, and real audio mismatch', () => {
  assert.equal(meanAbsDiff(frame(10), frame(60)), 50);
  const ref = clip(90, 1000); const gen = clip(90, 45);
  const { jumps } = unexplainedJumps(gen, ref, FPS);
  assert.equal(jumps.length, 1);
  const { jumps: none } = unexplainedJumps(clip(90, 45), clip(90, 46), FPS);
  assert.equal(none.length, 0, 'a jump that matches a source cut is not a failure');
  const env = Array.from({ length: 300 }, (_, i) => 100 + 80 * Math.sin(i / 3));
  const shifted = [...Array(5).fill(100), ...env].slice(0, 300);
  const windows = audioAlignment(shifted, env, { hopMs: 10, windowMs: 500, maxLagMs: 150 });
  assert.ok(windows.slice(1).every(w => w.corr > 0.95 && Math.abs(w.lagMs) === 50), 'small offsets are found by lag search, not reported as re-voicing');
  const verdict = evaluateChunk({ seam: 50, jumps, audio: [{ start: 0, corr: 0.3, lagMs: 0, silent: false }, { start: 1, corr: 0.1, lagMs: 0, silent: true }], generatedDuration: 7.03, expectedDuration: 7 });
  assert.equal(verdict.pass, false);
  assert.deepEqual(verdict.failures.map(f => f.code), ['seam_jump', 'unexplained_jump', 'audio_mismatch']);
});

const probe = (over = {}) => ({ id: 'p1', platform: 'higgsfield', model: 'wan3_0_prime', route: 'clip+audio+refs', segment: '17 16.07–25.07', whyHardest: '撩衣+转身', output: 'x.mp4',
  checks: { identity: { result: 'pass', evidence: 'a' }, sourceAudio: { result: 'pass', evidence: 'b' }, moderation: { result: 'pass', evidence: 'c' }, accessories: { result: 'pass', evidence: 'd' } }, ...over });

test('probe gate needs all four checks and a passing probe on the same platform/model/route', () => {
  assert.deepEqual(validateProbe(probe()), []);
  assert.ok(validateProbe({ ...probe(), checks: {} }).length >= 4);
  const failed = probe({ id: 'p0', checks: { ...probe().checks, accessories: { result: 'fail', evidence: '鲨鱼夹回流' } } });
  assert.equal(probeVerdict(failed), 'fail');
  const target = { platform: 'higgsfield', model: 'wan3_0_prime', route: 'clip+audio+refs' };
  assert.equal(probeCoverage([], target).ok, false);
  assert.equal(probeCoverage([{ ...failed, verdict: 'fail' }], target).ok, false);
  assert.equal(probeCoverage([{ ...probe(), verdict: 'pass' }], target).ok, true);
  assert.equal(probeCoverage([{ ...probe(), verdict: 'pass' }], { ...target, model: 'other' }).ok, false);
});

const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const plan = () => ({ id: 'c17', platform: 'higgsfield', model: 'wan3_0_prime', route: 'clip+audio+refs', resolution: '480p', aspectRatio: '9:16',
  chunks: [
    { key: 'L1', sourceStart: 6.07, sourceEnd: 16.07, duration: 10, prompt: 'p1.txt', sourceClip: 'a.mp4', sourceAudio: 'a.mp3', sourceClipUpload: U(1), sourceAudioUpload: U(2), ref1: U(3), refs: [U(4)] },
    { key: 'L2', sourceStart: 16.07, sourceEnd: 25.07, duration: 9, prompt: 'p2.txt', sourceClip: 'b.mp4', sourceAudio: 'b.mp3', sourceClipUpload: U(5), sourceAudioUpload: U(6), ref1: PREV_LAST_FRAME, refs: [U(4)] }
  ] });
const texts = { 'p1.txt': 'A 10-second video ...', 'p2.txt': 'A 9-second video ...' };

test('chain plan rejects shared template prompts and prompts that do not match their chunk', () => {
  assert.deepEqual(validatePlan(plan(), { promptTexts: texts }), []);
  const same = validatePlan(plan(), { promptTexts: { 'p1.txt': 'A 10-second x', 'p2.txt': 'A 10-second x' } });
  assert.ok(same.some(e => e.includes('9-second')));
  const p = plan(); p.chunks[1].prompt = 'p1.txt';
  assert.ok(validatePlan(p, { promptTexts: texts }).some(e => e.includes('identical') || e.includes('9-second')));
  const long = plan(); long.chunks[0].duration = 16; long.chunks[0].sourceEnd = 22.07; long.chunks[1].sourceStart = 22.07; long.chunks[1].sourceEnd = 31.07;
  assert.ok(validatePlan(long, { promptTexts: { 'p1.txt': 'A 16-second', 'p2.txt': 'A 9-second' } }).some(e => e.includes('2–10')));
});

test('submit gate: authorized fingerprint once, probe required, previous chunk must pass QC, ref1 = previous real last frame', () => {
  const p = plan();
  const fp2 = chunkFingerprint(p, p.chunks[1], texts['p2.txt']);
  const ok = { ok: true };
  const base = { L1: { status: 'qc_passed', lastFrameUpload: U(9) }, L2: { status: 'approved', approvedFingerprint: fp2, attempts: [] } };
  assert.deepEqual(submitGate({ chunks: p.chunks, index: 1, state: base, fingerprint: fp2, probe: ok }), { ok: true, ref1: U(9) });
  assert.equal(submitGate({ chunks: p.chunks, index: 1, state: { ...base, L1: { status: 'qc_failed' } }, fingerprint: fp2, probe: ok }).ok, false);
  assert.equal(submitGate({ chunks: p.chunks, index: 1, state: base, fingerprint: 'changed', probe: ok }).ok, false);
  assert.equal(submitGate({ chunks: p.chunks, index: 1, state: base, fingerprint: fp2, probe: { ok: false, reason: 'no probe' } }).ok, false);
  const unknown = { ...base, L2: { ...base.L2, status: 'submit_unknown' } };
  assert.match(submitGate({ chunks: p.chunks, index: 1, state: unknown, fingerprint: fp2, probe: ok }).reason, /核实/);
  const once = { ...base, L2: { ...base.L2, attempts: [{ fingerprint: fp2, created: true }] } };
  assert.equal(submitGate({ chunks: p.chunks, index: 1, state: once, fingerprint: fp2, probe: ok }).ok, false);
});
