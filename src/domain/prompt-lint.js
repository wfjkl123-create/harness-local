// Pure warnings for a video prompt, turned from repeated user corrections into
// checks (docs/rules/production-lessons.md §13, §17, §18, §22).  Every finding
// is a WARN for a person to look at; none of them blocks or authorizes anything.

const CLAUSE = /[^，。；！？\n,;!?]+/g;
// Only "remove this specific coloured thing" instructions; descriptive "没有…" product lines and
// reference-role statements ("只取人物，不取灰色背景") are normal and not flagged.
const NEGATION = /(不要|别再|不能|禁止|去掉|不再|避免|不得|不许|不准)/;
const ROLE_SCOPE = /(不取|只取|不迁移|不要迁移|只负责|只管)/;
const VISUAL_ATTRIBUTE = /([红橙黄绿青蓝紫粉黑白灰棕金银]色|荧光)/;
const FLAT_LIGHT = /(均匀(地)?(照亮|打光|光照|提亮|受光)|全画面(都)?清晰|人物全(部)?清晰|(无|没有|不要)虚化|不虚化)/;
const CONTEXT_REFERENCE = /(上一版|上一次的|上次那|之前那版|原来那版|刚才那版|同上|跟上次一样|照上一版)/;
const TITLE = /《[^》]{1,30}》/g;

export const PROMPT_LINT_LIMITS = Object.freeze({ zhCharsPerSecond: 5.0, wordsPerSecond: 3.0 });

function clauses(prompt) {
  return [...prompt.matchAll(CLAUSE)].map(m => m[0].trim()).filter(Boolean);
}

/** Spoken lines: text inside “…” or "…" that looks like speech (≥2 Han chars or ≥2 words). */
export function quotedLines(prompt) {
  const lines = [];
  for (const m of prompt.matchAll(/“([^”]{1,400})”|"([^"\n]{1,400})"/g)) {
    const text = (m[1] ?? m[2]).trim();
    const han = (text.match(/\p{Script=Han}/gu) ?? []).length;
    const words = (text.match(/[A-Za-zÀ-ÿ'’]+/g) ?? []).length;
    if (han >= 2 || words >= 2) lines.push({ text, han, words });
  }
  // A line is usually written once in the dialogue list and quoted again (whole or in part) in the shot text.
  const unique = [...new Map(lines.map(l => [l.text, l])).values()];
  const core = t => t.replace(/[\s，。！？、,.!?¿¡…—-]/g, '');
  return unique.filter(l => !unique.some(o => o !== l && core(o.text).length > core(l.text).length && core(o.text).includes(core(l.text))));
}

export function lintPrompt(prompt, { durationSec } = {}) {
  const text = String(prompt ?? '');
  const findings = [];
  const add = (code, message) => findings.push({ level: 'WARN', code, message });

  for (const clause of clauses(text)) {
    if (NEGATION.test(clause) && VISUAL_ATTRIBUTE.test(clause) && !ROLE_SCOPE.test(clause)) {
      add('prompt_named_removal', `点名了不要的颜色/花纹：“${clause.slice(0, 40)}”。模型常把点名的东西画出来，直接写要的样子（生产经验第 18 条）`);
    }
  }
  const flat = text.match(FLAT_LIGHT);
  if (flat) add('prompt_flat_light', `“${flat[0]}”会让画面变平、像合成图；写明光从哪来，室内弱光本来有景深（第 13、21 条）`);
  const ref = text.match(CONTEXT_REFERENCE);
  if (ref) add('prompt_context_reference', `“${ref[0]}”：模型看不到以前的版本，直接写目标内容（第 18 条）`);
  const titles = [...new Set([...text.matchAll(TITLE)].map(m => m[0]))];
  if (titles.length) add('prompt_title_reference', `提到作品名 ${titles.join('、')}：可能触发“版权限制”拒绝，改成具体的光、色、构图描述（第 17 条）`);

  const duration = Number(durationSec);
  const lines = quotedLines(text);
  if (duration > 0 && lines.length) {
    const han = lines.reduce((s, l) => s + l.han, 0);
    const words = lines.reduce((s, l) => s + (l.han ? 0 : l.words), 0);
    const zhRate = han / duration; const wordRate = words / duration;
    if (zhRate > PROMPT_LINT_LIMITS.zhCharsPerSecond) add('prompt_dialogue_capacity', `台词 ${han} 个字放在 ${duration} 秒里（每秒 ${zhRate.toFixed(1)} 字，正常说话约 4–5 字）：删词、拆镜或加时长（第 22 条）`);
    if (wordRate > PROMPT_LINT_LIMITS.wordsPerSecond) add('prompt_dialogue_capacity', `外语台词 ${words} 个词放在 ${duration} 秒里（每秒 ${wordRate.toFixed(1)} 词，正常约 2.5–3 词）：删词、拆镜或加时长（第 6、22 条）；照抄原片的口播以原片语速为准`);
  }
  return findings;
}
