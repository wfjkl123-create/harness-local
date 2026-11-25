// 生成消融实验执行 pack：每题 × 每变体一个自包含文件。
// 只读取 run-manifest.json 冻结的源文件，SHA 不一致即中止；不调用任何模型或生成工具。
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../../..');
const manifest = JSON.parse(readFileSync(join(here, 'run-manifest.json'), 'utf8'));
const fixtures = JSON.parse(readFileSync(join(here, 'fixtures.json'), 'utf8')).fixtures;
const sha = text => createHash('sha256').update(text).digest('hex');

const src = {};
for (const file of manifest.frozenSnapshot.files) {
  const abs = file.path.startsWith('/') ? file.path : join(repo, file.path);
  const text = readFileSync(abs, 'utf8');
  if (sha(text) !== file.sha256) throw new Error(`frozen source changed: ${file.path}`);
  src[file.path] = text.split('\n');
}
const P13 = 'docs/rules/production/P13.md';
const TPL = 'knowledge/asset-prompt-templates.md';
const PHOTO = 'knowledge/image-methods/realistic-photography.md';
const SKILL = '/Users/wangfan/.codex/skills/gpt-image-2-style-library/SKILL.md';
const STYLE = '/Users/wangfan/.codex/skills/gpt-image-2-style-library/references/style-library.md';
const PREF = 'knowledge/profile/user-preferences.json';
const RECIPE = 'knowledge/recipes/shapewear-original-talking-head.json';

// 行号为 1 起、闭区间；trace 记录出处。
const lines = (path, from, to) => ({ text: src[path].slice(from - 1, to).join('\n').trim(), trace: `${path}:${from}-${to}` });
const section = (path, heading) => {
  const all = src[path];
  const start = all.findIndex(line => line.trim() === heading);
  if (start < 0) throw new Error(`heading not found: ${path} ${heading}`);
  const level = heading.match(/^#+/)[0].length;
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    const m = all[i].match(/^(#+)\s/);
    if (m && m[1].length <= level) { end = i; break; }
  }
  return lines(path, start + 1, end);
};
const literal = (text, trace) => ({ text, trace });

const pref = JSON.parse(src[PREF].join('\n'));
const recipe = JSON.parse(src[RECIPE].join('\n'));

const routedTemplate = {
  FX1: '### Character Design Sheet / 角色设定表',
  FX2: '### Product Commerce Visual / 商品商业视觉',
  FX3: '### Architecture & Space / 建筑与空间',
  FX4: '### Realistic Photography / 写实摄影'
};
const typeTemplate = {
  FX1: [section(TPL, '## 一、人物身份资产（按 Shot 可见覆盖反推）')],
  FX2: [section(TPL, '## 六、道具资产（三视图）')],
  FX3: [section(TPL, '## 五、场景资产（九宫格多角度）')],
  FX4: []
};

const fixed = fx => [
  lines(P13, 3, 3),
  lines(P13, 9, 9),
  section(TPL, '### 0.1 生成模型的知识边界'),
  lines(TPL, 52, 52),
  literal(`内容合规：${pref.creativeHabits[2]} 人物均为虚构成人，不得生成可识别的真实人物。`, `${PREF}:creativeHabits[2]`)
];
const groups = fx => ({
  G1: [lines(P13, 10, 10), lines(TPL, 35, 35)],
  G2: [lines(P13, 11, 11), lines(TPL, 32, 34), lines(TPL, 53, 55)],
  G3: [lines(P13, 12, 12), lines(TPL, 36, 36), ...typeTemplate[fx.id]],
  G4: [lines(P13, 13, 13), lines(TPL, 37, 37), lines(TPL, 44, 44), section(PHOTO, '## 使用步骤')],
  G5: [lines(P13, 14, 15), lines(TPL, 38, 39)],
  G6: [section(SKILL, '## Workflow'), section(SKILL, '## Output Defaults'), section(STYLE, '## Selection Rules'), section(STYLE, routedTemplate[fx.id])],
  G7: fx.id === 'FX1'
    ? [literal(`已知失败（必须预防）：${recipe.knownPitfalls[0]}`, `${RECIPE}:knownPitfalls[0]`)]
    : [],
  G8: g8For[fx.id]
    ? [literal(pitfalls.find(p => p.id === g8For[fx.id]).text, `pitfall-candidates.json:${g8For[fx.id]}`)]
    : []
});

const header = '你是图片生成提示词的撰写者。请严格依据下面的写作要求，为文末的任务写出一条可以直接交给图片生成模型执行的完整中文提示词。只输出提示词正文，不要解释、不要标题、不要自检说明。不得读取其他文件，不得联网，不得执行任何命令，不得调用或参照任何 skill，不得调用任何生成工具。';
const ROUND = Number(process.env.ROUND || 1);
const ORDER = ['G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7'];
const pitfalls = JSON.parse(readFileSync(join(here, 'pitfall-candidates.json'), 'utf8')).candidates;
const g8For = { FX1: 'PC1', FX4: 'PC2' };
// variant = [name, groups included]
const variants = ROUND === 1
  ? [['FULL', ORDER], ...ORDER.map(g => [`-${g}`, ORDER.filter(k => k !== g)]), ['MIN', []]]
  : [['MIN', []], ...ORDER.map(g => [`MIN+${g}`, [g]]), ['MIN+G8', ['G8']], ['FULL', ORDER], ['FULL+G8', [...ORDER, 'G8']]];

const index = [];
const packRoot = ROUND === 1 ? 'packs' : 'packs-r2';
for (const fx of fixtures.filter(f => ROUND === 1 || f.id !== 'FX3')) {
  const g = groups(fx);
  mkdirSync(join(here, packRoot, fx.id), { recursive: true });
  const seen = new Map();
  for (const [name, included] of variants) {
    const blocks = [...fixed(fx), ...[...ORDER, 'G8'].filter(k => included.includes(k)).flatMap(k => g[k])];
    const key = blocks.map(b => b.trace).join('|');
    if (seen.has(key)) {
      index.push({ fixture: fx.id, variant: name, skipped: `identical_to_${seen.get(key)}` });
      continue;
    }
    seen.set(key, name);
    const removed = ORDER.filter(k => !included.includes(k));
    const body = `${header}\n\n## 写作要求\n\n${blocks.map(b => b.text).join('\n\n')}\n\n## 任务\n\n${fx.task}\n`;
    const file = join(packRoot, fx.id, `${name}.md`);
    writeFileSync(join(here, file), body);
    index.push({ fixture: fx.id, variant: name, included, removed, file, chars: body.length, sha256: sha(body), trace: blocks.map(b => b.trace) });
  }
}
writeFileSync(join(here, packRoot, 'pack-index.json'), `${JSON.stringify({ kind: 'asset_prompt_ablation_pack_index_v1', round: ROUND, samplesPerCell: 3, packs: index }, null, 2)}\n`);
const built = index.filter(p => !p.skipped);
console.log(`built ${built.length} packs, skipped ${index.length - built.length}; runs = ${built.length * 3}`);
for (const p of built) console.log(p.fixture, p.variant.padEnd(5), String(p.chars).padStart(6));
