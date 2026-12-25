import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { attemptsFromLog, filmBook, listProjectDirs } from '../../src/services/film-book-service.js';
import { runFilm } from '../../src/commands/film.js';

const at = n => new Date(Date.UTC(2026, 11, 1, 0, n)).toISOString();
const start = (segment, n) => ({ at: at(n), event: 'submit_start', segment, fingerprint: 'f' });
const end = (segment, n, taskId) => ({ at: at(n), event: 'submit_end', segment, taskId, status: taskId ? 'ready_to_fetch' : 'submit_unknown' });
const fetched = (segment, n) => ({ at: at(n), event: 'fetch', segment, outcome: 'done', status: 'generated' });
const failed = (segment, n) => ({ at: at(n), event: 'fetch', segment, outcome: 'failed', status: 'generation_failed' });

async function workspace() { return mkdtemp(join(tmpdir(), 'film-book-')); }
async function film(projects, name, events, { durations = {}, ledger = {} } = {}) {
  const root = join(projects, name);
  await mkdir(join(root, 'film/readbacks'), { recursive: true });
  await writeFile(join(root, 'film/ledger.json'), JSON.stringify({ filmKind: 'A', order: [], segments: {}, ...ledger }));
  await writeFile(join(root, 'film/log.jsonl'), events.map(e => JSON.stringify(e)).join('\n') + '\n');
  for (const e of events.filter(x => x.event === 'submit_start')) {
    await writeFile(join(root, `film/readbacks/${e.segment}-presubmit-${Date.parse(e.at) - 10}.json`), JSON.stringify({ data: { params: { model: 'HappyWan', settings: { duration: durations[e.segment] ?? 10, resolution: '480P' } } } }));
  }
  return root;
}
const row = async csv => {
  const [head, ...lines] = (await readFile(csv, 'utf8')).replace('﻿', '').trim().split('\r\n').map(l => l.split(','));
  return lines.map(l => Object.fromEntries(head.map((k, i) => [k, l[i]])));
};

test('repeated fetches of one task are one attempt; unresolved, refused and reconciled submits are told apart', () => {
  const got = attemptsFromLog([
    start('S1', 0), end('S1', 1, 't1'), { ...fetched('S1', 2), outcome: 'running', status: 'submitted' }, fetched('S1', 3), fetched('S1', 9),
    start('S2', 4), end('S2', 5, null), { at: at(6), event: 'reconcile', segment: 'S2', taskId: 't2', notCreated: false }, failed('S2', 7),
    start('S3', 8), end('S3', 9, null), { at: at(10), event: 'reconcile', segment: 'S3', taskId: null, notCreated: true },
    start('S4', 11), end('S4', 12, null), start('S5', 13), end('S5', 14, null), start('S5', 15), end('S5', 16, 't5')
  ]);
  assert.deepEqual(got.map(a => [a.segment, a.outcome]), [['S1', 'ok'], ['S2', 'failed'], ['S3', 'not_created'], ['S4', 'unknown'], ['S5', 'not_created'], ['S5', 'ok']]);
  assert.equal(got[0].finishedAt, at(1));
});

test('film book counts seconds, failures, patches and first-pass segments, and writes md + csv', async () => {
  const dir = await workspace();
  try {
    await film(dir, '片-1209-1-三换', [
      { at: at(0), event: 'shots', windows: { S1: { start: 0, end: 10 }, S2: { start: 10, end: 20 }, S3: { start: 20, end: 30 }, S3b: { start: 21, end: 29 } } },
      start('S1', 1), end('S1', 2, 'a'), fetched('S1', 3), start('S2', 4), end('S2', 5, 'b'), failed('S2', 6), start('S2', 7), end('S2', 8, 'c'), fetched('S2', 9),
      start('S3', 10), end('S3', 11, 'd'), fetched('S3', 12), start('S3b', 13), end('S3b', 14, 'e'), fetched('S3b', 15),
      start('P1', 16), end('P1', 17, 'f'), fetched('P1', 18), { at: at(19), event: 'splice', segment: 'S1', plan: 'S1:0-50,P1:0-20' },
      { at: at(20), event: 'verdict', segment: 'S1', accepted: false, by: 'self_check' }
    ], { durations: { S3b: 8, P1: 4 } });
    const out = await runFilm(['book', '--projects', dir]);
    const s = out.summary;
    assert.deepEqual([s.films, s.attempts, s.ok, s.failed], [1, 6, 5, 1]);
    assert.equal(s.generatedSeconds, 42, 'failed take is not in the generated seconds');
    assert.equal(s.reworkSeconds, 12, 'renamed redo of the same source seconds and the spliced patch');
    assert.equal(s.segments, 3);
    assert.equal(s.firstPassRate, 0, 'S1 was patched, S2 failed once, S3 was redone under another name');
    assert.equal(s.ratio, 1.4);
    assert.equal(s.selfRejects, 1);
    assert.match(await readFile(out.report, 'utf8'), /片-1209-1-三换/);
    assert.equal((await row(out.csv))[0].batch, '1209');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('edit-mode takes (duration 0) are measured; an unmeasurable take leaves the ratio blank instead of low', async () => {
  const dir = await workspace();
  try {
    const shots = { at: at(0), event: 'shots', windows: { S1: { start: 0, end: 10 } } };
    const events = [shots, start('S1', 1), end('S1', 2, 'a'), fetched('S1', 3)];
    const root = await film(dir, '甲', events, { durations: { S1: 0 } });
    await mkdir(join(root, 'film/outputs/S1-a'), { recursive: true });
    await writeFile(join(root, 'film/outputs/S1-a/v.mp4'), 'x');
    await film(dir, '乙', events, { durations: { S1: 0 } });
    const rows = await row((await filmBook(dir, { probe: async () => ({ duration: 9.96 }) })).csv);
    const by = Object.fromEntries(rows.map(r => [r.project, r]));
    assert.equal(by['甲'].generatedSeconds, '10');
    assert.deepEqual([by['乙'].unknownSeconds, by['乙'].ratio], ['1', '']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('Higgsfield slices are counted once each from readbacks, job files and plan rows, and are not called rework', async () => {
  const dir = await workspace();
  try {
    const root = await film(dir, '甲', [start('S1', 1), end('S1', 2, 'a'), failed('S1', 3)]);
    await mkdir(join(root, 'work/hf'), { recursive: true });
    const id = n => `0000000${n}-0000-0000-0000-000000000000`;
    await writeFile(join(root, 'work/hf/get-H1.json'), JSON.stringify({ id: id(1), status: 'completed', job_type: 'happy_wan', params: { duration: 3 } }));
    await writeFile(join(root, 'work/hf/H1.job'), id(1));
    await writeFile(join(root, 'work/hf/slices.txt'), 'H1 0 3 3\nH2 3 5 2\n');
    await writeFile(join(root, 'work/hf-plan.md'), `| H1 | ${id(1)} | completed |\n| H2 | 3–5 | ${id(2)} | completed，未采用 |\n| H3 | ${id(3)} | nsfw（被拦） |\n`);
    const { summary } = await filmBook(dir, {});
    assert.deepEqual([summary.attempts, summary.ok, summary.failed, summary.generatedSeconds, summary.backupSeconds, summary.reworkSeconds], [4, 2, 2, 5, 5, 0]);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('projects that are directory links are found (D: drive junctions were invisible to film stats)', async () => {
  const dir = await workspace(); const real = await workspace();
  try {
    await film(real, '真身', [start('S1', 1), end('S1', 2, 'a'), fetched('S1', 3)]);
    await symlink(join(real, '真身'), join(dir, '链接'), 'junction');
    await writeFile(join(dir, '台账.md'), '');
    assert.deepEqual(await listProjectDirs(dir), ['链接']);
    assert.equal((await runFilm(['stats', '--projects', dir])).onFilmLedger, 1);
  } finally { await rm(dir, { recursive: true, force: true }); await rm(real, { recursive: true, force: true }); }
});

test('--since filters, --prices estimates and reports what it could not price, bad input is refused', async () => {
  const dir = await workspace();
  try {
    await film(dir, '甲', [start('S1', 1), end('S1', 2, 'a'), fetched('S1', 3)]);
    const prices = join(dir, 'p.json'); await writeFile(prices, '{"HappyWan 480P": 1.5}');
    assert.equal((await filmBook(dir, { pricesFile: prices })).summary.credits, 15);
    await writeFile(prices, '{}');
    assert.equal((await filmBook(dir, { pricesFile: prices })).summary.unpriced, 1);
    assert.equal((await filmBook(dir, { since: '2027-01-01' })).summary.films, 0);
    await assert.rejects(filmBook(dir, { since: '昨天' }), /--since/);
    await writeFile(prices, '{"x":"贵"}');
    await assert.rejects(filmBook(dir, { pricesFile: prices }), /单价表/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
