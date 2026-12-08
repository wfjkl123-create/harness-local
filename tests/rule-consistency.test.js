import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');

test('production lessons have unique numbers and every lesson is in the type index', async () => {
  const lessons = await read('docs/rules/production-lessons.md');
  const numbers = [...lessons.matchAll(/^## (\d+)\./gm)].map(match => Number(match[1]));
  assert.deepEqual(numbers.filter((n, i) => numbers.indexOf(n) !== i), [], 'duplicate lesson numbers');
  const index = lessons.slice(lessons.indexOf('## 按片子类型先读哪几条'), lessons.indexOf('\n## 1.'));
  const indexed = new Set([...index.matchAll(/(?<![\d-])(\d+)(?=[ 、一-龥（])/g)].map(match => Number(match[1])));
  for (const n of numbers) assert.ok(indexed.has(n), `lesson ${n} missing from type index`);
  assert.ok(lessons.trimEnd().split('\n## ').pop().startsWith('已作废'), '已作废 must be the last section');
});

test('segment length is cited from the defaults table, not restated differently', async () => {
  const defaults = await read('docs/rules/quick-intake.md');
  const row = defaults.split('\n').find(line => line.startsWith('| 分段 |'));
  const range = row.match(/(\d+)–(\d+) 秒/)[0];
  const workflow = await read('docs/rules/video-project-workflow.md');
  assert.match(workflow, new RegExp(`现为 ${range}`));
});
