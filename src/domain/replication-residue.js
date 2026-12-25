// 提交前查残留（用户 2026-12-24 点头）：要换掉的东西还留在参考里，文字压不住，模型会照抄。
//
// 2026-12-17～24 两批复刻返工约 8,800 积分，最大的几笔都是这个原因：深度视频里留着原博主发型
// （1221-1，7 段一起交、一起重做，1,304）、原博主的脸没去掉（1216-3、1211-7、1214-3、1215-5，916）、
// 房间没换掉（1128-5、1216-3，571）、要改台词却绑了原声（1217-4，306）、旧花纹没抹（1214-3，167）。
// 后三项（用户 2026-12-24“三项都改进提交检查，没填就拦下，对所有复刻对话生效”）：1224 返修第二轮补的 9 段里
// 有 8 段错在这里——换装顺序猜错（P27）、机位和房间图不是一个角度（P25）、背面和里子照抄原片（P26、P28）。
// 纯规则；解码、哈希、读文件在 film-residue-service.js。

export const RESIDUE_ITEMS = {
  face: { label: '旧脸', ask: '参考视频和图里还认得出原博主的脸吗？糊脸有没有漏（侧脸、近脸、镜子、屏幕小窗、切点前后一两帧）？嘴是不是留清楚了？' },
  hair: { label: '旧发型', ask: '原博主的头发长短、扎法、耳环、帽子、眼镜轮廓还在吗？深度视频里也算；和换上去的人不一样就要先改掉轮廓。' },
  room: { label: '旧房间', ask: '要换房间的话：绑了新房间的图没有？上一版要是照抄了原房间，就别再绑原片，改深度 + 分镜。' },
  pattern: { label: '旧花纹', ask: '原产品的花色、印字、贴纸、竞品包装还看得见吗？占满画面的特写最容易照抄。' },
  voice: { label: '原声', ask: '台词要改吗？要改就不能绑原声，参考视频也要去掉声音；绑的声音里有没有带版权的音乐？' },
  outfit: { label: '换装对应', ask: '逐镜对原片：第几秒穿（拿）哪件，换成我们哪款？写成“处理了：0–5.7 黑吊带 → 白波点；5.7–9.2 普通白内衣 → 不换”，按原片秒数把这一段每个镜头都盖到，别按先后顺序猜。这条片不换产品写“没有：…”。' },
  angle: { label: '机位角度', ask: '每个镜头的机位和绑的房间图是同一个角度吗（侧面、坐着、贴近镜头最容易对不上）？写成“处理了：镜头1 对得上 K-1.0；镜头2–3 对得上 K-4.2”，每个镜头都要写。对不上的镜头不能绑原片，单独切一段走深度 + 分镜。不换房间写“没有：…”。' },
  back: { label: '背面里子', ask: '有没有露后背、翻里面、把手里那件摊开的镜头？有就写第几秒、绑的是哪张产品图（写图名），提示词里肩带、背扣、里子是怎么写的。没有这种镜头写“没有：…”。' }
};
export const RESIDUE_STATUS = { 没有: 'none', 处理了: 'handled', 保留: 'keep' };

/** “处理了：额头眉眼鼻子已糊，嘴留清楚” → { status, note }.  Anything vaguer is refused. */
export function parseResidueAnswer(item, text) {
  const m = /^(没有|处理了|保留)[：:]\s*(.+)$/s.exec(String(text ?? '').trim());
  if (!m || m[2].trim().length < 4) throw new Error(`${RESIDUE_ITEMS[item].label}：写成“没有：<怎么看出来的>”“处理了：<怎么处理的>”或“保留：<需求里为什么不换>”`);
  return { status: RESIDUE_STATUS[m[1]], note: m[2].trim() };
}

/** Answers the files themselves contradict.  look = { videos: [{ kind, hasAudio }], images: n }. */
export function residueProblems(answers, look, { swapPerson } = {}) {
  const out = [];
  if (swapPerson) for (const item of ['face', 'hair']) if (answers[item].status === 'keep') out.push(`${RESIDUE_ITEMS[item].label}：这条片要换人，不能保留`);
  if (answers.room.status === 'handled' && !look.images) out.push('旧房间：写了处理，但一张图都没绑，模型看不到新房间');
  if (answers.pattern.status === 'handled' && !look.images) out.push('旧花纹：写了处理，但一张图都没绑，模型看不到新产品');
  if (answers.voice.status !== 'keep') {
    const loud = look.videos.filter(v => v.hasAudio && v.kind !== 'own');
    if (loud.length) out.push(`原声：写了不用原声，但参考视频自己还带声音（${loud.map(v => v.label).join('、')}）：先去掉它的声音再绑`);
  }
  return out;
}

// 糊脸、去字、抹花纹只动一小块；抠图换背景会动掉大半个画面。2026-12-24 用本函数实测两批真实素材：
// 提交过的糊脸片段 47 条，改动 1%–20%；抠图换背景的 8 条输入全部在 31%–46%。门槛取中间。
export const MAX_ALTERED = 0.26;
const PIXEL_CHANGED = 60; // summed |ΔR|+|ΔG|+|ΔB|

/** Median share of pixels changed, each bound frame against its closest source frame (survives freezes, offsets, speed changes). */
export function alteredShare(bound, source) {
  if (!bound?.length || !source?.length) return null;
  const share = (a, b) => { let n = 0; for (let i = 0; i + 2 < a.length; i += 3) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > PIXEL_CHANGED) n += 1; return n / (a.length / 3); };
  const best = bound.map(f => source.reduce((m, g) => Math.min(m, share(f, g)), 1)).sort((x, y) => x - y);
  return Math.round(best[best.length >> 1] * 1000) / 1000;
}

const RANGE = /^(?:镜头\s*\d+\s*[：:]?\s*)?(?:原片)?\s*第?\s*(\d+(?:\.\d+)?)\s*秒?\s*[–—\-~～到至]\s*(\d+(?:\.\d+)?)\s*秒?/;
const rowsOf = note => note.split(/[；;\n]/).map(r => r.trim()).filter(Boolean);
const COVER_SLACK = 0.3; // seconds: written times are read off frames, not copied from the map

/** Source seconds of these shots that no written range covers, as shot numbers. */
function uncoveredShots(ranges, shots, window) {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  return shots.filter(s => {
    let at = Math.max(s.start, window.start); const end = Math.min(s.end, window.end);
    for (const [from, to] of sorted) if (from <= at + COVER_SLACK && to > at) at = to;
    return at < end - COVER_SLACK;
  }).map(s => s.index);
}

/** 换装对应、机位角度、背面里子：说“处理了”就得写到每个镜头、每张图。images = [[图名, 节点号…], …]. */
export function shotAnswerProblems(answers, { shots, window, images, videos }) {
  const out = [];
  const { outfit, angle, back, room } = answers;
  if (outfit.status === 'handled') {
    const rows = rowsOf(outfit.note).map(text => ({ text, range: RANGE.exec(text) }));
    const bad = rows.filter(r => !r.range || !/→|->|换成|不换/.test(r.text));
    if (bad.length) out.push(`换装对应：“${bad[0].text.slice(0, 30)}”没写成“起–止 原片哪件 → 我们哪款”`);
    else {
      const missed = uncoveredShots(rows.map(r => [Number(r.range[1]), Number(r.range[2])]), shots, window);
      if (missed.length) out.push(`换装对应：镜头 ${missed.join('、')} 没写全（按原片秒数，这一段是 ${window.start}–${window.end} 秒）`);
    }
  }
  if (angle.status === 'handled') {
    const named = new Set();
    for (const row of rowsOf(angle.note)) {
      const own = [...row.matchAll(/镜头\s*(\d+)(?:\s*[–—\-~～到至]\s*(\d+))?/g)].flatMap(([, a, b]) => Array.from({ length: Math.max(0, Number(b ?? a) - Number(a)) + 1 }, (_, i) => Number(a) + i));
      if (!own.length) continue;
      if (!/对得上|对不上/.test(row)) out.push(`机位角度：“${row.slice(0, 30)}”没写对得上还是对不上`);
      if (/(?<!没有)对不上/.test(row) && videos.some(v => v.kind === 'source')) out.push(`机位角度：镜头 ${own.join('、')} 对不上还绑着原片，房间会照抄原片：单独切一段，走深度 + 分镜`);
      own.forEach(n => named.add(n));
    }
    const missed = shots.filter(s => !named.has(s.index)).map(s => s.index);
    if (missed.length) out.push(`机位角度：镜头 ${missed.join('、')} 没写`);
  } else if (room.status === 'handled') out.push('机位角度：这一段换了房间，要逐个镜头写和房间图对不对得上');
  if (back.status === 'handled') {
    if (!images.some(names => names.some(n => back.note.includes(n)))) out.push(`背面里子：没写绑的是哪张产品图（写图名，这一段绑了：${images.map(n => n[0]).join('、') || '一张都没有'}）`);
    if (!/肩带|背扣|后背带|调节带|里子|里衬|内衬|内侧|里面|扣/.test(back.note)) out.push('背面里子：没写肩带、背扣或里子在提示词里是怎么写的');
  }
  return out;
}

/** Rows of the shared pitfall table: | P01 | 什么情况 | 会出什么错 | 提交前怎么做 | 出处 | */
export function parsePitfalls(markdown) {
  return [...String(markdown ?? '').matchAll(/^\|\s*(P\d+)\s*\|([^|]+)\|([^|]+)\|([^|]+)\|([^|]+)\|\s*$/gm)]
    .map(([, id, when, wrong, act, from]) => ({ id, when: when.trim(), wrong: wrong.trim(), act: act.trim(), from: from.trim() }));
}

/** Append one row; ids only grow. */
export function addPitfall(markdown, { when, wrong, act, from }) {
  const cells = { when, wrong, act, from };
  for (const [k, v] of Object.entries(cells)) if (typeof v !== 'string' || v.trim().length < 2) throw new Error(`--${k === 'act' ? 'do' : k} 必填`);
  const rows = parsePitfalls(markdown);
  if (!rows.length) throw new Error('坑表里找不到任何一行，先检查文件');
  if (rows.some(r => r.when === when.trim() && r.act === act.trim())) throw new Error('这个坑已经在表里');
  const id = `P${String(Math.max(...rows.map(r => Number(r.id.slice(1)))) + 1).padStart(2, '0')}`;
  const clean = v => v.trim().replace(/\s*\n\s*/g, ' ').replace(/\|/g, '／');
  const line = `| ${id} | ${clean(when)} | ${clean(wrong)} | ${clean(act)} | ${clean(from)} |`;
  const lines = markdown.split('\n');
  const last = lines.findLastIndex(l => /^\|\s*P\d+\s*\|/.test(l));
  lines.splice(last + 1, 0, line);
  return { id, markdown: lines.join('\n') };
}

/** Items nobody has answered yet; records from before 2026-12-24 lack the last three. */
export const missingAnswers = answers => Object.keys(RESIDUE_ITEMS).filter(item => !answers?.[item]);
export const answerFlags = items => items.map(item => `--${item} "…"`).join(' ');

/** What stands between this package and a submit.  record = ledger.residue[key]; mediaKey = what is bound right now. */
export function residueFindings(record, mediaKey, pits, segment = '<段>') {
  const block = (code, message) => [{ level: 'BLOCK', code, message }];
  if (!record) return block('residue_missing', `${segment} 提交前没查残留：先 film residue --segment ${segment}（列出要看的图和坑表），看完逐项写结论`);
  if (record.mediaKey !== mediaKey) return block('residue_stale', `${segment} 查过残留之后素材换了：重跑 film residue`);
  const missing = missingAnswers(record.answers);
  if (missing.length) return block('residue_unanswered', `${segment} 提交前检查还差：${missing.map(item => RESIDUE_ITEMS[item].label).join('、')}。补写 film residue --segment ${segment} <同样的素材> ${answerFlags(missing)}（写过的不用重写）`);
  const fresh = pits.filter(p => !(record.pits ?? []).includes(p.id));
  if (fresh.length) return block('pitfalls_new', `坑表在你查过之后加了 ${fresh.map(p => `${p.id}（${p.when} → ${p.act}）`).join('；')}：对照这一段看一遍，再跑一次 film residue --segment ${segment}（素材没变，原结论保留）`);
  const altered = (record.look?.videos ?? []).filter(v => v.altered === null && v.kind === 'source');
  return altered.length ? [{ level: 'WARN', code: 'altered_unmeasured', message: `原片文件读不到，没法确认参考视频是不是只糊了脸：${altered.map(v => v.label).join('、')}；用现在的原片重跑 film shots 可以补量` }] : [];
}
