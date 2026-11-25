// 文本阶段收尾：给每份 valid 输出分配随机盲评 ID，并跑机审（设计 §5.1 机审三项）。
// 盲评目录只含提示词正文；变体映射单独存放，不交给裁判。
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = Object.fromEntries(JSON.parse(readFileSync(join(here, 'fixtures.json'), 'utf8')).fixtures.map(f => [f.id, f]));

// 与 src/domain/image-prompt-ir.js:41-42 相同的两条规则（按设计 §5.1 复用）。
const IMPLICIT_REFERENCE = /(上述|前述|同上|沿用此前|参考前面|结合现有素材|当前|旧版|上一(?:条|段|张|个)?|前一(?:条|段|张|个)?|此前|\b(?:current|old|previous|earlier|prior)\b|\b(?:other\s+views?|all\s+nine\s+views?|same\s+scene\s+geography)\b)/i;
const UNRESOLVED_PLACEHOLDER = /(TODO|TBD|待补|待填写|请填写|<sha256>|[【\[][^】\]]*(?:填写|待补|TODO|TBD)[^】\]]*[】\]])/i;

const machine = (fx, text) => {
  const declared = fx.inputMedia.map(m => m.binding);
  const used = [...new Set(text.match(/Image\d+/g) || [])];
  const mentionsReferenceImage = /参考图|参考形象|原图|图中人物/.test(text);
  return {
    zeroContextLint: { implicitReference: (text.match(IMPLICIT_REFERENCE) || [null])[0], unresolvedPlaceholder: (text.match(UNRESOLVED_PLACEHOLDER) || [null])[0] },
    inputBinding: {
      undeclaredImageRefs: used.filter(u => !declared.includes(u)),
      declaredButUnused: declared.filter(d => !used.includes(d)),
      referenceWordWithoutInput: declared.length === 0 && mentionsReferenceImage
    },
    chars: text.length
  };
};
const pass = m => !m.zeroContextLint.implicitReference && !m.zeroContextLint.unresolvedPlaceholder
  && m.inputBinding.undeclaredImageRefs.length === 0 && m.inputBinding.declaredButUnused.length === 0 && !m.inputBinding.referenceWordWithoutInput;

if (existsSync(join(here, process.env.JUDGING_DIR || 'judging', 'blind-mapping.json'))) throw new Error('blind mapping already exists; refusing to re-blind');
const RUNS_DIR = process.env.RUNS_DIR || 'runs';
const JUDGING_DIR = process.env.JUDGING_DIR || 'judging';
const mapping = [];
const machineRows = [];
mkdirSync(join(here, JUDGING_DIR, 'blind'), { recursive: true });
for (const fxId of readdirSync(join(here, RUNS_DIR)).filter(d => d.startsWith('FX'))) {
  for (const variant of readdirSync(join(here, RUNS_DIR, fxId)).filter(v => !v.startsWith('._'))) {
    for (const rec of readdirSync(join(here, RUNS_DIR, fxId, variant)).filter(f => /^r\d+\.json$/.test(f))) {
      const record = JSON.parse(readFileSync(join(here, RUNS_DIR, fxId, variant, rec), 'utf8'));
      if (record.status !== 'valid') continue;
      const text = readFileSync(join(here, record.outputFile), 'utf8');
      const blindId = `B${randomBytes(4).toString('hex')}`;
      writeFileSync(join(here, JUDGING_DIR, 'blind', `${blindId}.txt`), text);
      const m = machine(fixtures[fxId], text);
      mapping.push({ blindId, fixture: fxId, variant, sample: record.sample, source: record.outputFile, reusedFrom: record.reusedFrom || null });
      machineRows.push({ blindId, fixture: fxId, machinePass: pass(m), ...m });
    }
  }
}
writeFileSync(join(here, JUDGING_DIR, 'blind-mapping.json'), `${JSON.stringify(mapping, null, 2)}\n`);
writeFileSync(join(here, JUDGING_DIR, 'machine-checks.json'), `${JSON.stringify(machineRows, null, 2)}\n`);
console.log(`blinded ${mapping.length}; machine pass ${machineRows.filter(r => r.machinePass).length}`);
