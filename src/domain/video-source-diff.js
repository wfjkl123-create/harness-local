// Pure source-vs-output comparison for source-video edits (swap / recast /
// motion transfer / restyle).  Adapted from the MIT-licensed scenario-alter
// skill (alter_check.py, Scenario Labs); the thresholds below were measured by
// that author on Seedance 2.5 and are NOT calibrated for this Harness or for
// Seedance 2.0.  Every result is advisory evidence for the user, never a
// review decision.

export const VIDEO_DIFF_MODES = Object.freeze({
  swap: '替换某样东西（产品、道具、服装、发型）',
  recast: '换人',
  motion: '换场景或换整体世界（保留表演）',
  restyle: '换画风'
});

export const VIDEO_DIFF_THRESHOLDS = Object.freeze({
  calibration: 'uncalibrated: third-party Seedance 2.5 measurements (scenario-alter, 2026-10-13/21)',
  structureFloor: Object.freeze({ swap: 0.45, recast: 0.45, motion: 0.08, restyle: 0.12 }),
  changedArea: Object.freeze({ swap: [0.004, 0.55], recast: [0.01, 0.55], motion: [0.05, 1], restyle: [0.15, 1] }),
  restyleStructureMax: 0.65,
  motionCorrelationMin: 0.6,
  pixelChangeLevel: 40,
  midDriftMinFrames: 6,
  tailWindowFrames: 12,
  frozenRunFrames: 3
});

function assertClip(clip, field, channels) {
  if (!clip || !Number.isInteger(clip.width) || !Number.isInteger(clip.height) || !Array.isArray(clip.frames)) {
    throw new TypeError(`${field} must be { width, height, frames[] }`);
  }
  const size = clip.width * clip.height * channels;
  for (const frame of clip.frames) {
    if (!(frame instanceof Uint8Array) || frame.length !== size) throw new TypeError(`${field} frames must be Uint8Array of ${size} bytes`);
  }
}

export function edgeMap(frame, width, height) {
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      const gx = x > 0 && x < width - 1 ? frame[i + 1] - frame[i - 1] : 0;
      const gy = y > 0 && y < height - 1 ? frame[i + width] - frame[i - width] : 0;
      out[i] = Math.hypot(gx, gy);
    }
  }
  return out;
}

export function correlation(a, b, length = Math.min(a.length, b.length)) {
  let ma = 0; let mb = 0;
  for (let i = 0; i < length; i += 1) { ma += a[i]; mb += b[i]; }
  ma /= length; mb /= length;
  let num = 0; let da = 0; let db = 0;
  for (let i = 0; i < length; i += 1) {
    const x = a[i] - ma; const y = b[i] - mb;
    num += x * y; da += x * x; db += y * y;
  }
  const d = Math.sqrt(da * db);
  return d > 0 ? num / d : 0;
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function stdev(values) {
  if (!values.length) return 0;
  const m = values.reduce((s, v) => s + v, 0) / values.length;
  return Math.sqrt(values.reduce((s, v) => s + (v - m) ** 2, 0) / values.length);
}

// Average f x f blocks so motion follows bodies and the camera rather than
// rain, neon or water shimmer.
export function poolFrame(frame, width, height, factor = 8) {
  const w = Math.floor(width / factor); const h = Math.floor(height / factor);
  const out = new Float32Array(w * h);
  for (let by = 0; by < h; by += 1) {
    for (let bx = 0; bx < w; bx += 1) {
      let sum = 0;
      for (let y = 0; y < factor; y += 1) {
        const row = (by * factor + y) * width + bx * factor;
        for (let x = 0; x < factor; x += 1) sum += frame[row + x];
      }
      out[by * w + bx] = sum / (factor * factor);
    }
  }
  return out;
}

function meanAbsDiff(a, b, length) {
  let s = 0;
  for (let i = 0; i < length; i += 1) s += Math.abs(a[i] - b[i]);
  return s / length;
}

function runsOf(indices) {
  const runs = [];
  for (const i of indices) {
    const last = runs.at(-1);
    if (last && i === last[1] + 1) last[1] = i;
    else runs.push([i, i]);
  }
  return runs;
}

/**
 * Compare grayscale source/output frames (same width; heights cropped to the
 * smaller) and optional small RGB frames for the changed-area measure.
 * Returns metrics plus findings with frame ranges the user should look at.
 */
export function analyzeVideoSourceDiff({ source, output, sourceColor, outputColor, mode }) {
  if (!Object.hasOwn(VIDEO_DIFF_MODES, mode)) throw new TypeError(`mode must be one of ${Object.keys(VIDEO_DIFF_MODES).join(', ')}`);
  assertClip(source, 'source', 1); assertClip(output, 'output', 1);
  if (source.width !== output.width) throw new TypeError('source and output must be decoded at the same width');
  const t = VIDEO_DIFF_THRESHOLDS;
  const width = source.width;
  const height = Math.min(source.height, output.height);
  const pixels = width * height;
  const n = Math.min(source.frames.length, output.frames.length);
  if (n < 2) throw new Error('need at least two comparable frames');
  const findings = [];

  if (Math.abs(source.frames.length - output.frames.length) > 1) {
    findings.push({ kind: 'length', message: `帧数不一致：原片 ${source.frames.length} 帧，成片 ${output.frames.length} 帧`, startFrame: Math.min(source.frames.length, output.frames.length), endFrame: Math.max(source.frames.length, output.frames.length) - 1 });
  }

  const structure = [];
  for (let i = 0; i < n; i += 1) {
    structure.push(correlation(edgeMap(source.frames[i], width, height), edgeMap(output.frames[i], width, height), pixels));
  }
  const structureMedian = median(structure);
  const mad = median(structure.map(v => Math.abs(v - structureMedian))) + 1e-3;
  const drops = structure.flatMap((v, i) => (v < structureMedian - 4 * mad && v < 0.75 * structureMedian ? [i] : []));

  if (mode === 'restyle' && structureMedian > t.restyleStructureMax) {
    findings.push({ kind: 'restyle_incomplete', message: `结构相关中位数 ${structureMedian.toFixed(2)} > ${t.restyleStructureMax}：原片的照片质感大量保留（可能只是调色，或人物画了但背景仍是照片）。可考虑把第一帧重画成目标风格作为首帧参考` });
  }
  if (structureMedian < t.structureFloor[mode]) {
    findings.push({ kind: 'structure_low', message: `结构相关中位数 ${structureMedian.toFixed(2)} < ${t.structureFloor[mode]}：改动范围可能超出了要改的那一样东西` });
  }

  const minorDips = [];
  for (const [start, end] of runsOf(drops)) {
    if (end >= n - 2 && start >= n - t.tailWindowFrames) {
      findings.push({ kind: 'tail_drift', startFrame: start, endFrame: n - 1, trimFrames: n - start, message: `结尾第 ${start}–${n - 1} 帧偏离原片（共 ${n - start} 帧）。是否裁掉由你判断，可看对应差异片段` });
    } else if (mode === 'swap' && end - start + 1 >= t.midDriftMinFrames) {
      findings.push({ kind: 'mid_drift', startFrame: start, endFrame: end, message: `第 ${start}–${end} 帧偏离原片结构：这里重建的内容可能超出了替换的那样东西` });
    } else {
      minorDips.push([start, end]);
    }
  }

  let changedArea = null;
  if (sourceColor && outputColor) {
    assertClip(sourceColor, 'sourceColor', 3); assertClip(outputColor, 'outputColor', 3);
    const cw = sourceColor.width; const ch = Math.min(sourceColor.height, outputColor.height);
    const m = Math.min(sourceColor.frames.length, outputColor.frames.length);
    const shares = [];
    for (let f = 0; f < m; f += 1) {
      const a = sourceColor.frames[f]; const b = outputColor.frames[f];
      let changed = 0;
      for (let p = 0; p < cw * ch; p += 1) {
        const k = p * 3;
        const d = Math.max(Math.abs(a[k] - b[k]), Math.abs(a[k + 1] - b[k + 1]), Math.abs(a[k + 2] - b[k + 2]));
        if (d > t.pixelChangeLevel) changed += 1;
      }
      shares.push(changed / (cw * ch));
    }
    changedArea = median(shares);
    const [lo, hi] = t.changedArea[mode];
    if (changedArea < lo) findings.push({ kind: 'change_missing', message: `只有 ${(changedArea * 100).toFixed(1)}% 的画面与原片不同，改动可能没有生效（预期至少 ${(lo * 100).toFixed(1)}%）` });
    else if (changedArea > hi) findings.push({ kind: 'change_excessive', message: `${(changedArea * 100).toFixed(0)}% 的画面变了，对"${VIDEO_DIFF_MODES[mode]}"来说改动面积偏大` });
  }

  const fineSource = []; const fineOutput = []; const coarseSource = []; const coarseOutput = [];
  let prevS = poolFrame(source.frames[0], width, height); let prevO = poolFrame(output.frames[0], width, height);
  for (let i = 1; i < n; i += 1) {
    fineSource.push(meanAbsDiff(source.frames[i], source.frames[i - 1], pixels));
    fineOutput.push(meanAbsDiff(output.frames[i], output.frames[i - 1], pixels));
    const curS = poolFrame(source.frames[i], width, height); const curO = poolFrame(output.frames[i], width, height);
    coarseSource.push(meanAbsDiff(curS, prevS, curS.length));
    coarseOutput.push(meanAbsDiff(curO, prevO, curO.length));
    prevS = curS; prevO = curO;
  }
  const motionCorrelation = n > 3 ? correlation(coarseSource, coarseOutput) : 1;
  if (motionCorrelation < t.motionCorrelationMin && stdev(fineSource) > 0.3) {
    findings.push({ kind: 'motion_mismatch', message: `动作节奏相关 ${motionCorrelation.toFixed(2)} < ${t.motionCorrelationMin}：成片可能被重新计时或冻结` });
  }

  const base = median(coarseOutput) + 1e-3;
  const jumps = coarseOutput.flatMap((v, i) => (v > 3 * coarseSource[i] + 2 && v > 3 * base ? [i + 1] : []));
  for (const frame of jumps) {
    findings.push({ kind: 'jump', startFrame: frame, endFrame: frame, message: `第 ${frame} 帧突变：成片这一帧的变化远大于原片（姿态重置、跳切或变形）` });
  }

  let runLength = 0;
  for (let i = 0; i < fineOutput.length; i += 1) {
    runLength = fineOutput[i] < 0.25 && fineSource[i] > 1.2 ? runLength + 1 : 0;
    if (runLength === t.frozenRunFrames) {
      const start = i - t.frozenRunFrames + 2;
      let end = i + 1;
      while (end < fineOutput.length && fineOutput[end] < 0.25 && fineSource[end] > 1.2) end += 1;
      findings.push({ kind: 'frozen', startFrame: start, endFrame: end, message: `第 ${start}–${end} 帧成片静止，而原片在动` });
    }
  }

  return {
    mode,
    modeLabel: VIDEO_DIFF_MODES[mode],
    framesCompared: n,
    sourceFrames: source.frames.length,
    outputFrames: output.frames.length,
    metrics: {
      changedArea: changedArea === null ? null : Number(changedArea.toFixed(4)),
      structureMedian: Number(structureMedian.toFixed(3)),
      structureMin: Number(Math.min(...structure).toFixed(3)),
      motionCorrelation: Number(motionCorrelation.toFixed(3))
    },
    structurePerFrame: structure.map(v => Number(v.toFixed(3))),
    minorStructureDips: minorDips,
    findings,
    signal: findings.length ? 'LOOK' : 'NO_AUTOMATIC_FLAG'
  };
}

/** Merge flagged frame ranges, padded with context, into clip windows. */
export function findingWindows(findings, frameCount, context = 12) {
  const ranges = findings
    .filter(f => Number.isInteger(f.startFrame) && Number.isInteger(f.endFrame))
    .map(f => ({ start: Math.max(0, f.startFrame - context), end: Math.min(frameCount - 1, f.endFrame + context), kinds: [f.kind] }))
    .sort((a, b) => a.start - b.start);
  const merged = [];
  for (const r of ranges) {
    const last = merged.at(-1);
    if (last && r.start <= last.end + 1) {
      last.end = Math.max(last.end, r.end);
      for (const k of r.kinds) if (!last.kinds.includes(k)) last.kinds.push(k);
    } else merged.push({ ...r, kinds: [...r.kinds] });
  }
  return merged;
}
