// 原片镜头地图与背景一致性（生产经验第 36 条，用户 2026-11-29）：
//   “原视频场景变了，你再跟着变；原视频场景是固定的，你就必须保持固定；原视频有运镜，你再去运镜”
//   “如果原视频没有切机位、没有切角度，你就绝对不要去做切分”
//   “人物的眼睛、说话的神态、情绪起伏、细微动作的前因后果，以及当下的语境，这些都得拆解得足够细”
// Pure functions over numbers measured by tools/asr-whisper/bg_track.py; no I/O.

export const SHOT_THRESHOLDS = Object.freeze({
  calibration: '2026-11-29 starting values (1128-2 tripod source measured ≤0.5% / ≤0.3%); adjust after the trial films',
  fixedScale: 0.02,        // |scale-1| within a shot still counts as a fixed camera
  fixedShift: 1.5,         // % of frame width
  sameSetupScale: 0.03,    // across a cut: background this close = same camera position (jump cut)
  sameSetupShift: 3,
  minInliers: 15,
  zoomNet: 0.04,           // net scale change that reads as a push-in / pull-out
  panNet: 4,               // net shift (% width) that reads as a pan / move
  followScale: 0.02,       // output background may differ this much from the source's own motion
  followShift: 1.5,
  movingScale: 0.05,       // source shot itself moves (handheld / push / pan): looser, measurement is noisier
  movingShift: 3,
  sustainedSamples: 2,     // consecutive off samples needed to fail (one-sample blips are measurement noise)
  reliableSourceInliers: 40,
  keyframeScale: 0.02,
  keyframeShift: 1.5,
  cutMatchSeconds: 0.35
});

const round2 = v => Math.round(v * 100) / 100;
const measured = s => s && typeof s.scale === 'number' && (s.inliers ?? 0) >= SHOT_THRESHOLDS.minInliers;
const shift = s => Math.hypot(s.dx ?? 0, s.dy ?? 0);

export const CAMERA_LABEL = Object.freeze({
  fixed: '固定机位', handheld: '手持晃动（不推拉、不摇移）', push_in: '推近', pull_out: '拉远', pan: '摇移/平移', unknown: '量不出来（背景特征太少）'
});

/** One shot's camera from samples measured against the shot's first frame. */
export function classifyShot(samples, t = SHOT_THRESHOLDS) {
  const ok = samples.filter(measured);
  if (ok.length < Math.max(2, Math.ceil(samples.length / 2))) return { camera: 'unknown', measuredShare: samples.length ? round2(ok.length / samples.length) : 0 };
  const maxScale = Math.max(...ok.map(s => Math.abs(s.scale - 1)));
  const maxShift = Math.max(...ok.map(shift));
  const last = ok[ok.length - 1];
  const base = { maxScaleChange: round2(maxScale * 100), maxShift: round2(maxShift), netScale: round2((last.scale - 1) * 100), netShift: round2(shift(last)) };
  if (maxScale <= t.fixedScale && maxShift <= t.fixedShift) return { camera: 'fixed', ...base };
  // scale < 1 maps a later, tighter frame back onto the first one: the camera moved in.
  if (Math.abs(last.scale - 1) >= t.zoomNet) return { camera: last.scale < 1 ? 'push_in' : 'pull_out', ...base };
  if (shift(last) >= t.panNet) return { camera: 'pan', ...base };
  return { camera: 'handheld', ...base };
}

/** Shot map from detected cuts and a bg_track run over the same source range. */
export function buildShotMap({ cuts, track }, t = SHOT_THRESHOLDS) {
  const start = track.start; const end = track.end;
  const bounds = [start, ...cuts.filter(c => c > start + 0.05 && c < end - 0.05), end];
  const shots = [];
  let setup = 1;
  for (let i = 0; i + 1 < bounds.length; i += 1) {
    const a = bounds[i]; const b = bounds[i + 1];
    const samples = track.samples.filter(s => s.t >= a && s.t < b);
    let cutFromPrevious = null;
    if (i > 0) {
      const pair = track.cutPairs.find(p => Math.abs(p.t - a) < 0.06);
      const same = measured(pair) && Math.abs(pair.scale - 1) <= t.sameSetupScale && shift(pair) <= t.sameSetupShift;
      if (!same) setup += 1;
      cutFromPrevious = { sameSetup: Boolean(same), ...(measured(pair) ? { scaleChange: round2((pair.scale - 1) * 100), shift: round2(shift(pair)) } : { measured: false }) };
    }
    shots.push({ index: i + 1, start: round2(a), end: round2(b), setup, cutFromPrevious, ...classifyShot(samples, t) });
  }
  return { kind: 'film_shot_map_v1', start: round2(start), end: round2(end), cuts: bounds.slice(1, -1).map(round2), setups: setup, shots, thresholds: t };
}

/** Parse "S1:0-12.93,S2:12.2-22.2" into windows in source seconds. */
export function parseWindows(plan) {
  if (typeof plan !== 'string' || !plan.trim()) throw new Error('--segments must look like "S1:0-12.93,S2:12.2-22.2"');
  const windows = {};
  for (const part of plan.split(',')) {
    const m = part.trim().match(/^([A-Za-z0-9_-]+):(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/);
    if (!m) throw new Error(`bad segment window "${part.trim()}"; use S1:0-12.93`);
    const [, key, a, b] = m;
    if (!(Number(b) > Number(a))) throw new Error(`segment window ${key} must end after it starts`);
    windows[key] = { start: Number(a), end: Number(b) };
  }
  return windows;
}

/** What the source does inside one segment window (times relative to the window start). */
export function windowFacts(map, window, transcript) {
  const shots = map.shots.filter(s => s.end > window.start + 0.05 && s.start < window.end - 0.05);
  const cuts = map.cuts.filter(c => c > window.start + 0.05 && c < window.end - 0.05).map(c => round2(c - window.start));
  const lines = (transcript?.segments ?? []).filter(s => s.end > window.start + 0.1 && s.start < window.end - 0.1 && String(s.text ?? '').trim());
  return {
    start: window.start, end: window.end, cuts, shots,
    allFixed: shots.length > 0 && shots.every(s => s.camera === 'fixed'),
    moving: shots.filter(s => ['push_in', 'pull_out', 'pan', 'handheld'].includes(s.camera)),
    setups: [...new Set(shots.map(s => s.setup))],
    lineCount: lines.length
  };
}

const NEGATION = /(不|没|别|禁止|避免|无|勿|never|\bno\b|\bnot\b|without)/i;
const CLAUSE_BREAK = /[，。；！？、,.;!?\n]/;
function unnegated(prompt, pattern) {
  const hits = [];
  for (const match of prompt.matchAll(pattern)) {
    let start = match.index;
    while (start > 0 && !CLAUSE_BREAK.test(prompt[start - 1])) start -= 1;
    if (!NEGATION.test(prompt.slice(start, match.index))) hits.push({ index: match.index, text: match[0] });
  }
  return hits;
}

const CAMERA_MOVE = /(推近|推进|推镜|拉远|拉镜|摇镜|横移|移镜|跟拍|环绕|运镜|镜头(缓慢|慢慢|逐渐)?(推|拉|摇|移|跟|转))/g;
const FIXED = /(固定机位|机位固定|三脚架|镜头全程不动|镜头不动)/;
const TIMED_CUT = /(\d+(?:\.\d+)?)\s*秒\s*(?:处)?\s*硬切/g;
const ANY_CUT = /(硬切|切镜|切到|切回|换机位|换角度)/g;

/** Prompt vs the source's cuts and camera in this window. */
export function shotPromptFindings(prompt, facts, t = SHOT_THRESHOLDS) {
  const text = String(prompt ?? '');
  const out = [];
  const add = (level, code, message) => out.push({ level, code, message });
  const promptCuts = [...text.matchAll(TIMED_CUT)].map(m => Number(m[1]));
  const extra = promptCuts.filter(c => !facts.cuts.some(s => Math.abs(s - c) <= t.cutMatchSeconds));
  const missing = facts.cuts.filter(s => !promptCuts.some(c => Math.abs(s - c) <= t.cutMatchSeconds));
  if (!facts.cuts.length && unnegated(text, ANY_CUT).length) {
    add('BLOCK', 'shot_extra_cut', '原片这一段是一个连续镜头、没有切镜，提示词里却写了硬切/切镜：删掉，全程一个镜头（用户：“原视频没有切机位、没有切角度，你就绝对不要去做切分”）');
  }
  if (extra.length) add('BLOCK', 'shot_extra_cut', `提示词在 ${extra.join('、')} 秒写了硬切，原片这一段没有：硬切只放在原片硬切的地方（原片：${facts.cuts.join('、') || '无'} 秒）`);
  if (missing.length) add('BLOCK', 'shot_cut_unwritten', `原片在本段 ${missing.join('、')} 秒有硬切，提示词没写成“X 秒硬切”：逐个写出，个数和原片一样`);
  const moves = unnegated(text, CAMERA_MOVE);
  if (facts.allFixed) {
    if (!FIXED.test(text)) add('BLOCK', 'camera_fixed_unwritten', '原片这一段是固定机位：提示词要写明“固定机位，镜头全程不动，不推拉、不摇移”');
    if (moves.length) add('BLOCK', 'camera_extra_move', `原片固定机位，提示词却写了运镜（“${moves[0].text}”）：删掉`);
  } else if (facts.moving.length && !moves.length && !/手持/.test(text)) {
    add('WARN', 'camera_move_unwritten', `原片本段有${[...new Set(facts.moving.map(s => CAMERA_LABEL[s.camera]))].join('、')}：提示词要照原片写出镜头怎么动`);
  }
  if (facts.setups.length === 1 && facts.cuts.length) {
    if (!/(同一机位|同一个机位|同机位|跳剪)/.test(text)) add('WARN', 'same_setup_unwritten', '本段的硬切都是同一机位的跳剪：写明“同一机位跳剪，背景、取景、景别不变，只有人物动作跳”');
  }
  return out;
}

// The heading line only: a line that starts with 逐句表演 (optionally after markdown #, ** or 【).
// The words in running text are not the section (1126 批: an opening sentence that said
// “按逐句表演衔接” was taken as the heading, so the real section was never read).
const PERF_HEADER = /^[ \t]*(?:#{1,6}[ \t]*|\*\*|【)?逐句表演/m;
const PERF_GROUPS = Object.freeze([
  ['视线', /(看|视线|眼神|目光|眼睛|盯|瞥|直视|注视|望|对着镜头|垂眼|抬眼)/],
  ['神态', /(表情|神态|神情|眉|嘴角|笑|皱|撇嘴|抿)/],
  ['语气', /(语气|语速|声音|音调|语调|轻声|加重|放慢|加快|拖长|停顿)/],
  ['前因', /(因为|为了|想|觉得|于是|所以|被|听到|看到|发现|刚)/]
]);

/** 逐句表演 block: one entry per spoken line, each with gaze, expression, tone and cause. */
export function performanceFindings(prompt, facts) {
  if (!facts.lineCount) return [];
  const text = String(prompt ?? '');
  const at = text.search(PERF_HEADER);
  const fix = `提示词要有“逐句表演”一节：本段 ${facts.lineCount} 句台词每句一条，写清为什么说这句（语境、想达到什么）、眼睛看哪里、表情怎么变、语气快慢轻重、手上小动作的起因（用户：“人物的眼睛、说话的神态、情绪起伏、细微动作的前因后果……都得拆解得足够细”）`;
  if (at < 0) return [{ level: 'BLOCK', code: 'performance_missing', message: fix }];
  const block = text.slice(at).split(/\n\s*\n/)[0];
  const entries = block.split('\n').slice(1).map(l => l.trim()).filter(l => /^(?:[-•·]|\d+(?:\.\d+)?\s*[–\-~至到]\s*\d)/.test(l) || /^「|^“/.test(l));
  const out = [];
  if (entries.length < facts.lineCount) out.push({ level: 'BLOCK', code: 'performance_thin', message: `“逐句表演”只有 ${entries.length} 条，本段有 ${facts.lineCount} 句台词：每句一条` });
  entries.forEach((entry, i) => {
    const lack = PERF_GROUPS.filter(([, re]) => !re.test(entry)).map(([name]) => name);
    if (lack.length) out.push({ level: 'BLOCK', code: 'performance_thin', message: `逐句表演第 ${i + 1} 条缺${lack.join('、')}：“${entry.slice(0, 40)}…”` });
  });
  return out;
}

/** Keyframes (or any stills) against the first one of the same camera setup. */
export function judgeKeyframes(rows, t = SHOT_THRESHOLDS) {
  const judged = rows.map(r => {
    if (!measured(r)) return { ...r, ok: false, unmeasured: true, problem: '背景配不上（特征点太少，多半整个房间都重画了）' };
    const scale = Math.abs(r.scale - 1); const s = shift(r);
    const problems = [];
    if (scale > t.keyframeScale) problems.push(`背景${r.scale > 1 ? '缩小' : '放大'} ${round2(scale * 100)}%`);
    if (s > t.keyframeShift) problems.push(`背景偏移 ${round2(s)}% 画宽`);
    return { ...r, ok: !problems.length, ...(problems.length ? { problem: problems.join('，') } : {}) };
  });
  return { decision: judged.every(r => r.ok) ? 'pass' : 'fail', rows: judged };
}

/**
 * A generated segment's background motion against the source's own motion over the
 * same window: a fixed source must stay fixed, a handheld source may move only as much
 * as the source did.  Both tracks are measured against each shot's first frame.
 */
export function compareBackgroundMotion(sourceTrack, outputTrack, { offset = 0, shots = [] } = {}, t = SHOT_THRESHOLDS) {
  // Calibrated 2026-11-29 on two films: 圣诞客厅 S1 (output pushed in 12% where the source
  // moved ~5%: must fail) and 1128-4 S3b (moving source followed within ≤4.4% / ≤2.4%; user
  // accepted: must pass).  Fixed source shots keep the strict limits.
  const flagged = []; let compared = 0; let unmeasured = 0; let run = 0; let worstRun = 0;
  for (const o of outputTrack.samples) {
    const at = o.t + offset;
    const s = sourceTrack.samples.reduce((best, x) => (Math.abs(x.t - at) < Math.abs((best?.t ?? Infinity) - at) ? x : best), null);
    if (!s || Math.abs(s.t - at) > 0.2) continue;
    if (!measured(o)) { unmeasured += 1; continue; }
    if (!measured(s) || s.inliers < t.reliableSourceInliers) continue;
    compared += 1;
    const shot = shots.find(x => at >= x.start && at < x.end);
    const fixed = !shot || shot.camera === 'fixed';
    const limScale = fixed ? t.followScale : t.movingScale; const limShift = fixed ? t.followShift : t.movingShift;
    const ds = Math.abs(o.scale - s.scale); const dsh = Math.hypot((o.dx ?? 0) - (s.dx ?? 0), (o.dy ?? 0) - (s.dy ?? 0));
    if (ds > limScale || dsh > limShift) {
      run += 1; worstRun = Math.max(worstRun, run);
      flagged.push({ t: round2(o.t), scaleDiff: round2(ds * 100), shiftDiff: round2(dsh), sourceCamera: shot?.camera ?? 'fixed' });
    } else run = 0;
  }
  const total = compared + unmeasured;
  const sustained = worstRun >= t.sustainedSamples;
  const decision = sustained || (total && unmeasured / total > 0.3) ? 'fail' : compared ? 'pass' : 'unmeasured';
  return { decision, compared, unmeasured, flagged, sustained };
}

export function shotMapMarkdown(map, windows = {}) {
  const lines = [`# 原片镜头地图（${map.start}–${map.end} 秒）`, '',
    `- 硬切 ${map.cuts.length} 个：${map.cuts.join('、') || '无'} 秒；机位 ${map.setups} 个（同一机位的切点 = 跳剪，背景、取景不变）`, '',
    '| 镜头 | 秒 | 机位 | 镜头运动 | 和上一镜 |', '|---|---|---|---|---|',
    ...map.shots.map(s => `| ${s.index} | ${s.start}–${s.end} | ${s.setup} | ${CAMERA_LABEL[s.camera]}${s.maxScaleChange !== undefined && s.camera !== 'fixed' ? `（缩放 ${s.maxScaleChange}%、位移 ${s.maxShift}%）` : ''} | ${s.cutFromPrevious ? (s.cutFromPrevious.sameSetup ? '同机位跳剪' : '换机位/换场景') : '—'} |`), ''];
  const keys = Object.keys(windows);
  if (keys.length) {
    lines.push('## 各段该怎么写', '');
    for (const key of keys) {
      const f = windowFacts(map, windows[key]);
      lines.push(`- **${key}**（原片 ${windows[key].start}–${windows[key].end} 秒）：${f.cuts.length ? `段内硬切 ${f.cuts.join('、')} 秒（相对本段）` : '一个连续镜头，不加任何切镜'}；${f.allFixed ? '固定机位，全程不推拉摇移' : f.moving.length ? `照原片${[...new Set(f.moving.map(s => CAMERA_LABEL[s.camera]))].join('、')}` : '机位量不出来，人工看原片'}；${f.setups.length === 1 ? '只有一个机位：全段一张背景底图' : `${f.setups.length} 个机位：每个机位一张背景底图`}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}
