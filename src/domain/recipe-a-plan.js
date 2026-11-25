// Recipe A ("原片三换" by the keyframe method): pure planning.
// Source clip -> segments (4–15s, cut on hard cuts or speech pauses) -> key frame times per segment.
// See docs/rules/recipe-a-keyframe-swap.md. No side effects here.

export const RECIPE_A_LIMITS = Object.freeze({ minSeconds: 4, maxSeconds: 15, framesPerSegment: 5, minFrameGap: 1.2, edgePad: 0.3, afterCutPad: 0.15 });

const round2 = value => Math.round(value * 100) / 100;

function numbers(values, label) {
  if (!Array.isArray(values)) throw new TypeError(`${label} must be an array`);
  return values.map(Number).filter(Number.isFinite).sort((a, b) => a - b);
}

/** Choose segment boundaries. `silences` are [start, end] pairs; their midpoints are candidate cut points. */
export function planSegments({ duration, cuts = [], silences = [], minSeconds = RECIPE_A_LIMITS.minSeconds, maxSeconds = RECIPE_A_LIMITS.maxSeconds }) {
  if (!(duration > 0)) throw new TypeError('duration must be a positive number');
  if (!(minSeconds > 0) || !(maxSeconds >= minSeconds * 2)) throw new TypeError('maxSeconds must be at least twice minSeconds');
  const hard = numbers(cuts, 'cuts').filter(t => t > 0 && t < duration);
  const soft = silences.map(([a, b]) => (Number(a) + Number(b)) / 2).filter(t => t > 0 && t < duration);
  const candidates = [...hard.map(time => ({ time, kind: 'hard_cut' })), ...soft.map(time => ({ time, kind: 'pause' }))].sort((a, b) => a.time - b.time);
  const boundaries = [];
  let position = 0;
  while (duration - position > maxSeconds) {
    const usable = candidates.filter(({ time }) => time >= position + minSeconds && time <= position + maxSeconds && duration - time >= minSeconds);
    // Latest hard cut in the window wins; otherwise the latest pause; otherwise a forced cut.
    const pick = usable.filter(c => c.kind === 'hard_cut').at(-1) ?? usable.at(-1)
      ?? { time: duration - (position + maxSeconds) >= minSeconds ? position + maxSeconds : position + (duration - position) / 2, kind: 'forced' };
    boundaries.push({ time: round2(pick.time), kind: pick.kind });
    position = pick.time;
  }
  const edges = [{ time: 0, kind: 'start' }, ...boundaries, { time: round2(duration), kind: 'end' }];
  return edges.slice(0, -1).map((edge, index) => {
    const start = edge.time; const end = edges[index + 1].time;
    return {
      index: index + 1, start, end, duration: round2(end - start), startsOn: edge.kind,
      cuts: hard.filter(t => t > start + 0.05 && t < end - 0.05).map(t => round2(t - start)),
      warnings: [
        ...(end - start < minSeconds ? [`shorter than ${minSeconds}s: the platform may reject it`] : []),
        ...(edge.kind === 'forced' ? ['no hard cut or pause available: this boundary falls mid-action'] : [])
      ]
    };
  });
}

/** Key frame times (seconds from segment start): every shot start first, then fill the largest gaps. */
export function pickKeyframes(segment, { maxFrames = RECIPE_A_LIMITS.framesPerSegment, minGap = RECIPE_A_LIMITS.minFrameGap } = {}) {
  const { duration, cuts = [] } = segment;
  const { edgePad, afterCutPad } = RECIPE_A_LIMITS;
  const last = Math.max(duration - edgePad, 0);
  let shots = [Math.min(edgePad, duration / 2), ...cuts.map(t => Math.min(t + afterCutPad, last))];
  if (shots.length > maxFrames) {
    shots = Array.from({ length: maxFrames }, (_, i) => shots[Math.round(i * (shots.length - 1) / (maxFrames - 1 || 1))]);
  }
  shots = [...new Set(shots.map(round2))].sort((a, b) => a - b);
  // Spare frames go to the longest shots, evenly spaced inside each shot, never closer than minGap.
  const spans = shots.map((start, i) => ({ start, end: i + 1 < shots.length ? shots[i + 1] : last, extra: 0 }));
  for (let spare = maxFrames - shots.length; spare > 0; spare -= 1) {
    const target = spans
      .map(span => ({ span, step: (span.end - span.start) / (span.extra + 2) }))
      .filter(({ step }) => step >= minGap)
      .sort((a, b) => b.step - a.step)[0];
    if (!target) break;
    target.span.extra += 1;
  }
  const times = spans.flatMap(({ start, end, extra }) =>
    Array.from({ length: extra + 1 }, (_, i) => round2(start + i * (end - start) / (extra + 1))));
  return times.map(time => ({ time, isShotStart: shots.includes(time) }));
}

export function fillTemplate(template, values) {
  return String(template).replace(/__([A-Z_]+)__/g, (whole, key) => (key in values ? String(values[key]) : whole));
}

export function frameName(segmentIndex, time) {
  return `seg${String(segmentIndex).padStart(2, '0')}-kf-${time.toFixed(2)}`;
}
