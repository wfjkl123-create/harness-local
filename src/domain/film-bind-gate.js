// What may be bound to a kind-A film (复刻 / 原片三换), checked by program instead of by memory.
//
// 2026-12-18 user (仅限复刻): every replication binds the original; pictures default to the fewest
// (首尾帧, often none).  Many pictures only when the original is not bound — it failed moderation and
// depth or keyframes + original audio carry the shot — or a fast cut needs hard control.  This replaced
// the 2026-12-16 rule below (换人不绑原片、每镜一张图), kept as history.
//
// Why (user 2026-12-16, 一周返工复盘): “换人的段不绑原片” had been written down since 2026-11-29, yet the
// 1214 batch bound the original on 小云雀 for 1214-1, 1214-7b and 1214-9, and the original blogger's
// face came back in all three.  In the same batch keyframes were dropped to fit an image cap
// (1214-7b S2) or refused by moderation and replaced by words (1214-9 S1 9.8 s), and exactly those
// shots came out wrong.  Pure rules only; the service measures colour and reads files.

// Mean max(R,G,B)−min(R,G,B).  Measured 2026-12-16 on 44 videos bound in the 1209–1215 batches:
// 15 depth videos all 0; 29 original or mosaic clips 34–56.
export const DEPTH_MAX_COLOR = 8;

/** Mean channel spread of packed rgb24 frames; null when there is nothing to measure. */
export function meanColor(frames) {
  let sum = 0; let n = 0;
  for (const f of frames ?? []) for (let i = 0; i + 2 < f.length; i += 3) { sum += Math.max(f[i], f[i + 1], f[i + 2]) - Math.min(f[i], f[i + 1], f[i + 2]); n += 1; }
  return n ? Math.round(sum / n * 10) / 10 : null;
}

/** A colour video that is not our own clip: the original, a cut of it, or its mosaic. */
export function isSourceVideo(v) {
  return !v?.own && typeof v?.color === 'number' && v.color > DEPTH_MAX_COLOR;
}

/**
 * 复刻（A 类）一律绑原片（用户 2026-12-18，仅限复刻）。只有原片过不了审核，才改用深度视频或关键帧 + 原声。
 * videos: [{ label, color, own }] — own = registered as our own generated clip.
 * sourceRejected: { note } recorded by film source-rejected, or null.
 */
export function boundVideoFindings(videos, sourceRejected = null) {
  const list = videos ?? [];
  const out = list.filter(v => !v.own && typeof v.color !== 'number').map(v => ({ level: 'BLOCK', code: 'bound_video_unmeasured', message: `这条视频读不出画面，没法确认是原片还是深度视频：重跑一次${v.error ? `（${v.error}）` : ''}`, ref: v.label ?? '' }));
  if (list.some(isSourceVideo) || out.length) return out;
  if (sourceRejected?.userRoute) return [{ level: 'WARN', code: 'depth_route_by_user', message: `没绑原片，用户指定深度路线：“${sourceRejected.userRoute}”；交包时写明` }];
  if (sourceRejected) return [{ level: 'WARN', code: 'source_rejected', message: `没绑原片，已记原片过不了审核：${sourceRejected.note}；交包时写明` }];
  if (list.some(v => !v.own)) return [{ level: 'BLOCK', code: 'source_replaced_by_depth', message: '复刻要绑原片；只绑了深度视频。原片确实过不了审核，先 film source-rejected --segment <段> --note "<LibTV 原始报错>" 记下来' }];
  if (list.length) return [{ level: 'WARN', code: 'source_only_own_clip', message: '只绑了我们自己生成的片子，没绑原片：补段、改嘴型可以这样，其他情况把原片绑上' }];
  return [{ level: 'BLOCK', code: 'source_not_bound', message: '复刻要绑原片（原片切段，换人也一样）；原片确实过不了审核，先 film source-rejected --segment <段> --note "<LibTV 原始报错>" 记下来' }];
}

/**
 * 复刻只许原片、深度视频、分镜图或其组合（用户 2026-12-22：“不允许纯文字”）。
 * videos: bound videos that are not our own clips; storyboards: images registered to a source second.
 */
export function replicationMethodFindings({ videos = 0, storyboards = 0 }) {
  if (videos || storyboards) return [];
  return [{ level: 'BLOCK', code: 'replication_method_missing', message: '复刻只许原片上传、深度视频、分镜法：这个包一样都没绑（只有文字或产品卡、人物卡不算）。绑原片或深度视频，或绑分镜图并用 film asset --t 登记对应原片第几秒' }];
}

/** Source second of a keyframe: registered --t first, else the file name K-9.8.png / K-13.0d.png.  K4.png is a running number, not a second. */
export function keyframeTime({ t, file } = {}) {
  if (typeof t === 'number') return t;
  const name = String(file ?? '').split(/[\\/]/).pop();
  const m = /^K-(\d+(?:\.\d+)?)/.exec(name);
  return m ? Number(m[1]) : null;
}

const round2 = x => Math.round(x * 100) / 100;
const MIN_OVERLAP = 0.15; // a window edge grazing the neighbouring shot is not that shot
const EDGE = 0.05;
const FLASH = 0.6; // replayed on 77 real segments: shorter shots are flash cuts, worth a look but not a stop

/**
 * Original bound: it carries every shot, no picture is required.  Original not bound (moderation):
 * every source shot inside the window needs its own keyframe — BLOCK from 0.6 s, flash cuts warn.
 * skips: [{ start, end, note }] — shots recorded as needing no picture, with the reason.
 */
export function shotImageFindings({ sourceBound, shots, window, times, untimed = 0, skips = [] }) {
  const out = [];
  if (sourceBound) return out;
  const hint = untimed ? `（另有 ${untimed} 张图不知道对应原片第几秒，是这一镜的就用 film asset --t 登记）` : '';
  for (const s of shots) {
    if (Math.min(s.end, window.end) - Math.max(s.start, window.start) < MIN_OVERLAP) continue;
    if (times.some(t => t >= s.start - EDGE && t < s.end + EDGE)) continue;
    const where = `第 ${s.index} 镜（原片 ${round2(s.start)}–${round2(s.end)} 秒）`;
    const skip = skips.find(k => Math.abs(k.start - s.start) < 0.1 && Math.abs(k.end - s.end) < 0.1);
    if (skip) { out.push({ level: 'WARN', code: 'shot_image_skipped', message: `${where}没有画面图，已记原因：${skip.note}` }); continue; }
    out.push({
      level: s.end - s.start >= FLASH ? 'BLOCK' : 'WARN', code: 'shot_image_missing',
      message: `${where}没绑原片又没有画面图，这一镜只能靠文字猜：补一张 K-<原片秒>${hint}；图数超上限就把这一段切短，不要删图；确实不需要图的用 film shot-skip 写明原因`
    });
  }
  return out;
}
