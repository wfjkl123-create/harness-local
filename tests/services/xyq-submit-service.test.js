import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { filmApprove, filmAutopilot, filmExternalApprove, filmStart, filmStatus } from '../../src/services/film-service.js';
import { filmWideProblem, minSecondsFor } from '../../src/domain/film-ledger.js';
import { submitXyq, xyqFingerprint } from '../../src/services/xyq-submit-service.js';

const FAILED = { status: 1, stdout: '', stderr: '参考素材上传失败，未提交生成：http2 connection closed' };
const DONE = { status: 0, stdout: '{"run_id":"skill_mine"}', stderr: '' };
const pack = { prompt: '她站着讲', media: { 图片: [], 视频: [], 音频: [] }, dur: 5 };

async function film(run) {
  const home = await mkdtemp(join(tmpdir(), 'xyq-')); const root = join(home, 'p');
  try { await filmStart(root, { title: 't', kind: 'A', shotGate: false }); await run(root, home); } finally { await rm(home, { recursive: true, force: true }); }
}
/** Fake CLI: answers in order, plus the credit history seen after each call. */
function fakeCli(answers, credits = () => []) { const cli = { calls: 0, generate: () => answers[Math.min(cli.calls++, answers.length - 1)], credits: () => credits(cli) }; return cli; }
const go = (root, cli, approval = { statement: '批准一次' }, segment = 'S1', p = pack) => submitXyq(root, { segment, ...p, approval }, { cli, sleep: async () => {} });
const ledgerOf = async root => JSON.parse(await readFile(join(root, 'film', 'ledger.json'), 'utf8'));

test('上传失败、确认没建任务就自动重传，不占额度，失败记录留底', () => film(async root => {
  const cli = fakeCli([FAILED, FAILED, DONE]);
  const r = await go(root, cli);
  assert.deepEqual([r.state, r.attempt, cli.calls], ['submitted', 3, 3]);
  for (const kept of ['S1-上传失败1', 'S1-上传失败2']) assert.ok(existsSync(join(root, 'xyq', kept, 'submit.err')), kept);
  const takes = (await ledgerOf(root)).externalSubmissions;
  assert.deepEqual(takes.map(t => Boolean(t.voided)), [true, true, false]);
  await assert.rejects(go(root, cli), /拒绝重提/, 'a take with a task is never sent twice');
  assert.equal(cli.calls, 3);
}));

test('连续三次上传失败就停，授权还在；结果不明的一次都不重提', () => film(async root => {
  const down = fakeCli([FAILED]);
  assert.deepEqual([(await go(root, down)).state, down.calls], ['upload_failed', 3]);
  assert.equal(existsSync(join(root, 'xyq', 'S1', 'submit.json')), false, 'the same command can be run again');
  const odd = fakeCli([{ status: 1, stdout: '', stderr: 'timeout' }]);
  assert.deepEqual([(await go(root, odd, undefined, 'S2')).state, odd.calls], ['unknown', 1]);
  const blind = fakeCli([FAILED], () => null);
  assert.deepEqual([(await go(root, blind, undefined, 'S3')).state, blind.calls], ['unknown', 1], 'no credit history, no retry');
}));

test('上一次结果不明时，把目录改名也不能借返修重提', () => film(async root => {
  await filmAutopilot(root, { segments: 2, extra: 2, statement: '全权' });
  assert.equal((await go(root, fakeCli([{ status: 1, stdout: '', stderr: 'timeout' }]), { filmWide: true })).state, 'unknown');
  await rename(join(root, 'xyq', 'S1'), join(root, 'xyq', 'S1-旧'));
  const cli = fakeCli([DONE]);
  await assert.rejects(go(root, cli, { filmWide: true, reason: '重来' }), /结果不明/);
  assert.equal(cli.calls, 0);
}));

test('别的对话同时建的任务不挡重传；对不上号的新视频任务会挡', () => film(async (root, home) => {
  const run = (runId, modelKey = 'Seedance_2.5') => ({ runId, modelKey, createdAt: new Date().toISOString() });
  await mkdir(join(home, 'other', 'xyq', 'S9'), { recursive: true });
  await writeFile(join(home, 'other', 'xyq', 'S9', 'submit.json'), '{"run_id":"skill_theirs"}');
  const shared = fakeCli([FAILED, DONE], () => [run('skill_theirs'), run('skill_pic', 'seedream_5.5')]);
  assert.equal((await go(root, shared)).state, 'submitted');
  const stray = fakeCli([FAILED, DONE], () => [run('skill_nobody')]);
  const r = await go(root, stray, undefined, 'S2');
  assert.deepEqual([r.state, stray.calls], ['unknown', 1]);
  assert.match(r.note, /skill_nobody/);
}));

test('一条片批准一次：按看过的指纹各提交一次、返修一次；内容变了、没列进去的段、旧全权都不算', () => film(async root => {
  await assert.rejects(go(root, fakeCli([DONE]), { filmWide: true }), /还没有整条授权/);
  const fingerprint = await xyqFingerprint(pack);
  await assert.rejects(filmExternalApprove(root, { items: { S1: 'short' }, statement: '整条提交' }), /指纹/);
  await filmExternalApprove(root, { items: { S1: fingerprint, S2: fingerprint }, statement: '整条提交' });
  await assert.rejects(filmExternalApprove(root, { items: { S1: fingerprint }, statement: '整条提交' }), /已经用过/);
  await assert.rejects(go(root, fakeCli([DONE]), { filmWide: true }, 'S3'), /没有 S3/);
  await assert.rejects(go(root, fakeCli([DONE]), { filmWide: true }, 'S1', { ...pack, dur: 6 }), /和用户看过的不一样/);
  assert.equal((await go(root, fakeCli([DONE]), { filmWide: true })).state, 'submitted');
  assert.equal((await go(root, fakeCli([DONE]), { filmWide: true }, 'S2')).state, 'submitted');
  await rm(join(root, 'xyq', 'S1'), { recursive: true });
  await assert.rejects(go(root, fakeCli([DONE]), { filmWide: true }), /写清原因/);
  assert.equal((await go(root, fakeCli([DONE]), { filmWide: true, reason: '脸长回原博主' }, 'S1', { ...pack, prompt: '改过的提示词' })).state, 'submitted');
  await rm(join(root, 'xyq', 'S1'), { recursive: true });
  await assert.rejects(go(root, fakeCli([DONE]), { filmWide: true, reason: '又坏了' }), /已经返修过一次/);
  const quoted = (await ledgerOf(root)).externalSubmissions.map(t => t.statement);
  assert.match(quoted[0], /整条提交/); assert.match(quoted[2], /返修原因：脸长回原博主/);
}));

test('新开的全权直接管小云雀，旧全权不自动扩大；A 类段长下限 4 秒，其他照旧 10 秒', () => film(async root => {
  await filmAutopilot(root, { segments: 1, extra: 1, statement: '全权交给你' });
  assert.equal((await go(root, fakeCli([DONE]), { filmWide: true })).state, 'submitted');
  assert.equal((await filmStatus(root)).autopilot.used, 1);
  await assert.rejects(filmApprove(root, { segment: 'S1', auto: true }));
  const old = { order: [], segments: {}, autopilot: { maxSubmissions: 4, statement: 'x' } };
  assert.match(filmWideProblem(old, 'S1', {}), /还没有整条授权/);
  assert.deepEqual([minSecondsFor('S1', 'A'), minSecondsFor('S1', 'B'), minSecondsFor('S1fix', 'B'), minSecondsFor('S1')], [4, 10, 4, 10]);
}));
