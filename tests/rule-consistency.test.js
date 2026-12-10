import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');

const LESSON_PAGES = ['docs/rules/production-lessons.md', 'docs/rules/lessons/replication.md', 'docs/rules/lessons/drama.md', 'docs/rules/lessons/platform.md'];
const LESSON_ARCHIVE = 'docs/rules/archive/2026-12-10-lessons-slim/production-lessons.md';

test('every archived lesson number resolves in the old-number table', async () => {
  const archived = [...(await read(LESSON_ARCHIVE)).matchAll(/^## (\d+)\./gm)].map(match => Number(match[1]));
  assert.equal(archived.length, 51);
  const lessons = await read(LESSON_PAGES[0]);
  const table = lessons.slice(lessons.indexOf('## 旧编号去哪了'), lessons.indexOf('## 已作废'));
  const mapped = new Set();
  for (const [, from, to] of table.matchAll(/^\| (\d+)(?:–(\d+))? \|/gm)) {
    for (let n = Number(from); n <= Number(to ?? from); n++) mapped.add(n);
  }
  for (const n of archived) assert.ok(mapped.has(n), `lesson ${n} missing from old-number table`);
  assert.ok(lessons.trimEnd().split('\n## ').pop().startsWith('已作废'), '已作废 must be the last section');
});

test('lesson pages stay short: rewrite the sentence in place instead of appending', async () => {
  for (const page of LESSON_PAGES) {
    const size = Buffer.byteLength(await read(page));
    assert.ok(size <= 14336, `${page} is ${size} bytes (limit 14336): merge old sentences before adding`);
  }
});

test('lesson pages have no dead links and cite only real old numbers', async () => {
  for (const page of LESSON_PAGES) {
    const text = await read(page);
    for (const [, target] of text.matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g)) {
      if (!target.startsWith('http')) await access(new URL(target, new URL(page, root)));
    }
    for (const [, list] of text.matchAll(/〔([\d、]+)〕/g)) {
      for (const n of list.split('、').map(Number)) assert.ok(n >= 1 && n <= 51, `${page}: 〔${n}〕`);
    }
  }
});

test('segment length is cited from the defaults table, not restated differently', async () => {
  const defaults = await read('docs/rules/quick-intake.md');
  const row = defaults.split('\n').find(line => line.startsWith('| 分段 |'));
  const range = row.match(/(\d+)–(\d+) 秒/)[0];
  const workflow = await read('docs/rules/video-project-workflow.md');
  assert.match(workflow, new RegExp(`现为 ${range}`));
});
