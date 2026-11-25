// Pure per-chunk quality checks for chained source-modification generation.
import { frameDiffs, detectHardCuts, median } from './source-inventory.js';

export const QC_THRESHOLDS = Object.freeze({
  seamMax: 15,          // mean abs gray diff between previous last frame and this first frame
  jumpRatio: 6,
  jumpFloor: 12,
  cutToleranceSeconds: 0.25,
  audioMinCorr: 0.85,
  audioMaxLagMs: 100,
  audioSilenceFactor: 0.15
});

const round2 = v => Math.round(v * 100) / 100;

export function meanAbsDiff(a, b) {
  if (!a || !b || a.length !== b.length) throw new Error('frames must have the same size');
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
}

/** Jumps in the generated chunk that the reference clip does not also have. */
export function unexplainedJumps(generatedFrames, referenceFrames, fps, t = QC_THRESHOLDS) {
  const gen = detectHardCuts(frameDiffs(generatedFrames), fps, { ratio: t.jumpRatio, floor: t.jumpFloor });
  const ref = detectHardCuts(frameDiffs(referenceFrames), fps, { ratio: t.jumpRatio, floor: t.jumpFloor });
  const jumps = gen.cuts.filter(c => !ref.cuts.some(r => Math.abs(r.time - c.time) <= t.cutToleranceSeconds))
    .map(c => ({ time: c.time, score: c.score }));
  return { jumps, referenceCuts: ref.cuts.map(c => c.time) };
}

export function rmsEnvelope(samples, sampleRate, hopMs = 10) {
  const hop = Math.max(1, Math.round(sampleRate * hopMs / 1000));
  const env = [];
  for (let i = 0; i + hop <= samples.length; i += hop) {
    let sum = 0;
    for (let j = i; j < i + hop; j += 1) sum += samples[j] * samples[j];
    env.push(Math.sqrt(sum / hop));
  }
  return env;
}

function corr(x, y) {
  const n = Math.min(x.length, y.length);
  if (n < 5) return 0;
  let mx = 0; let my = 0;
  for (let i = 0; i < n; i += 1) { mx += x[i]; my += y[i]; }
  mx /= n; my /= n;
  let sxy = 0; let sx = 0; let sy = 0;
  for (let i = 0; i < n; i += 1) { const a = x[i] - mx; const b = y[i] - my; sxy += a * b; sx += a * a; sy += b * b; }
  return sx && sy ? sxy / Math.sqrt(sx * sy) : 0;
}

/**
 * Fine-grained alignment: per window, best correlation over a lag search.
 * Windows where the reference is near-silent are reported but not judged.
 */
export function audioAlignment(genEnv, refEnv, { hopMs = 10, windowMs = 500, maxLagMs = 150 } = {}) {
  const w = Math.round(windowMs / hopMs); const maxLag = Math.round(maxLagMs / hopMs);
  const level = median(refEnv.filter(v => v > 0));
  const windows = [];
  for (let s = 0; s + w <= genEnv.length; s += w) {
    const g = genEnv.slice(s, s + w);
    let best = { corr: -1, lag: 0 };
    for (let lag = -maxLag; lag <= maxLag; lag += 1) {
      // at the edges compare only the overlapping part instead of skipping the lag
      const from = Math.max(0, s + lag); const to = Math.min(refEnv.length, s + lag + w);
      if (to - from < w * 0.6) continue;
      const c = corr(g.slice(from - (s + lag), to - (s + lag)), refEnv.slice(from, to));
      if (c > best.corr) best = { corr: c, lag };
    }
    const refSlice = refEnv.slice(s, s + w);
    const refLevel = refSlice.reduce((a, b) => a + b, 0) / (refSlice.length || 1);
    windows.push({ start: round2(s * hopMs / 1000), corr: round2(best.corr), lagMs: best.lag * hopMs, silent: refLevel < level * QC_THRESHOLDS.audioSilenceFactor });
  }
  return windows;
}

export function evaluateChunk({ seam, jumps, audio, generatedDuration, expectedDuration }, t = QC_THRESHOLDS) {
  const failures = [];
  if (Number.isFinite(seam) && seam > t.seamMax) failures.push({ code: 'seam_jump', detail: `接缝差异 ${round2(seam)} > ${t.seamMax}` });
  for (const j of jumps ?? []) failures.push({ code: 'unexplained_jump', detail: `${j.time}s 跳变 ${j.score}（原片同一时刻没有硬切）` });
  for (const w of (audio ?? []).filter(x => !x.silent)) {
    if (w.corr < t.audioMinCorr) failures.push({ code: 'audio_mismatch', detail: `${w.start}s 起原声相关 ${w.corr}` });
    else if (Math.abs(w.lagMs) > t.audioMaxLagMs) failures.push({ code: 'audio_offset', detail: `${w.start}s 起偏移 ${w.lagMs}ms` });
  }
  if (Number.isFinite(expectedDuration) && Number.isFinite(generatedDuration) && Math.abs(generatedDuration - expectedDuration) > 0.5) {
    failures.push({ code: 'duration_mismatch', detail: `时长 ${round2(generatedDuration)}s，应为 ${expectedDuration}s` });
  }
  return {
    pass: failures.length === 0,
    failures,
    humanChecks: ['脸/发型与人物参考一致', '手：只有她自己的手，指甲短且素色', '配饰：无原片发夹/戒指/吊牌等', '衣服：无分层/残片/凭空变化', '产品与产品图一致']
  };
}
