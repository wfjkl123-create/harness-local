import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { filmExternalSubmit, filmExternalVoid } from './film-service.js';
import { filesMediaKey } from './replication-pitfall-service.js';

// 小云雀提交一段，上传失败自动重传（用户 2026-12-24 点头）。2026-12-17～24 上传失败 48 次、没扣积分，
// 却有约 15 次要用户重新批准。三个条件都满足才重传：命令行明说“未提交生成”、没有任务号、
// 积分流水里没有对不上号的新视频任务。结果不明的一律停下，不重提。

const VIDEO_MODEL = /seedance/i;
const NOT_SUBMITTED = '未提交生成';
export const MAX_UPLOADS = 3;

/** One hash over everything that will be sent; any change means the user has to see the package again. */
export async function xyqFingerprint({ prompt, media, dur }) {
  const files = await filesMediaKey({ images: media.图片, videos: media.视频, audios: media.音频 });
  return createHash('sha256').update(JSON.stringify({ model: 'Seedance_2.5', task: 'reference', resolution: '480p', ratio: '9:16', dur: Number(dur), prompt, files })).digest('hex');
}

/** Run ids already written down by any film next to this one (another session on the same account). */
export async function claimedRunIds(root, since) {
  const ids = new Set(); const home = dirname(resolve(root));
  for (const film of await readdir(home).catch(() => [])) {
    const dir = join(home, film, 'xyq');
    for (const take of await readdir(dir).catch(() => [])) {
      const file = join(dir, take, 'submit.json');
      if ((await stat(file).catch(() => null))?.mtimeMs >= since - 600000) for (const [, id] of (await readFile(file, 'utf8')).matchAll(/"run_?id"\s*:\s*"([^"]+)"/gi)) ids.add(id);
    }
  }
  return ids;
}

/** Video runs created since `since` that nobody has claimed; null when the credit history cannot be read. */
async function unclaimedRuns(root, since, cli) {
  const runs = await cli.credits();
  if (!runs) return null;
  const claimed = await claimedRunIds(root, since);
  return runs.filter(r => VIDEO_MODEL.test(r.modelKey ?? 'seedance') && Date.parse(r.createdAt) >= since - 5000 && !claimed.has(r.runId)).map(r => r.runId);
}

/** An earlier take of this segment whose outcome nobody confirmed: a redo must not become a second submit. */
async function unresolvedTake(root, segment) {
  for (const take of await readdir(join(root, 'xyq')).catch(() => [])) {
    if (take !== segment && !take.startsWith(`${segment}-`)) continue;
    if (/上传失败|未提交|未建任务/.test(take)) continue;
    const text = await readFile(join(root, 'xyq', take, 'submit.json'), 'utf8').catch(() => '');
    if (/"status"\s*:\s*"(UNKNOWN|SUBMITTING)"/.test(text)) return take;
  }
  return null;
}

async function setAside(root, segment) {
  for (let n = 1; ; n += 1) {
    const to = join(root, 'xyq', `${segment}-上传失败${n}`);
    if (!existsSync(to)) { await rename(join(root, 'xyq', segment), to); return to; }
  }
}

/**
 * approval: { statement } — this take was approved on its own — or { filmWide: true, reason? }.
 * cli: { generate({ prompt, media, dur }) → { status, stdout, stderr }, credits() → [{ runId, createdAt, modelKey }] | null }.
 */
export async function submitXyq(root, { segment, prompt, media, dur, approval }, { cli, sleep = ms => new Promise(done => setTimeout(done, ms)), say = () => {} }) {
  const dir = join(root, 'xyq', segment); const record = join(dir, 'submit.json');
  const fingerprint = await xyqFingerprint({ prompt, media, dur });
  const open = approval.filmWide ? await unresolvedTake(root, segment) : null;
  if (open) throw new Error(`xyq/${open} 那次提交结果不明，先核对积分流水再说，不能重提`);
  for (let attempt = 1; ; attempt += 1) {
    if (existsSync(record)) throw new Error(`已有提交记录，拒绝重提：${record}`);
    await filmExternalSubmit(root, { tool: 'xyq', segment, fingerprint, ...approval }); // counts against the cap before anything is sent
    await mkdir(dir, { recursive: true });
    await writeFile(record, JSON.stringify({ status: 'SUBMITTING', at: new Date().toISOString() }), { flag: 'wx' });
    await writeFile(join(dir, '提示词.txt'), prompt);
    await writeFile(join(dir, '素材.json'), JSON.stringify({ dur: Number(dur), approved: approval.filmWide ? '整条授权' : approval.statement.trim(), fingerprint, ...media }, null, 1));
    const since = Date.now();
    const r = await cli.generate({ prompt, media, dur });
    const out = String(r.stdout ?? '').trim(); const err = String(r.stderr ?? '');
    await writeFile(record, out || JSON.stringify({ status: 'UNKNOWN', at: new Date().toISOString() }));
    await writeFile(join(dir, 'submit.err'), err);
    if (out) return { state: 'submitted', attempt, code: r.status, out, err };
    if (!err.includes(NOT_SUBMITTED)) return { state: 'unknown', attempt, code: r.status, err, note: '结果不明：不重提，先核对积分流水' };
    let fresh = null;
    for (let look = 0; look < 3; look += 1) { // another session's run may not be written down yet
      if (look) await sleep(20000);
      fresh = await unclaimedRuns(root, since, cli);
      if (fresh?.length === 0) break;
    }
    if (fresh?.length !== 0) return { state: 'unknown', attempt, code: r.status, err, note: `流水核对没通过（${fresh ? fresh.join('、') : '查不到流水'}）：不重提，额度暂不退；确认都不是本次的任务后用 --void` };
    await filmExternalVoid(root, { segment, cliOutput: err, submitRecord: await readFile(record, 'utf8'), ledgerCheck: `${new Date(since).toISOString()} 之后流水没有对不上号的新视频任务` });
    const kept = await setAside(root, segment);
    say(`第 ${attempt} 次上传失败，没建任务、没扣积分，记录留在 ${kept}`);
    if (attempt >= MAX_UPLOADS) return { state: 'upload_failed', attempt, code: r.status, err, note: `连续 ${MAX_UPLOADS} 次上传失败：没扣积分、不占额度，授权还在；先查网络，再跑同一条命令` };
    await sleep(15000 * attempt);
  }
}
