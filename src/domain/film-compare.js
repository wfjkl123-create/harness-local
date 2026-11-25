// Pure whole-film checks for a generated film (one or more segments) against an
// optional source clip: shot list and timing, segment seams, frozen holds,
// silent segments and total length.  Inputs are decoded numbers only; no I/O.
// Every result is advisory evidence for the person reviewing the film.

import { frameDiffs, detectHardCuts, median } from './source-inventory.js';

export const FILM_THRESHOLDS = Object.freeze({
  calibration: 'uncalibrated: starting values, adjust after real projects',
  analysisFps: 10,
  cutRatio: 6,
  cutFloor: 12,
  seamSmoothMax: 15,          // mean abs gray difference (0–255) between last and first frame
  seamSourceCutTolerance: 0.5,
  shotGapPenaltySeconds: 1.0, // alignment cost of leaving a shot unmatched
  shotDurationAbs: 0.5,
  shotDurationRatio: 0.3,
  shotStartDrift: 1.0,
  frozenSeconds: 1.0,
  frozenDiffMax: 0.4,
  frozenSourceMotionMin: 1.0,
  silentPeak: 300,            // int16 peak below this = no usable sound
  totalDurationTolerance: 1.0,
  // frame-by-frame stutter at the film's own fps (卡顿：重复帧、闪一下的坏帧、突然跳一下)
  glitchWindow: 6,            // frames on each side for the local motion level
  glitchMovingMin: 1.0,       // local median diff above this = the picture is moving
  glitchDuplicateMax: 0.15,   // a diff this small while moving = a repeated frame
  glitchSpikeRatio: 4,        // a diff this many times the local median = a jump
  glitchSpikeFloor: 6,
  glitchCutTolerance: 0.15    // seconds: spikes this close to a detected cut are the cut itself
});

const round2 = v => Math.round(v * 100) / 100;

/** Cut times (seconds) -> contiguous shots covering [0, duration]. */
export function shotsFromCuts(cutTimes, duration) {
  const inner = [...new Set(cutTimes.map(round2))].filter(t => t > 0.05 && t < duration - 0.05).sort((a, b) => a - b);
  const bounds = [0, ...inner, round2(duration)];
  const shots = [];
  for (let i = 0; i + 1 < bounds.length; i += 1) {
    shots.push({ index: i + 1, start: round2(bounds[i]), end: round2(bounds[i + 1]), duration: round2(bounds[i + 1] - bounds[i]) });
  }
  return shots;
}

export function detectShots(grayFrames, fps, duration, t = FILM_THRESHOLDS) {
  if (grayFrames.length < 2) return { threshold: null, cuts: [], shots: shotsFromCuts([], duration) };
  const { threshold, cuts } = detectHardCuts(frameDiffs(grayFrames), fps, { ratio: t.cutRatio, floor: t.cutFloor });
  return { threshold, cuts: cuts.map(c => ({ time: c.time, score: c.score })), shots: shotsFromCuts(cuts.map(c => c.time), duration) };
}

/**
 * Order-preserving alignment of two shot lists by start time (edit distance
 * with a gap cost), so one missing or extra shot does not shift every later pair.
 */
export function alignShots(sourceShots, filmShots, t = FILM_THRESHOLDS, scale = 1) {
  const n = sourceShots.length; const m = filmShots.length; const gap = t.shotGapPenaltySeconds;
  const cost = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  const move = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1)); // 1 pair, 2 source-only, 3 film-only
  for (let i = 1; i <= n; i += 1) { cost[i][0] = i * gap; move[i][0] = 2; }
  for (let j = 1; j <= m; j += 1) { cost[0][j] = j * gap; move[0][j] = 3; }
  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      const pair = cost[i - 1][j - 1] + Math.abs(sourceShots[i - 1].start * scale - filmShots[j - 1].start) + 0.5 * Math.abs(sourceShots[i - 1].duration * scale - filmShots[j - 1].duration);
      const del = cost[i - 1][j] + gap; const ins = cost[i][j - 1] + gap;
      if (pair <= del && pair <= ins) { cost[i][j] = pair; move[i][j] = 1; }
      else if (del <= ins) { cost[i][j] = del; move[i][j] = 2; }
      else { cost[i][j] = ins; move[i][j] = 3; }
    }
  }
  const rows = [];
  let i = n; let j = m;
  while (i > 0 || j > 0) {
    const step = move[i][j];
    if (step === 1) { rows.push({ source: sourceShots[i - 1], film: filmShots[j - 1] }); i -= 1; j -= 1; }
    else if (step === 2) { rows.push({ source: sourceShots[i - 1], film: null }); i -= 1; }
    else { rows.push({ source: null, film: filmShots[j - 1] }); j -= 1; }
  }
  return rows.reverse();
}

/** scale = film length / source length; a deliberately shortened remake is judged on the scaled clock. */
export function judgeShotRows(rows, t = FILM_THRESHOLDS, scale = 1) {
  return rows.map(row => {
    const issues = [];
    if (!row.film) issues.push('成片缺这一镜');
    else if (!row.source) issues.push('原片没有这一镜');
    else {
      const expected = row.source.duration * scale;
      const d = row.film.duration - expected;
      if (Math.abs(d) > Math.max(t.shotDurationAbs, t.shotDurationRatio * expected)) issues.push(`时长${d > 0 ? '长' : '短'} ${round2(Math.abs(d))}s`);
      const drift = row.film.start - row.source.start * scale;
      if (Math.abs(drift) > t.shotStartDrift) issues.push(`起点${drift > 0 ? '晚' : '早'} ${round2(Math.abs(drift))}s`);
    }
    return { ...row, issues };
  });
}

/** Runs where the film holds still for ≥ frozenSeconds (and, when a source is given, the source moves). */
export function frozenSpans(filmGray, fps, sourceGray = null, t = FILM_THRESHOLDS) {
  const film = frameDiffs(filmGray);
  const src = sourceGray ? frameDiffs(sourceGray) : null;
  const minRun = Math.max(2, Math.round(t.frozenSeconds * fps));
  const spans = [];
  let start = null;
  const close = end => { if (start !== null && end - start >= minRun) spans.push({ start: round2((start + 1) / fps), end: round2((end + 1) / fps) }); start = null; };
  for (let i = 0; i < film.length; i += 1) {
    const still = film[i] < t.frozenDiffMax && (!src || i >= src.length || src[i] > t.frozenSourceMotionMin);
    if (still) { if (start === null) start = i; } else close(i);
  }
  close(film.length);
  return spans;
}

/**
 * Stutter at native fps.  duplicates: a frame repeated while the picture moves;
 * flashes: one odd frame (big change in, big change back, neighbours alike);
 * jumps: a sudden big change that is not a detected hard cut.
 * grayFrames are decoded at the film's own fps; cutTimes are the detected shot cuts.
 */
export function frameGlitches(grayFrames, fps, cutTimes = [], t = FILM_THRESHOLDS) {
  const d = frameDiffs(grayFrames);
  const out = { duplicates: [], flashes: [], jumps: [] };
  if (d.length < 3) return out;
  const local = i => median(d.slice(Math.max(0, i - t.glitchWindow), i).concat(d.slice(i + 1, i + 1 + t.glitchWindow)));
  const nearCut = time => cutTimes.some(c => Math.abs(c - time) <= t.glitchCutTolerance);
  const diffOf = (a, b) => { let s = 0; for (let p = 0; p < a.length; p += 1) s += Math.abs(a[p] - b[p]); return s / a.length; };
  for (let i = 0; i < d.length; i += 1) {
    const time = round2((i + 1) / fps);
    const level = local(i);
    if (level > t.glitchMovingMin && d[i] < t.glitchDuplicateMax) { out.duplicates.push({ time }); continue; }
    const big = x => x > Math.max(t.glitchSpikeFloor, t.glitchSpikeRatio * level);
    if (!big(d[i]) || nearCut(time)) continue;
    if (i + 1 < d.length && big(d[i + 1]) && diffOf(grayFrames[i], grayFrames[i + 2]) < Math.max(t.glitchSpikeFloor, 2.5 * level)) {
      out.flashes.push({ time, score: round2(d[i]) });
      i += 1;
      continue;
    }
    out.jumps.push({ time, score: round2(d[i]) });
  }
  // a run of repeated frames is one stutter, reported at its start
  out.duplicates = out.duplicates.filter((x, k, all) => k === 0 || round2(x.time - all[k - 1].time) > round2(1.5 / fps));
  return out;
}

export function classifySeam({ diff, time, sourceCutTimes = null }, t = FILM_THRESHOLDS) {
  if (diff <= t.seamSmoothMax) return { status: 'smooth', note: '接得上（画面差异小）' };
  if (sourceCutTimes && sourceCutTimes.some(c => Math.abs(c - time) <= t.seamSourceCutTolerance)) {
    return { status: 'matches_source_cut', note: '画面变化大，但原片同一时刻也是硬切' };
  }
  return { status: 'look', note: '画面变化大：若这里本该是连续动作就是跳帧/错位；若是有意切镜，确认人物、站位、服装、光线接得上' };
}

export function peakLevel(samples) {
  let peak = 0;
  for (let i = 0; i < samples.length; i += 1) { const a = Math.abs(samples[i]); if (a > peak) peak = a; }
  return peak;
}

// ---- source-voice check, one segment at a time -------------------------------------------
// Until 2026-11-25 the voice check correlated the joined film with the source range as one
// track.  Generated segments rarely match the source length (#5 MAGI-2: 11.28/8.08/12.24 s
// for 10.5/7.9/11.8 s), so the offset piled up seam after seam and 50 of 61 windows read as
// "revoiced" although the user heard the source voice.  Now each segment is anchored on its
// own (best offset within ±3 s of where the previous one ended), then every 0.5 s window may
// follow the voice by ±0.3 s from the last window that matched, which absorbs pauses the
// model inserts.  Replayed on #5: right source part 30–69 % of windows match, wrong part ≤ 9 %.
export const VOICE_CHECK = Object.freeze({
  calibration: 'uncalibrated: set on one project (2026-11-25 #5 MAGI-2); adjust after more real films',
  hopMs: 10, windowHops: 50, anchorRangeHops: 300, anchorStepHops: 5, anchorLagHops: 15, trackHops: 30,
  minCorr: 0.85, silenceFactor: 0.25,
  replacedLowShare: 0.7   // more than this share of judged windows unmatched → likely revoiced or replaced
});

function pearson(x, y) {
  const n = Math.min(x.length, y.length);
  if (n < 5) return 0;
  let mx = 0; let my = 0;
  for (let i = 0; i < n; i += 1) { mx += x[i]; my += y[i]; }
  mx /= n; my /= n;
  let sxy = 0; let sx = 0; let sy = 0;
  for (let i = 0; i < n; i += 1) { const a = x[i] - mx; const b = y[i] - my; sxy += a * b; sx += a * a; sy += b * b; }
  return sx && sy ? sxy / Math.sqrt(sx * sy) : 0;
}

function bestNear(win, ref, center, radius, w) {
  let best = { corr: -1, at: center };
  for (let at = center - radius; at <= center + radius; at += 1) {
    if (at < 0 || at + w > ref.length) continue;
    const c = pearson(win, ref.subarray ? ref.subarray(at, at + w) : ref.slice(at, at + w));
    if (c > best.corr) best = { corr: c, at };
  }
  return best;
}

function anchorSegment(env, ref, expected, v) {
  const w = v.windowHops;
  let best = { matched: -1, anchor: expected };
  for (let a = expected - v.anchorRangeHops; a <= expected + v.anchorRangeHops; a += v.anchorStepHops) {
    let matched = 0;
    for (let s = 0; s + w <= env.length; s += w) if (bestNear(env.slice(s, s + w), ref, s + a, v.anchorLagHops, w).corr >= v.minCorr) matched += 1;
    if (matched > best.matched || (matched === best.matched && Math.abs(a - expected) < Math.abs(best.anchor - expected))) best = { matched, anchor: a };
  }
  return best.anchor;
}

const verdictOf = (judged, low, v) => (low === 0 ? 'source_voice_kept' : low / (judged || 1) > v.replacedLowShare ? 'likely_revoiced_or_replaced' : 'mostly_kept_check_listed_windows');

/**
 * segments: [{ index, filmStart (s), env (RMS envelope at v.hopMs) }] in film order; refEnv: envelope of the
 * source range.  Returns per-segment anchors and windows (in film time) and an overall verdict, the worst one.
 */
export function segmentVoiceCheck(segments, refEnv, v = VOICE_CHECK) {
  const level = median(refEnv.filter(x => x > 0)) || 0;
  const w = v.windowHops; const toSec = h => round2(h * v.hopMs / 1000);
  const out = []; let expected = 0;
  const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
  const edge = Math.round(1000 / v.hopMs); // lead-in / tail silence a model adds at a clip's ends is not a missing voice
  for (const seg of segments) {
    if (!seg.env?.length) {
      out.push({ index: seg.index, judgedWindows: 0, lowWindows: [], verdict: 'no_audio' });
      expected += Math.round((seg.duration ?? 0) * 1000 / v.hopMs);
      continue;
    }
    const anchor = anchorSegment(seg.env, refEnv, expected, v);
    const windows = []; let lag = 0;
    for (let s = 0; s + w <= seg.env.length; s += w) {
      const win = seg.env.slice(s, s + w);
      const best = bestNear(win, refEnv, s + anchor + lag, v.trackHops, w);
      const at = s + anchor + lag;
      const refSlice = at < 0 || at + w > refEnv.length ? [] : refEnv.slice(at, at + w);
      const atEdge = s < edge || s + w > seg.env.length - edge;
      const silent = best.corr === -1 || refSlice.length < w || mean(refSlice) < level * v.silenceFactor || (atEdge && mean(win) < level * v.silenceFactor);
      windows.push({ start: round2(seg.filmStart + s * v.hopMs / 1000), corr: round2(best.corr), offsetMs: (best.at - s - anchor) * v.hopMs, silent });
      if (best.corr >= v.minCorr) lag = best.at - s - anchor;
    }
    const judged = windows.filter(x => !x.silent); const low = judged.filter(x => x.corr < v.minCorr);
    out.push({
      index: seg.index, sourceStart: toSec(anchor), expectedSourceStart: toSec(expected), shiftSeconds: toSec(anchor - expected),
      judgedWindows: judged.length, lowWindows: low.map(x => ({ start: x.start, corr: x.corr })), verdict: verdictOf(judged.length, low.length, v)
    });
    expected = anchor + Math.max(seg.env.length, Math.round((seg.duration ?? 0) * 1000 / v.hopMs));
  }
  const rank = { likely_revoiced_or_replaced: 3, mostly_kept_check_listed_windows: 2, no_audio: 1, source_voice_kept: 0 };
  const scored = out.filter(s => s.verdict !== 'no_audio');
  const verdict = scored.length ? scored.reduce((a, s) => (rank[s.verdict] > rank[a] ? s.verdict : a), 'source_voice_kept') : 'no_audio';
  return {
    method: 'per_segment_anchor_v1', calibration: v.calibration, verdict,
    judgedWindows: out.reduce((n, s) => n + s.judgedWindows, 0),
    lowWindows: out.flatMap(s => s.lowWindows),
    segments: out
  };
}

/** Collect findings from the measured pieces; keeps the evidence next to each message. */
export function evaluateFilm({ seams = [], shotRows = null, sourceShotCount = null, filmShotCount, frozen = [], glitches = null, segmentsAudio = [], filmDuration, sourceDuration = null, voice = null, timeScale = 1 }, t = FILM_THRESHOLDS) {
  const findings = [];
  if (glitches) {
    const list = (arr, label) => { if (arr.length) findings.push({ kind: 'glitch', time: arr[0].time, message: `${label}：${arr.slice(0, 8).map(x => `${x.time}s`).join('、')}${arr.length > 8 ? ` 等 ${arr.length} 处` : ''}（看 motion/ 连拍图确认）` }); };
    list(glitches.flashes, '闪一下的坏帧');
    list(glitches.jumps, '画面突然跳一下（不是切镜）');
    list(glitches.duplicates, '重复帧（卡顿）');
  }
  for (const s of seams.filter(x => x.status === 'look')) {
    findings.push({ kind: 'seam', time: s.time, message: `第 ${s.after} 段→第 ${s.after + 1} 段接缝（${s.time}s）画面差异 ${s.diff}：${s.note}` });
  }
  for (const a of segmentsAudio.filter(x => !x.hasAudio || x.peak < t.silentPeak)) {
    findings.push({ kind: 'silent_segment', segment: a.index, message: `第 ${a.index} 段${a.hasAudio ? '声音几乎为零' : '没有音轨'}（规则要求生成时开声音）` });
  }
  for (const f of frozen) findings.push({ kind: 'frozen', time: f.start, message: `${f.start}–${f.end}s 画面静止${sourceDuration === null ? '' : '，而原片在动'}` });
  if (shotRows) {
    const missing = shotRows.filter(r => !r.film).length;
    const extra = shotRows.filter(r => !r.source).length;
    const timing = shotRows.filter(r => r.source && r.film && r.issues.length);
    if (missing || extra || timing.length || sourceShotCount !== filmShotCount) {
      const scaled = Math.abs(timeScale - 1) > 0.02 ? `（成片是原片的 ${round2(timeScale)} 倍长，已按比例换算后再对）` : '';
      const worst = timing.map(r => `原片第 ${r.source.index} 镜→成片第 ${r.film.index} 镜 ${r.issues.join('、')}`).slice(0, 5);
      findings.push({
        kind: 'shots',
        message: `逐镜对照${scaled}：原片 ${sourceShotCount} 镜、成片 ${filmShotCount} 镜；成片少了 ${missing} 镜、多出 ${extra} 镜、时长或位置差得多 ${timing.length} 镜${worst.length ? `，例如 ${worst.join('；')}` : ''}。看 report.md 的逐镜表和 shots 图判断哪些是有意压缩（自动切点检测，快速动作可能误判）`
      });
    }
  }
  if (Number.isFinite(sourceDuration) && Math.abs(filmDuration - sourceDuration) > t.totalDurationTolerance) {
    findings.push({ kind: 'total_duration', message: `总时长 ${round2(filmDuration)}s，原片这一段 ${round2(sourceDuration)}s，差 ${round2(filmDuration - sourceDuration)}s` });
  }
  if (voice && voice.verdict !== 'source_voice_kept') {
    const perSegment = (voice.segments ?? []).filter(s => s.verdict !== 'source_voice_kept').map(s => (s.verdict === 'no_audio' ? `第 ${s.index} 段没有声音`
      : `第 ${s.index} 段 ${s.judgedWindows} 个半秒里 ${s.lowWindows.length} 个对不上${Math.abs(s.shiftSeconds) >= 0.2 ? `（对上原片 ${s.sourceStart}s 起，比按上一段推算的${s.shiftSeconds > 0 ? '晚' : '早'} ${Math.abs(s.shiftSeconds)} 秒，已按段对齐）` : ''}`));
    findings.push({ kind: 'voice', message: `原声保留检查：${voice.verdict}${perSegment.length ? `；${perSegment.join('；')}` : ''}，需要人听的时段 ${voice.lowWindows.map(w => `${w.start}s`).join('、') || '无'}` });
  }
  return { findings, signal: findings.length ? 'LOOK' : 'NO_AUTOMATIC_FLAG' };
}
