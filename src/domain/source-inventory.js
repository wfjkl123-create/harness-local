// Pure analysis for A-type source modification intake ("原片体检").
// Inputs are already-decoded numbers; no I/O here.

export const RISK_ITEMS = Object.freeze([
  ['speakers', '说话人分离：画外音/第二人台词的时间段'],
  ['hard_cuts', '硬切复核：逐帧确认检测到的硬切，排除手/物体快速划过'],
  ['undress_or_touch', '撩衣、露内衣、触碰身体等可能卡审核的动作'],
  ['other_hands', '画面里出现的他人的手/手臂/袖子'],
  ['accessories', '原片配饰：发夹、指甲、戒指、手链、领夹麦、吊牌、纹身'],
  ['close_ups', '推镜/特写（分段点不能落在推镜过程中）'],
  ['burned_captions', '烧录字幕/贴纸/水印'],
  ['props', '手里拿的产品或道具及其出现时段']
]);

export function frameDiffs(frames) {
  const diffs = [];
  for (let i = 1; i < frames.length; i += 1) {
    const a = frames[i - 1]; const b = frames[i];
    let sum = 0;
    for (let p = 0; p < a.length; p += 1) sum += Math.abs(a[p] - b[p]);
    diffs.push(sum / a.length);
  }
  return diffs;
}

export function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((x, y) => x - y);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function smooth(values, window) {
  const half = Math.max(0, Math.floor(window / 2));
  return values.map((_, i) => {
    let sum = 0; let n = 0;
    for (let j = Math.max(0, i - half); j <= Math.min(values.length - 1, i + half); j += 1) { sum += values[j]; n += 1; }
    return n ? sum / n : 0;
  });
}

const round2 = value => Math.round(value * 100) / 100;

/** diffs[i] is the change between frame i and i+1, i.e. at time (i+1)/fps. */
export function detectHardCuts(diffs, fps, { ratio = 6, floor = 12, minGapSeconds = 0.3 } = {}) {
  const base = median(diffs);
  const threshold = Math.max(base * ratio, floor);
  const cuts = [];
  diffs.forEach((value, i) => {
    if (value <= threshold) return;
    const time = (i + 1) / fps;
    const last = cuts.at(-1);
    if (last && time - last.time < minGapSeconds) { if (value > last.score) Object.assign(last, { time: round2(time), score: round2(value) }); return; }
    cuts.push({ time: round2(time), score: round2(value), status: 'needs_human_confirmation' });
  });
  return { threshold: round2(threshold), cuts };
}

/** Sustained high-motion spans (fast turns, push-ins). Splits should avoid them. */
export function fastMotionSpans(diffs, fps, { factor = 2, minSeconds = 0.5 } = {}) {
  const smoothed = smooth(diffs, Math.round(fps / 2));
  const base = median(smoothed);
  const spans = [];
  let start = null;
  smoothed.forEach((value, i) => {
    const t = (i + 1) / fps;
    if (value > base * factor) { if (start === null) start = t; }
    else if (start !== null) { if (t - start >= minSeconds) spans.push({ start: round2(start), end: round2(t) }); start = null; }
  });
  if (start !== null && smoothed.length / fps - start >= minSeconds) spans.push({ start: round2(start), end: round2(smoothed.length / fps) });
  return spans;
}

/** RMS envelope (one value per hop) -> spans of speech/sound activity. */
export function activitySpans(envelope, hopSeconds, { relative = 0.35, minGapSeconds = 0.25, minSpanSeconds = 0.2 } = {}) {
  const active = envelope.filter(v => v > 0);
  const level = median(active) * relative;
  const raw = [];
  let start = null;
  envelope.forEach((value, i) => {
    const t = i * hopSeconds;
    if (value > level) { if (start === null) start = t; }
    else if (start !== null) { raw.push({ start, end: t }); start = null; }
  });
  if (start !== null) raw.push({ start, end: envelope.length * hopSeconds });
  const merged = [];
  for (const span of raw) {
    const last = merged.at(-1);
    if (last && span.start - last.end < minGapSeconds) last.end = span.end; else merged.push({ ...span });
  }
  return merged.filter(s => s.end - s.start >= minSpanSeconds).map(s => ({ start: round2(s.start), end: round2(s.end) }));
}

function motionAt(smoothed, fps, time) {
  const i = Math.min(smoothed.length - 1, Math.max(0, Math.round(time * fps) - 1));
  return smoothed[i] ?? 0;
}

function inside(spans, time, pad = 0) {
  return spans.some(s => time > s.start + pad && time < s.end - pad);
}

/**
 * Plan chunks no longer than maxSeconds. Prefer original hard cuts, then
 * integer-length chunks ending at low motion, outside fast-motion spans and
 * not in the middle of continuous speech.
 */
export function planSegments({ duration, fps, diffs, cuts = [], fast = [], speech = [], maxSeconds = 10, minSeconds = 4, integerDurations = true }) {
  if (!(duration > 0) || !(maxSeconds >= minSeconds) || minSeconds < 2) throw new Error('invalid segment planning bounds');
  const smoothed = smooth(diffs, Math.round(fps / 2));
  const base = median(smoothed) || 1;
  const segments = [];
  let start = 0;
  while (duration - start > maxSeconds + 1e-6) {
    const hi = Math.min(start + maxSeconds, duration - minSeconds);
    const lo = start + minSeconds;
    const candidates = [];
    for (const cut of cuts) {
      if (cut.time < lo || cut.time > hi || inside(fast, cut.time)) continue; // a "cut" inside fast motion is often a hand/object passing
      candidates.push({ time: cut.time, score: -10, reason: 'original_hard_cut' });
    }
    const step = integerDurations ? 1 : 0.1;
    for (let t = start + Math.ceil(minSeconds); t <= hi + 1e-6; t += step) {
      let score = motionAt(smoothed, fps, t) / base;
      if (inside(fast, t)) score += 3;
      if (inside(speech, t, 0.05)) score += 0.5;
      candidates.push({ time: round2(t), score, reason: inside(speech, t, 0.05) ? 'low_motion_mid_speech' : 'low_motion_pause' });
    }
    if (!candidates.length) candidates.push({ time: round2(hi), score: 0, reason: 'max_length' });
    candidates.sort((a, b) => a.score - b.score || b.time - a.time);
    const pick = candidates[0];
    segments.push({ start: round2(start), end: pick.time, duration: round2(pick.time - start), splitReason: pick.reason });
    start = pick.time;
  }
  segments.push({ start: round2(start), end: round2(duration), duration: round2(duration - start), splitReason: 'end_of_source' });
  return segments.map((s, index) => ({
    index: index + 1, ...s,
    modelDurationSeconds: Math.max(2, Math.round(s.duration)),
    durationMismatchSeconds: round2(Math.abs(Math.round(s.duration) - s.duration)),
    fastMotionInside: fast.filter(f => f.end > s.start && f.start < s.end),
    speechInside: speech.filter(sp => sp.end > s.start && sp.start < s.end)
  }));
}

/** Cuts inside fast-motion spans are likely objects passing the lens, not edits. */
export function markSuspectCuts(cuts, fast) {
  return cuts.map(c => (inside(fast, c.time) ? { ...c, suspect: 'inside_fast_motion_maybe_object_passing' } : c));
}

export function riskChecklist() {
  return RISK_ITEMS.map(([key, label]) => ({ key, label, status: 'needs_human_confirmation', findings: [] }));
}

export function attachTranscript(segments, transcript) {
  const lines = (transcript ?? []).filter(l => Number.isFinite(l?.start) && Number.isFinite(l?.end) && typeof l?.text === 'string');
  return segments.map(segment => ({
    ...segment,
    lines: lines.filter(l => l.end > segment.start && l.start < segment.end)
      .map(l => ({ start: round2(l.start), end: round2(l.end), text: l.text.trim(), speaker: l.speaker ?? 'unconfirmed' }))
  }));
}
