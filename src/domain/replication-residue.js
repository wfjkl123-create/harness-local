// 提交前查残留（用户 2026-12-24 点头）：要换掉的东西还留在参考里，文字压不住，模型会照抄。
//
// 2026-12-17～24 两批复刻返工约 8,800 积分，最大的几笔都是这个原因：深度视频里留着原博主发型
// （1221-1，7 段一起交、一起重做，1,304）、原博主的脸没去掉（1216-3、1211-7、1214-3、1215-5，916）、
// 房间没换掉（1128-5、1216-3，571）、要改台词却绑了原声（1217-4，306）、旧花纹没抹（1214-3，167）。
// 纯规则；解码、哈希、读文件在 film-residue-service.js。

export const RESIDUE_ITEMS = {
  face: { label: '旧脸', ask: '参考视频和图里还认得出原博主的脸吗？糊脸有没有漏（侧脸、近脸、镜子、屏幕小窗、切点前后一两帧）？嘴是不是留清楚了？' },
  hair: { label: '旧发型', ask: '原博主的头发长短、扎法、耳环、帽子、眼镜轮廓还在吗？深度视频里也算；和换上去的人不一样就要先改掉轮廓。' },
  room: { label: '旧房间', ask: '要换房间的话：绑了新房间的图没有？上一版要是照抄了原房间，就别再绑原片，改深度 + 分镜。' },
  pattern: { label: '旧花纹', ask: '原产品的花色、印字、贴纸、竞品包装还看得见吗？占满画面的特写最容易照抄。' },
  voice: { label: '原声', ask: '台词要改吗？要改就不能绑原声，参考视频也要去掉声音；绑的声音里有没有带版权的音乐？' }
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

/** What stands between this package and a submit.  record = ledger.residue[key]; mediaKey = what is bound right now. */
export function residueFindings(record, mediaKey, pits, segment = '<段>') {
  const block = (code, message) => [{ level: 'BLOCK', code, message }];
  if (!record) return block('residue_missing', `${segment} 提交前没查残留：先 film residue --segment ${segment}（列出要看的图和坑表），看完逐项写结论`);
  if (record.mediaKey !== mediaKey) return block('residue_stale', `${segment} 查过残留之后素材换了：重跑 film residue`);
  if (!record.answers) return block('residue_unanswered', `${segment} 还没写残留结论：旧脸、旧发型、旧房间、旧花纹、原声，五项都要写`);
  const fresh = pits.filter(p => !(record.pits ?? []).includes(p.id));
  if (fresh.length) return block('pitfalls_new', `坑表在你查过之后加了 ${fresh.map(p => `${p.id}（${p.when} → ${p.act}）`).join('；')}：对照这一段看一遍，再跑一次 film residue --segment ${segment}（素材没变，原结论保留）`);
  const altered = (record.look?.videos ?? []).filter(v => v.altered === null && v.kind === 'source');
  return altered.length ? [{ level: 'WARN', code: 'altered_unmeasured', message: `原片文件读不到，没法确认参考视频是不是只糊了脸：${altered.map(v => v.label).join('、')}；用现在的原片重跑 film shots 可以补量` }] : [];
}
