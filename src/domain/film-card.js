// The review card (审片卡) for a film check: what a reviewer must look at, and
// the rules a filled card has to meet before the film may go to the user.
// Pure: no I/O.  The card is filled by an AI reviewer (ideally an independent,
// zero-context one) from the frames and sheets film check writes; the code only
// checks that every row was answered with evidence and turns the answers into
// one decision.  It never judges quality itself and never grants acceptance.
//
// Sources: 生产经验第 26 条（用户怎么看片、最不能接受带着穿帮投出去），
// 第 11 条（导演标准），第 13 条（真实感），第 25 条（声音只能写用户或能听的模型）。

/** kind: visual = judged from frames/sheets; audio = needs someone who can listen. */
export const CARD_ROWS = Object.freeze([
  // 用户第一眼（生产经验第 26 条）
  { id: 'seam', item: '接缝', kind: 'visual', rule: '段和段接得上：场景、衣服、发型、身材、站位、手里的东西、光线；没有跳帧（看 seams.png）' },
  { id: 'stutter', item: '卡顿', kind: 'visual', rule: '没有冻帧、慢放、重复帧、闪烁（看报告里的冻帧时段和逐秒截图）' },
  { id: 'goof', item: '穿帮', kind: 'visual', rule: '没有多出来的人或手、乱码字、水印、错的镜子反射；穿好后不露出不该露的' },
  { id: 'product', item: '产品', kind: 'visual', rule: '产品和实物图一致：结构、扣和钩等五金、颜色、花纹、件数；对照实物图放大看' },
  { id: 'timing', item: '动作时间点', kind: 'visual', rule: '每个动作（脱、穿、拉、转身、拿东西）发生的时间和原片一致，没有提前或推后（看 timeline/，上原片下成片）' },
  { id: 'garment', item: '衣物物理', kind: 'visual', rule: '衣物合乎物理：内衣脱下或拉到腰上时肩带不在肩上；肩带、调节环、扣子和产品卡一致，没有多出来的带子或绳圈' },
  { id: 'ai_look', item: '不像 AI', kind: 'visual', rule: '皮肤不塑料、手和肢体不变形、物体不融化、背景不扭动、脸不漂移' },
  { id: 'blocking', item: '站位', kind: 'visual', rule: '谁在谁哪边、朝哪前后一致；场景和站位合理，剧情片站位不穿帮' },
  // 导演标准（生产经验第 11 条）与真实感（第 13 条）
  { id: 'first_second', item: '第一秒', kind: 'visual', rule: '开场看得到脸，同时拍出情绪和痛点；不是背面、不是全景开场' },
  { id: 'expression', item: '表情', kind: 'visual', rule: '关键反应的具体情绪做到了（尴尬、局促、腼腆……），不是一直笑或发呆' },
  { id: 'causality', item: '因果', kind: 'visual', rule: '每个变化都拍到起因：被推先有推的人，回头先有触发，手里多东西先有递的动作' },
  { id: 'scene_close', item: '动接动', kind: 'visual', rule: '一场戏收住了才换场；换场前有收尾镜头' },
  { id: 'exit_enter', item: '出画入画', kind: 'visual', rule: '换场景先出画再入画；回原场景有入画和旁人转头' },
  { id: 'framing', item: '景别', kind: 'visual', rule: '室内以近景、中景为主，全景短' },
  { id: 'coverage', item: '对话覆盖', kind: 'visual', rule: '谁说话、谁有反应、谁有情绪就给谁镜头；一个机位不超过 3 秒' },
  { id: 'dressing', item: '换装', kind: 'visual', rule: '穿戴是一场戏；穿好后任何镜头都不露产品' },
  { id: 'kept_shots', item: '好镜头', kind: 'visual', rule: '已通过的镜头没被换掉，重做的不比旧版差' },
  { id: 'light', item: '光', kind: 'visual', rule: '人身上的光和场景光源方向一致，脚下有接触阴影，没有贴上去的感觉' },
  { id: 'perspective', item: '透视', kind: 'visual', rule: '人和家具同一个透视、同一个比例；镜子里映的对' },
  { id: 'effect', item: '效果', kind: 'visual', rule: '这一段要表达的效果（痛点、产品作用）在画面里完整' },
  // 声音（助手听不到：只有能听的模型或用户能判通过）
  // passBy：谁能判通过。local_asr = 本地转写逐字比对没有差异；vision = 看 film listen 写出的口型连拍
  { id: 'lines', item: '台词', kind: 'audio', passBy: ['audio_model', 'user', 'local_asr'], rule: '台词念全、没被切断、念对（品牌词、数字、地名）' },
  { id: 'emotion', item: '说话情绪', kind: 'audio', passBy: ['audio_model', 'user'], rule: '说话有情绪，像真人在说，不像念稿' },
  { id: 'lipsync', item: '口型', kind: 'audio', passBy: ['audio_model', 'user', 'vision'], rule: '口型和声音对得上' },
  { id: 'voice', item: '音色', kind: 'audio', passBy: ['audio_model', 'user'], rule: '同一个人前后是同一个声音' }
]);

export const VERDICTS = Object.freeze(['pass', 'fail', 'unsure', 'na']);
/** Who may always pass an audio row: a model that actually listened, or the user (quoted). Rows may add more via passBy. */
export const LISTENERS = Object.freeze(['audio_model', 'user']);
const LIP_STRIP = /^motion\/lips[^/]*\.png$/;

export const CARD_DECISIONS = Object.freeze({
  rework: '有不合格项：不交付，按问题返工',
  ask: '有拿不准的画面项：不交付，先把截图和问题报给用户',
  listen: '画面都过了，声音还没人听：把要听的片段发给用户（或交给能听的模型）',
  ready: '全部通过：可以交给用户验收'
});

export function cardTemplate({ check, duration, hints = {} }) {
  return {
    kind: 'film_review_card_v1',
    check,
    duration,
    reviewer: '',
    instructions: '每一行填 verdict（pass/fail/unsure/na）、note 和 evidence。evidence 是 [{ "time": 秒, "image": "本检查目录里的图片相对路径" }]：pass 至少附一张看过的图；fail/unsure 写清问题并附出问题的时间点；na 写明为什么不适用。声音行只有 by 为 audio_model 或 user 时才能 pass，否则填 unsure 并在 evidence 里写要听的时间段（time 与 until）。',
    rows: CARD_ROWS.map(r => ({ id: r.id, item: r.item, kind: r.kind, rule: r.rule, hint: hints[r.id] ?? '', verdict: null, by: '', note: '', evidence: [] }))
  };
}

const text = v => typeof v === 'string' && v.trim().length > 0;
const num = v => typeof v === 'number' && Number.isFinite(v);

/**
 * Check a filled card. `imageExists(relPath)` says whether an evidence image is
 * really in the check folder.  Returns { problems: [...] } — empty means valid.
 */
export function validateCard(card, { duration, imageExists }) {
  const problems = [];
  if (!card || card.kind !== 'film_review_card_v1') return { problems: ['不是审片卡（kind 应为 film_review_card_v1）'] };
  if (!text(card.reviewer)) problems.push('reviewer 没写：写清是谁审的（例如“零上下文审查 agent”）');
  const rows = Array.isArray(card.rows) ? card.rows : [];
  const seen = new Set();
  for (const row of rows) {
    const spec = CARD_ROWS.find(r => r.id === row?.id);
    if (!spec) { problems.push(`未知的行 ${row?.id}`); continue; }
    if (seen.has(spec.id)) { problems.push(`${spec.item}：重复填写`); continue; }
    seen.add(spec.id);
    const at = `${spec.item}`;
    if (!VERDICTS.includes(row.verdict)) { problems.push(`${at}：verdict 要填 pass/fail/unsure/na`); continue; }
    const evidence = Array.isArray(row.evidence) ? row.evidence : [];
    for (const e of evidence) {
      if (!num(e?.time) || e.time < 0 || (num(duration) && e.time > duration + 0.05)) problems.push(`${at}：证据时间 ${e?.time} 不在成片 0–${duration}s 内`);
      if (e?.until !== undefined && (!num(e.until) || e.until < e.time || (num(duration) && e.until > duration + 0.05))) problems.push(`${at}：证据结束时间 ${e.until} 不对`);
      if (e?.image !== undefined && (!text(e.image) || !imageExists(e.image))) problems.push(`${at}：证据图 ${e?.image} 不在本检查目录里`);
    }
    if (row.verdict === 'na') { if (!text(row.note)) problems.push(`${at}：填 na 要写明为什么不适用`); continue; }
    if (['fail', 'unsure'].includes(row.verdict)) {
      if (!text(row.note)) problems.push(`${at}：${row.verdict} 要写清问题`);
      if (!evidence.length) problems.push(`${at}：${row.verdict} 要附出问题的时间点`);
      continue;
    }
    // pass
    if (spec.kind === 'audio') {
      const allowed = spec.passBy ?? LISTENERS;
      if (!allowed.includes(row.by)) problems.push(`${at}：助手听不到声音，这一项只有 by 为 ${allowed.join(' / ')} 时才能 pass；否则填 unsure 并写要听的时间段`);
      else if (row.by === 'user' && !text(row.note)) problems.push(`${at}：by=user 要在 note 里写用户原话`);
      else if (row.by === 'local_asr' && !text(row.note)) problems.push(`${at}：by=local_asr 要在 note 里写逐字比对结果（多、少、改都是 0）`);
      else if (row.by === 'vision' && !evidence.some(e => text(e?.image) && LIP_STRIP.test(e.image))) problems.push(`${at}：by=vision 要附 film listen 写出的口型连拍 motion/lips*.png`);
    } else if (!evidence.some(e => text(e?.image))) {
      problems.push(`${at}：pass 也要附至少一张看过的图`);
    }
  }
  for (const spec of CARD_ROWS) if (!seen.has(spec.id)) problems.push(`${spec.item}：没有填`);
  return { problems };
}

/** One decision for a valid card, plus what to show the user. */
export function decideCard(card) {
  const rows = card.rows.map(r => ({ ...r, spec: CARD_ROWS.find(s => s.id === r.id) }));
  const fails = rows.filter(r => r.verdict === 'fail');
  const unsureVisual = rows.filter(r => r.verdict === 'unsure' && r.spec.kind === 'visual');
  const listen = rows.filter(r => r.verdict === 'unsure' && r.spec.kind === 'audio');
  const decision = fails.length ? 'rework' : unsureVisual.length ? 'ask' : listen.length ? 'listen' : 'ready';
  const brief = r => ({ id: r.id, item: r.spec.item, note: r.note, evidence: r.evidence ?? [] });
  return { decision, label: CARD_DECISIONS[decision], fails: fails.map(brief), unsure: unsureVisual.map(brief), listen: listen.map(brief) };
}

export function cardMarkdown(card, result) {
  const span = e => (num(e.until) ? `${e.time}–${e.until}s` : `${e.time}s`);
  const ev = r => (r.evidence ?? []).map(e => `${span(e)}${e.image ? ` ${e.image}` : ''}`).join('；');
  const lines = [
    '# 审片卡结论', '',
    `**${result.label}**`, '',
    `审片：${card.reviewer}　成片时长：${card.duration}s`, ''
  ];
  const block = (title, list) => { if (list.length) lines.push(`## ${title}`, '', ...list.map(r => `- **${r.item}**：${r.note}（${r.evidence.map(span).join('、')}）`), ''); };
  block('不合格', result.fails);
  block('拿不准', result.unsure);
  block('要听的声音', result.listen);
  lines.push('## 全部项目', '', '| 项 | 结论 | 说明 | 证据 |', '|---|---|---|---|');
  const mark = { pass: '✅ 通过', fail: '❌ 不合格', unsure: '❓ 拿不准', na: '— 不适用' };
  for (const r of card.rows) lines.push(`| ${r.item} | ${mark[r.verdict]}${r.by ? `（${r.by}）` : ''} | ${(r.note || '').replace(/\|/g, '/').replace(/\n/g, ' ')} | ${ev(r)} |`);
  lines.push('', '> 审片卡是交付前的自查：不合格或拿不准的不交给用户；采用仍由用户说。');
  return `${lines.join('\n')}\n`;
}
