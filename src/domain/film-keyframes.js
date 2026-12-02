// Keyframe stills for kind-A films (生产经验第 36、39 条).  Pure rules only; the
// service drives the official LibTV CLI and the file system.
//
// Why (2026-12-01/02 1126 批): the batch scripts that made these keyframes
//  - grabbed the first image URL in `libtv node` output when generation was blocked,
//    which is an upstream reference image, so empty nodes were bound into videos and
//    three submissions were refused by the platform (10003);
//  - dropped keyframes from the middle when a segment had more than the MAGI-2 image
//    cap, leaving a 7-second hole without any keyframe (1126-1 S1);
//  - rewrote work/kf/plan.json from parallel processes and lost one entry.

export const KF_PLAN = 'work/kf/plan.json';
export const KF_OUT = 'work/kf/out';

// MAGI-2 mixed2video took 10 bound images per node in the 1126 batch (keyframes + face +
// product cards + scenes); audio and depth video are not counted.
export const MAGI2_MAX_IMAGES = 10;

// LibTV refuses (审核) both a plain source frame and finer pixelation of the 1126 batch's
// big-bust close-ups; whole-frame 24 px blocks went through (12/16 px and blur did not).
export const MOSAIC_BLOCK = 24;

/**
 * The node's own output only: `data.url` (string or list).  Never anything else in the
 * readback — params.imageList and upstream nodes carry reference images that look the
 * same.  Returns null when the node has no output (blocked or still running).
 */
export function nodeOwnOutputUrl(readback) {
  const data = readback?.data ?? readback;
  const url = data?.url;
  const first = Array.isArray(url) ? url.find(u => typeof u === 'string' && u.trim()) : url;
  return typeof first === 'string' && first.trim() ? first.trim() : null;
}

/** First nodeKey printed by `libtv node create` / `libtv upload` (JSON or JSON lines). */
export function nodeKeyFromOutput(stdout) {
  const text = String(stdout ?? '');
  try {
    const parsed = JSON.parse(text);
    const key = parsed?.nodeKey ?? parsed?.data?.nodeKey ?? parsed?.data?.id;
    if (typeof key === 'string' && key) return key;
  } catch { /* JSON lines: fall through */ }
  const match = text.match(/"nodeKey"\s*:\s*"([^"]+)"/);
  return match ? match[1] : null;
}

/** How many keyframe images fit beside the images every node binds anyway. */
export function keyframeSlots({ fixed, maxImages = MAGI2_MAX_IMAGES }) {
  if (!Number.isInteger(fixed) || fixed < 0) throw new TypeError('fixed must be a non-negative integer');
  return Math.max(0, maxImages - fixed);
}

/**
 * Keep at most `slots` keyframes spread evenly over [start, end]: for each of `slots`
 * evenly spaced target times take the nearest unused keyframe.  Both ends stay covered
 * and no stretch of the segment is left without a keyframe because the list was cut
 * from the middle.  Fewer keyframes than slots: all of them, in time order.
 */
export function pickKeyframesEvenly(frames, { start, end, slots }) {
  const sorted = [...frames].sort((a, b) => a.t - b.t);
  if (!Number.isInteger(slots) || slots < 0) throw new TypeError('slots must be a non-negative integer');
  if (sorted.length <= slots) return sorted;
  if (slots === 0) return [];
  const targets = slots === 1 ? [(start + end) / 2] : Array.from({ length: slots }, (_, i) => start + (end - start) * i / (slots - 1));
  const left = [...sorted]; const picked = [];
  for (const target of targets) {
    let best = 0;
    for (let i = 1; i < left.length; i++) if (Math.abs(left[i].t - target) < Math.abs(left[best].t - target)) best = i;
    picked.push(left.splice(best, 1)[0]);
  }
  return picked.sort((a, b) => a.t - b.t);
}

/** Largest gap (seconds) without a keyframe over [start, end], ends included. */
export function largestKeyframeGap(frames, { start, end }) {
  const times = [start, ...frames.map(f => f.t).filter(t => t > start && t < end).sort((a, b) => a - b), end];
  let gap = 0;
  for (let i = 1; i < times.length; i++) gap = Math.max(gap, times[i] - times[i - 1]);
  return Math.round(gap * 100) / 100;
}

/**
 * Merge entries into a plan by name (later fields win, earlier fields kept), sorted by
 * time.  Pure: the caller reads and writes the file under the project lock.
 */
export function upsertPlanEntries(plan, entries) {
  const byName = new Map((Array.isArray(plan) ? plan : []).map(e => [e.name, e]));
  for (const entry of entries) {
    if (!entry?.name) throw new TypeError('plan entry needs a name');
    byName.set(entry.name, { ...(byName.get(entry.name) ?? {}), ...entry });
  }
  return [...byName.values()].sort((a, b) => (a.t ?? 0) - (b.t ?? 0) || String(a.name).localeCompare(String(b.name)));
}

/** ffmpeg filter for whole-frame pixel blocks of `block` px (nearest-neighbour back up). */
export function mosaicFilter(block = MOSAIC_BLOCK) {
  if (!Number.isInteger(block) || block < 2) throw new TypeError('mosaic block must be an integer ≥ 2');
  return `scale=trunc(iw/${block}):trunc(ih/${block}),scale=iw*${block}:ih*${block}:flags=neighbor`;
}
