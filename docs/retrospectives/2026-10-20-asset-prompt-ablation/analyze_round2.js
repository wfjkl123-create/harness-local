// 第二轮（加一测试）汇总：按 judging-r2/preregistration.json 判定。只读。
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const J = join(here, 'judging-r2');
const reg = JSON.parse(readFileSync(join(J, 'preregistration.json'), 'utf8'));
const fixtures = Object.fromEntries(JSON.parse(readFileSync(join(here, 'fixtures.json'), 'utf8')).fixtures.map(f => [f.id, f]));
const mapping = Object.fromEntries(JSON.parse(readFileSync(join(J, 'blind-mapping.json'), 'utf8')).map(m => [m.blindId, m]));
const verdicts = readdirSync(join(J, 'model')).filter(f => /^B[0-9a-f]+\.json$/.test(f)).map(f => JSON.parse(readFileSync(join(J, 'model', f), 'utf8')));

const cells = {};
for (const v of verdicts) {
  const m = mapping[v.blindId];
  const c = ((cells[m.fixture] ||= {})[m.variant] ||= { n: 0, items: {}, conflict: 0 });
  c.n += 1; c.conflict += v.conflict;
  for (const it of v.items) c.items[it.id] = (c.items[it.id] || 0) + it.pass;
}
const deps = reg.dependencyIndicators.map;
const ids = fx => fixtures[fx].expected.map((_, i) => `e${i + 1}`);
const keyFor = (fx, g) => ids(fx).filter(id => !(deps[fx]?.[id] || []).includes(g));

const groups = ['G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8'];
const verdictByGroup = {};
for (const g of groups) {
  let better = 0; let close = true; let tested = 0; const per = {};
  for (const fx of Object.keys(cells)) {
    const base = cells[fx].MIN; const add = cells[fx][`MIN+${g}`];
    if (!base || !add) { per[fx] = 'not_run'; continue; }
    tested += 1;
    const diffs = Object.fromEntries(keyFor(fx, g).map(id => [id, (add.items[id] || 0) - (base.items[id] || 0)]));
    if (Object.values(diffs).some(d => d >= 2)) better += 1;
    if (Object.values(diffs).some(d => Math.abs(d) > 1)) close = false;
    per[fx] = diffs;
  }
  verdictByGroup[g] = { verdict: tested === 0 ? 'untested' : better >= 2 ? 'solo_contribution' : better === 1 ? 'local_contribution' : close ? 'no_solo_contribution' : 'uncertain',
    weakIsolation: g === 'G6', fixturesTested: tested, fixturesBetter: better, perFixture: per };
}
const g8Uptake = {};
for (const [fx, item] of [['FX1', 'e1'], ['FX4', 'e4']]) {
  const full = cells[fx]?.FULL; const plus = cells[fx]?.['FULL+G8'];
  if (full && plus) g8Uptake[fx] = { item, FULL: full.items[item] || 0, 'FULL+G8': plus.items[item] || 0, uptake: (plus.items[item] || 0) - (full.items[item] || 0) >= 2 };
}
writeFileSync(join(J, 'round2-results.json'), `${JSON.stringify({ kind: 'asset_prompt_ablation_round2_results_v1', status: 'candidate_only', ruleActivated: false, replayRequired: true,
  judge: 'model_only_pending_human_audit', verdictByGroup, g8Uptake, cells }, null, 2)}\n`);

for (const fx of Object.keys(cells).sort()) {
  console.log(`\n${fx}\nvariant   n  ${ids(fx).join('  ')}  conflict`);
  for (const [v, c] of Object.entries(cells[fx]).sort()) console.log(`${v.padEnd(8)} ${c.n}  ${ids(fx).map(id => String(c.items[id] || 0).padStart(2)).join('  ')}  ${String(c.conflict).padStart(8)}`);
}
console.log('\nverdicts', JSON.stringify(Object.fromEntries(Object.entries(verdictByGroup).map(([g, v]) => [g, v.verdict]))));
console.log('G8 uptake', JSON.stringify(g8Uptake));
