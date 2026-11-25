// 按 judging/preregistration.json 的判定规则汇总模型裁判结果。只读，不改任何输入。
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const reg = JSON.parse(readFileSync(join(here, 'judging', 'preregistration.json'), 'utf8'));
const fixtures = JSON.parse(readFileSync(join(here, 'fixtures.json'), 'utf8')).fixtures;
const mapping = Object.fromEntries(JSON.parse(readFileSync(join(here, 'judging', 'blind-mapping.json'), 'utf8')).map(m => [m.blindId, m]));
const machine = Object.fromEntries(JSON.parse(readFileSync(join(here, 'judging', 'machine-checks.json'), 'utf8')).map(m => [m.blindId, m]));
const verdicts = readdirSync(join(here, 'judging', 'model')).filter(f => /^B[0-9a-f]+\.json$/.test(f))
  .map(f => JSON.parse(readFileSync(join(here, 'judging', 'model', f), 'utf8')));

// cells[fx][variant] = { n, items: {e1: passCount}, conflict, machinePass, chars[] }
const cells = {};
for (const v of verdicts) {
  const m = mapping[v.blindId];
  const cell = ((cells[m.fixture] ||= {})[m.variant] ||= { n: 0, items: {}, conflict: 0, machinePass: 0, chars: [] });
  cell.n += 1;
  for (const item of v.items) cell.items[item.id] = (cell.items[item.id] || 0) + item.pass;
  cell.conflict += v.conflict;
  cell.machinePass += machine[v.blindId].machinePass ? 1 : 0;
  cell.chars.push(machine[v.blindId].chars);
}

const deps = reg.dependencyIndicators.map;
const keyItems = (fx, group) => fixtures.find(f => f.id === fx).expected.map((_, i) => `e${i + 1}`)
  .filter(id => !(group && (deps[fx]?.[id] || []).includes(group)));

const discriminating = {};
for (const fx of Object.keys(cells)) {
  const full = cells[fx].FULL; const min = cells[fx].MIN;
  discriminating[fx] = Boolean(full && min) && keyItems(fx, null).some(id => (full.items[id] || 0) - (min.items[id] || 0) > 1);
}

const groups = ['G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7'];
const verdictByGroup = {};
for (const g of groups) {
  const perFixture = {};
  let worseCount = 0; let allClose = true; let tested = 0;
  for (const fx of Object.keys(cells)) {
    const full = cells[fx].FULL; const ab = cells[fx][`-${g}`];
    if (!ab || !discriminating[fx]) { perFixture[fx] = ab ? 'fixture_not_discriminating' : 'not_run'; continue; }
    tested += 1;
    const diffs = Object.fromEntries(keyItems(fx, g).map(id => [id, (full.items[id] || 0) - (ab.items[id] || 0)]));
    const worse = Object.values(diffs).some(d => d >= 2);
    if (worse) worseCount += 1;
    if (Object.values(diffs).some(d => Math.abs(d) > 1)) allClose = false;
    perFixture[fx] = diffs;
  }
  const verdict = tested === 0 ? 'untested' : worseCount >= 2 ? 'contributes' : allClose ? 'no_observed_contribution' : 'uncertain';
  verdictByGroup[g] = { verdict, weakIsolation: g === 'G6', fixturesTested: tested, fixturesWorse: worseCount, perFixture };
}

const out = { kind: 'asset_prompt_ablation_text_stage_results_v1', status: 'candidate_only', ruleActivated: false, replayRequired: true,
  judge: 'model_only_pending_human_audit', discriminating, verdictByGroup, cells };
writeFileSync(join(here, 'judging', 'text-stage-results.json'), `${JSON.stringify(out, null, 2)}\n`);

for (const fx of Object.keys(cells).sort()) {
  console.log(`\n${fx} discriminating=${discriminating[fx]}`);
  const ids = fixtures.find(f => f.id === fx).expected.map((_, i) => `e${i + 1}`);
  console.log(`variant  n  ${ids.join('  ')}  conflict machine avgChars`);
  for (const [variant, c] of Object.entries(cells[fx]).sort()) {
    console.log(`${variant.padEnd(6)} ${c.n}  ${ids.map(id => String(c.items[id] || 0).padStart(2)).join('  ')}  ${String(c.conflict).padStart(8)} ${String(c.machinePass).padStart(7)} ${Math.round(c.chars.reduce((a, b) => a + b, 0) / c.n)}`);
  }
}
console.log('\n', JSON.stringify(Object.fromEntries(Object.entries(verdictByGroup).map(([g, v]) => [g, v.verdict]))));
