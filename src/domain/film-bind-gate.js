// What may be bound to a kind-A film (原片三换), checked by program instead of by memory.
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

/** videos: [{ label, color, own }] — own = registered as our own generated clip. */
export function boundVideoFindings(swapPerson, videos) {
  if (typeof swapPerson !== 'boolean') {
    return [{ level: 'BLOCK', code: 'swap_person_undeclared', message: '还没写明这条片换不换人：film swap --person yes|no --statement "<用户需求原话>"（换人的片不能绑原片，程序要先知道）' }];
  }
  if (!swapPerson) return [];
  return (videos ?? []).flatMap(v => {
    const ref = v.label ?? '';
    if (v.own) return [];
    if (typeof v.color !== 'number') return [{ level: 'BLOCK', code: 'bound_video_unmeasured', message: `这条视频读不出画面，没法确认是不是原片：重跑一次${v.error ? `（${v.error}）` : ''}`, ref }];
    if (v.color <= DEPTH_MAX_COLOR) return [];
    return [{ level: 'BLOCK', code: 'swap_person_binds_source', message: `换人的片绑了彩色视频（色彩值 ${v.color}，深度视频是 0），会把原博主的脸带回来：换成深度视频，或只用关键帧；若这是我们自己生成的片子，先 film own-clip 登记`, ref }];
  });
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
 * Every source shot inside the window needs its own bound keyframe.  Person swap: BLOCK.  Otherwise
 * the original is bound and carries the uncovered shots, so it only warns.
 * skips: [{ start, end, note }] — shots recorded as needing no picture, with the reason.
 */
export function shotImageFindings({ swapPerson, shots, window, times, untimed = 0, skips = [] }) {
  const out = [];
  const hint = untimed ? `（另有 ${untimed} 张图不知道对应原片第几秒，是这一镜的就用 film asset --t 登记）` : '';
  for (const s of shots) {
    if (Math.min(s.end, window.end) - Math.max(s.start, window.start) < MIN_OVERLAP) continue;
    if (times.some(t => t >= s.start - EDGE && t < s.end + EDGE)) continue;
    const where = `第 ${s.index} 镜（原片 ${round2(s.start)}–${round2(s.end)} 秒）`;
    const skip = skips.find(k => Math.abs(k.start - s.start) < 0.1 && Math.abs(k.end - s.end) < 0.1);
    if (skip) { out.push({ level: 'WARN', code: 'shot_image_skipped', message: `${where}没有画面图，已记原因：${skip.note}` }); continue; }
    out.push({
      level: swapPerson && s.end - s.start >= FLASH ? 'BLOCK' : 'WARN', code: 'shot_image_missing',
      message: `${where}没有对应的画面图，这一镜只能靠文字猜：补一张 K-<原片秒>${hint}；图数超上限就把这一段切短，不要删图；确实不需要图的用 film shot-skip 写明原因`
    });
  }
  return out;
}
