import { appendFile, copyFile, mkdir, readdir, readFile, rename, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, extname, join, relative, resolve } from 'node:path';
import { readJson, writeJsonAtomic } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import * as ffmpegMedia from '../adapters/ffmpeg-media.js';
import { sha256File } from './video-source-diff-service.js';
import { libtvCli } from './film-service.js';
import {
  KF_PLAN, KF_OUT, MAGI2_MAX_IMAGES, MOSAIC_BLOCK, nodeOwnOutputUrl, nodeKeyFromOutput, keyframeSlots,
  pickKeyframesEvenly, largestKeyframeGap, upsertPlanEntries, mosaicFilter
} from '../domain/film-keyframes.js';

// Keyframe stills and mosaic references for kind-A films (生产经验第 36、39 条), made
// through the official LibTV CLI only.  Image generation needs no per-image approval;
// nothing here touches video submission or payment.

const LEDGER = 'film/ledger.json';
const LOG = 'film/log.jsonl';
const IMAGE = /\.(png|jpe?g|webp)$/i;
const now = () => new Date().toISOString();
const rel = (root, path) => relative(root, path).split('\\').join('/');

async function ledgerOf(root) {
  try { return await readJson(join(root, LEDGER)); }
  catch (error) { if (error.code === 'ENOENT') throw new Error(`no film ledger in ${root}: run film start first`); throw error; }
}

async function log(root, event) {
  await mkdir(join(root, 'film'), { recursive: true });
  await appendFile(join(root, LOG), `${JSON.stringify({ at: now(), ...event })}\n`);
}

async function readPlan(root) {
  const path = join(root, KF_PLAN);
  if (!existsSync(path)) return [];
  const plan = await readJson(path);
  if (!Array.isArray(plan)) throw new Error(`${KF_PLAN} is not a list`);
  return plan;
}

/**
 * Read-merge-write of work/kf/plan.json under the project lock, so parallel `film kf`
 * runs never drop each other's entries (1126 批: kfx.sh in parallel lost one).  The lock
 * is held only for the write, never while an image generates.
 */
export async function updateKeyframePlan(root, entries, lockOptions) {
  return withProjectLock(root, async () => {
    const next = upsertPlanEntries(await readPlan(root), entries);
    await mkdir(join(root, 'work', 'kf'), { recursive: true });
    await writeJsonAtomic(join(root, KF_PLAN), next);
    return next;
  }, lockOptions);
}

function assertName(name) {
  if (typeof name !== 'string' || !name.trim() || /[\\/]|^\.\.?$/.test(name)) throw new Error('--name must be a plain keyframe name (no path separators)');
  return name.trim();
}

async function newestImage(dir) {
  const names = (await readdir(dir)).filter(n => IMAGE.test(n));
  if (!names.length) return null;
  const stats = await Promise.all(names.map(async n => ({ n, t: (await stat(join(dir, n))).mtimeMs })));
  return join(dir, stats.sort((a, b) => b.t - a.t)[0].n);
}

/** Download the node's own output into work/kf/out/<name>.<ext>; an older file is moved aside, never deleted. */
async function fetchOwnImage(root, ledger, { name, node }, libtv) {
  const stamp = Date.now();
  const dir = join(root, 'work', 'kf', 'dl', `${name}-${stamp}`);
  await mkdir(dir, { recursive: true });
  await libtv.download(node, dir, { libtvProject: ledger.libtvProject, watermark: ledger.watermark ?? false });
  const got = await newestImage(dir);
  if (!got) throw new Error(`libtv download of ${node} wrote no image into ${rel(root, dir)}`);
  const outDir = join(root, KF_OUT);
  await mkdir(outDir, { recursive: true });
  const out = join(outDir, `${name}${extname(got).toLowerCase()}`);
  if (existsSync(out)) {
    await mkdir(join(root, 'work', 'kf', 'old'), { recursive: true });
    await rename(out, join(root, 'work', 'kf', 'old', `${name}-${stamp}${extname(out)}`));
  }
  await copyFile(got, out);
  return { file: rel(root, out), sha256: await sha256File(out) };
}

/**
 * Make one keyframe image node, then take only that node's own `data.url`.  An empty
 * node (blocked by review, or nothing produced) is recorded as empty and nothing is
 * downloaded: it must never be bound into a video (1126 批: 3 submissions refused, 10003).
 */
export async function filmKeyframe(root, { name, t, promptFile, refs, base = false, fixOnly = false, model = 'Seedream 5.5', ratio = '9:16', quality = '2K' }, libtv = libtvCli({ cwd: process.cwd() })) {
  name = assertName(name);
  if (!Number.isFinite(t) || t < 0) throw new Error('--t must be the source time in seconds');
  if (!Array.isArray(refs) || !refs.length) throw new Error('--refs needs at least one reference node (built scene/person/product, mosaic source frame)');
  const prompt = (await readFile(resolve(promptFile), 'utf8')).trim();
  if (!prompt) throw new Error(`prompt file ${promptFile} is empty`);
  const ledger = await ledgerOf(root);
  const entry = { name, t, refs, prompt: rel(root, resolve(promptFile)), ...(base ? { base: true } : {}), ...(fixOnly ? { fixOnly: true } : {}) };
  await updateKeyframePlan(root, [{ ...entry, status: 'generating', node: null, url: null }]);

  const stdout = (await libtv.createImageNode(name, { refs, prompt, model, settings: { quality, ratio, background: 'auto' }, libtvProject: ledger.libtvProject }))?.stdout;
  const runDir = join(root, 'work', 'kf', 'run');
  await mkdir(runDir, { recursive: true });
  const node = nodeKeyFromOutput(stdout);
  if (!node) {
    await updateKeyframePlan(root, [{ name, status: 'create_failed' }]);
    throw new Error(`libtv node create ${name} printed no nodeKey: ${String(stdout ?? '').slice(-300)}`);
  }
  const readback = await libtv.readNode(node, ledger.libtvProject);
  const readbackFile = join(runDir, `${name}-${Date.now()}.json`);
  await writeJsonAtomic(readbackFile, readback);
  const url = nodeOwnOutputUrl(readback);
  if (!url) {
    await updateKeyframePlan(root, [{ name, node, status: 'empty', url: null }]);
    await log(root, { event: 'keyframe_empty', name, node });
    throw new Error(`关键帧 ${name}（节点 ${node}）没有自己的成品图（data.url 为空：多半被审核拦了或还没出完）。没有下载，不要绑进视频；换参考（如 24 像素马赛克截帧）重出，或稍后 film kf --check 再核`);
  }
  const got = await fetchOwnImage(root, ledger, { name, node }, libtv);
  await updateKeyframePlan(root, [{ name, node, url, status: 'ok', ...got }]);
  await log(root, { event: 'keyframe', name, node, file: got.file });
  return { kind: 'film_keyframe', name, t, node, url, file: got.file, sha256: got.sha256, readback: rel(root, readbackFile),
    next: `登记绑定前的资产：film asset --project . --node ${node} --role character --file ${got.file} --built --note "<怎么构建的>"` };
}

/**
 * Re-read every keyframe node in the plan: empty ones are marked and their local file is
 * moved to work/kf/bad (never deleted); filled ones are downloaded again when the local
 * copy is missing or the node's URL changed.
 */
export async function filmKeyframeCheck(root, libtv = libtvCli({ cwd: process.cwd() })) {
  const ledger = await ledgerOf(root);
  const plan = await readPlan(root);
  const rows = []; const updates = [];
  for (const entry of plan) {
    if (!entry.node) { rows.push({ name: entry.name, status: 'no_node' }); continue; }
    const url = nodeOwnOutputUrl(await libtv.readNode(entry.node, ledger.libtvProject));
    if (!url) {
      let moved = null;
      if (entry.file && existsSync(join(root, entry.file))) {
        await mkdir(join(root, 'work', 'kf', 'bad'), { recursive: true });
        const to = join(root, 'work', 'kf', 'bad', `${Date.now()}-${basename(entry.file)}`);
        await rename(join(root, entry.file), to); moved = rel(root, to);
      }
      updates.push({ name: entry.name, status: 'empty', url: null, file: null });
      rows.push({ name: entry.name, node: entry.node, status: 'empty', ...(moved ? { movedTo: moved } : {}) });
      continue;
    }
    if (url !== entry.url || !entry.file || !existsSync(join(root, entry.file))) {
      const got = await fetchOwnImage(root, ledger, { name: entry.name, node: entry.node }, libtv);
      updates.push({ name: entry.name, status: 'ok', url, ...got });
      rows.push({ name: entry.name, node: entry.node, status: 'ok', refreshed: true });
    } else rows.push({ name: entry.name, node: entry.node, status: 'ok' });
  }
  if (updates.length) await updateKeyframePlan(root, updates);
  const empty = rows.filter(r => r.status === 'empty').map(r => r.name);
  await log(root, { event: 'keyframe_check', ok: rows.filter(r => r.status === 'ok').length, empty });
  return { kind: 'film_keyframe_check', rows, empty, decision: empty.length ? 'fix_empty' : 'pass' };
}

/**
 * Which keyframes of the plan go into one segment's node: those within [from, to] (±0.2 s)
 * that have an image, at most the slots left beside `fixed` other images, picked evenly over
 * time (1126-1 S1: cutting from the middle left 7 s without a keyframe).
 */
export async function filmKeyframePick(root, { from, to, fixed, maxImages = MAGI2_MAX_IMAGES, fix = false }) {
  if (!(Number.isFinite(from) && Number.isFinite(to) && to > from)) throw new Error('--from/--to must be seconds with to > from');
  const plan = await readPlan(root);
  const usable = plan.filter(k => Number.isFinite(k.t) && k.t >= from - 0.2 && k.t <= to + 0.2 && k.node && k.status !== 'empty' && k.status !== 'create_failed' && k.status !== 'generating' && (fix || !k.fixOnly));
  const slots = keyframeSlots({ fixed, maxImages });
  const picked = pickKeyframesEvenly(usable, { start: from, end: to, slots });
  const dropped = usable.filter(k => !picked.includes(k)).map(k => k.name);
  return { kind: 'film_keyframe_pick', from, to, slots, candidates: usable.length,
    picked: picked.map(k => ({ name: k.name, t: k.t, node: k.node, relative: Math.round(Math.max(0, k.t - from) * 100) / 100 })),
    dropped, largestGapSec: largestKeyframeGap(picked, { start: from, end: to }) };
}

/**
 * The route when LibTV refuses the source (生产经验第 39 条): whole-frame 24 px mosaic of
 * the source (picture only) for a canvas depth extraction, plus mosaic stills as pose and
 * framing references for keyframes.  Local, non-depth processing only; uploading stays an
 * explicit step (--upload) through the official CLI.
 */
export async function filmMosaic(root, { source, start = 0, end, block = MOSAIC_BLOCK, frames = [], upload = false }, { media = ffmpegMedia, libtv = libtvCli({ cwd: process.cwd() }) } = {}) {
  const src = resolve(source);
  if (!existsSync(src)) throw new Error(`source not found: ${source}`);
  if (Number.isFinite(end) && end <= start) throw new Error('--end must be after --start');
  const filter = mosaicFilter(block);
  const dir = join(root, 'film', 'mosaic', String(Date.now()));
  await mkdir(dir, { recursive: true });
  const range = `${start}-${Number.isFinite(end) ? end : 'end'}`;
  const clip = join(dir, `原片马赛克${block}px-${range}.mp4`);
  await media.mosaicClip(src, clip, { filter, start, end });
  const stills = [];
  for (const t of frames) {
    const out = join(dir, `原片马赛克${block}px-${t}s.png`);
    await media.mosaicFramePng(src, out, t, { filter });
    stills.push({ t, file: rel(root, out) });
  }
  const uploaded = [];
  if (upload) {
    const ledger = await ledgerOf(root);
    for (const item of [{ name: `马赛克${block}px-${range}`, file: clip }, ...stills.map(s => ({ name: `马赛克${block}px-${s.t}s`, file: join(root, s.file) }))]) {
      const out = await libtv.upload(item.name, item.file, { libtvProject: ledger.libtvProject });
      uploaded.push({ name: item.name, node: nodeKeyFromOutput(out?.stdout) });
    }
  }
  await log(root, { event: 'mosaic', block, range, clip: rel(root, clip), stills: stills.length, uploaded: uploaded.length });
  return { kind: 'film_mosaic', block, clip: rel(root, clip), stills, uploaded,
    route: [
      `1. 传马赛克视频：${upload ? '已传（见 uploaded）' : `libtv upload 马赛克${block}px-${range} -f ${rel(root, clip)}`}；传不上再试更大的块（--block 32），不要换细的`,
      '2. 在画布上对这个视频节点提深度（深度只管动作、机位、切点）',
      '3. 视频节点绑：深度 + 关键帧（马赛克截帧只当姿势取景参考，提示词写明成品清晰、不带马赛克）+ 原声；关键帧多了用 film kf-pick 均匀挑',
      '4. 照常 film show → review → approve；付费提交仍按节点授权'
    ] };
}
