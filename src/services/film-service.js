import { listProjectDirs } from './film-book-service.js';
import { appendFile, copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { readJson, writeJsonAtomic } from '../storage/json-store.js';
import { withProjectLock } from '../storage/project-lock.js';
import { runProcess } from '../adapters/process-runner.js';
import { preflightLibTvNode } from '../domain/libtv-node-preflight.js';
import { assetGateFindings, withFindings, ASSET_ROLES } from '../domain/film-asset-gate.js';
import { boundVideoFindings, replicationMethodFindings, shotCountFindings, shotImageFindings, keyframeTime, meanColor, isSourceVideo } from '../domain/film-bind-gate.js';
import { residueFindings } from '../domain/replication-residue.js';
import { filesMediaKey, loadPitfalls, packageMediaKey } from './replication-pitfall-service.js';
import {
  FILM_KINDS, SEGMENT_STATUS, assertSegmentKey, nodePackage, packageFingerprint, batchFingerprint, batchCandidates,
  approvalProblem, submitGate, knownTaskIds, taskOutcome, statusTable, reworkProblem, submissionsUsed, autopilotProblem, batchOrderProblem, segmentTakes, filmWideProblem, minSecondsFor
} from '../domain/film-ledger.js';
import { runFilmCompare, writeStrip } from './film-compare-service.js';
import { audioFindings, audioHints, listenSpans, listenMarkdown } from '../domain/film-listen.js';
import { fileURLToPath } from 'node:url';
import { validateCard, decideCard, cardMarkdown } from '../domain/film-card.js';
import { compareWords, wordsMarkdown, WORDS_LABEL } from '../domain/film-words.js';
import * as ffmpegMedia from '../adapters/ffmpeg-media.js';
import { sha256File } from './video-source-diff-service.js';
import { detectShots } from '../domain/film-compare.js';
import { buildShotMap, parseWindows, windowFacts, shotPromptFindings, performanceFindings, judgeKeyframes, compareBackgroundMotion, shotMapMarkdown, CAMERA_LABEL } from '../domain/film-shots.js';

// The thin main path for a story/remake film.  Every step leaves a record in
// <project>/film/: ledger.json (current state), log.jsonl (append-only events),
// readbacks, generation packages, downloads and checks.  LibTV is reached only
// through the official CLI.  Nothing here decides quality or grants payment:
// approvals quote the user, and each approval allows exactly one submit.

const LEDGER = 'film/ledger.json';
const LOG = 'film/log.jsonl';
const CARD = '项目卡.md';
const ASSETS = 'film/assets.json';
const CARD_START = '<!-- film:status:start（自动生成，不要手改）-->';
const CARD_END = '<!-- film:status:end -->';

/** Official-CLI LibTV access used by this path (injectable for tests). */
export function libtvCli({ cwd, runner = runProcess } = {}) {
  const call = async (args, { json = true } = {}) => {
    const result = await runner('libtv', args, { cwd });
    if (result.code !== 0) {
      const tail = String(result.stderr || result.stdout || '').trim().slice(-400);
      throw new Error(`libtv ${args[0]} exited ${result.code}${tail ? `: ${tail}` : ''}`);
    }
    if (!json) return { stdout: String(result.stdout ?? '').trim() };
    try { return JSON.parse(result.stdout); } catch { throw new Error(`libtv ${args[0]} did not print JSON`); }
  };
  const project = p => (p ? ['-p', p] : []);
  return {
    readNode: async (node, libtvProject) => {
      const result = await call(['node', node, ...project(libtvProject)]);
      // A name/id that does not resolve prints a match list instead of the node.
      if (!result?.data && Array.isArray(result?.matches)) {
        if (!result.matches.length) throw new Error(`节点 ${node} 不在${libtvProject ? `画布 ${libtvProject}` : '当前默认画布'}里：检查节点 id，或在 film start 时用 --libtv-project 指定画布`);
        throw new Error(`节点名 ${node} 匹配到 ${result.matches.length} 个节点：请改用节点 id`);
      }
      return result;
    },
    runNode: (node, libtvProject) => call(['node', node, ...project(libtvProject), '--run']),
    // `libtv download` prints plain text; success is its exit code plus the file it writes (checked by the caller).
    download: (node, outDir, { libtvProject, watermark }) => call(['download', '-n', node, ...project(libtvProject), '-o', outDir, '--watermark', String(watermark)], { json: false }),
    // Image keyframe node (free image generation, no video payment involved).  Output may be
    // JSON lines, so the caller pulls the nodeKey out of the raw text.
    createImageNode: (name, { refs = [], prompt, model, settings, libtvProject }) => call(['node', 'create', name, ...project(libtvProject), '-t', 'image',
      ...refs.flatMap(r => ['--left', r]), '-s', 'modeType=image2image', '-s', `model=${model}`, '-s', `settings=${JSON.stringify(settings)}`,
      '--prompt', prompt, '--run'], { json: false }),
    videoColor: measureVideoColor,
    upload: (name, file, { libtvProject } = {}) => call(['upload', name, ...project(libtvProject), '-f', file], { json: false })
  };
}

/** Colour of up to 12 one-per-second thumbnails of a local file or the node's own media address. */
export async function measureVideoColor(path, media = ffmpegMedia) {
  return meanColor((await media.decodeFrames(path, { width: 32, height: 56, pixelFormat: 'rgb24', fps: 1, limit: 12 })).frames);
}

const now = () => new Date().toISOString();
const rel = (root, path) => relative(root, path).split('\\').join('/');

export async function loadLedger(root) {
  try { return await readJson(join(root, LEDGER)); }
  catch (error) { if (error.code === 'ENOENT') throw new Error(`no film ledger in ${root}: run film start first`); throw error; }
}

export async function log(root, event) {
  await mkdir(join(root, 'film'), { recursive: true });
  await appendFile(join(root, LOG), `${JSON.stringify({ at: now(), ...event })}\n`);
}

/** Keep the 段落进度 block of 项目卡.md in step with the ledger (only text between the markers is touched). */
async function syncCard(root, ledger) {
  const path = join(root, CARD);
  const block = `${CARD_START}\n## 段落进度（film 账本）\n\n${statusTable(ledger)}\n\n更新：${now()}\n${CARD_END}`;
  let text = existsSync(path) ? await readFile(path, 'utf8') : '';
  const start = text.indexOf(CARD_START); const end = text.indexOf(CARD_END);
  if (start !== -1 && end > start) text = `${text.slice(0, start)}${block}${text.slice(end + CARD_END.length)}`;
  else text = `${text.replace(/\s*$/, '')}${text ? '\n\n' : ''}${block}\n`;
  await writeFile(path, text);
}

export async function save(root, ledger) {
  ledger.updatedAt = now();
  await writeJsonAtomic(join(root, LEDGER), ledger);
  await syncCard(root, ledger);
}

function segmentOf(ledger, key) {
  const seg = ledger.segments[assertSegmentKey(key)];
  if (!seg) throw new Error(`no segment ${key}; known: ${ledger.order.join(', ') || 'none'}`);
  return seg;
}

async function readCurrent(root, ledger, seg, libtv, label) {
  const readback = await libtv.readNode(seg.node, ledger.libtvProject);
  const dir = join(root, 'film', 'readbacks');
  await mkdir(dir, { recursive: true });
  const file = join(dir, `${seg.key}-${label}-${Date.now()}.json`);
  await writeFile(file, `${JSON.stringify(readback, null, 2)}\n`);
  const pkg = nodePackage(readback);
  let preflight = preflightLibTvNode(readback);
  const params = (readback?.data ?? readback)?.params ?? {};
  const manifest = await loadAssets(root);
  if (ledger.assetGate) preflight = withFindings(preflight, assetGateFindings(params.imageList, manifest));
  if (shotGateOn(ledger)) preflight = withFindings(preflight, await shotGateFindings(root, ledger, seg.key, String(params.prompt ?? '')));
  // Only before a generation: reading a finished task back must not wait on media downloads.
  if (shotGateOn(ledger) && ['show', 'presubmit'].includes(label)) {
    const videos = await Promise.all((params.videoList ?? []).map(async v => ({
      label: `${v.nodeId ?? '?'} ${v.label ?? ''}`.trim(), ...(manifest.ownClips?.[v.nodeId] ? { own: true } : await colorOf(libtv.videoColor ?? measureVideoColor, v.url))
    })));
    const times = (params.imageList ?? []).map(i => keyframeTime(manifest.assets[i.nodeId]));
    preflight = withFindings(preflight, await bindFindings(root, ledger, seg.key, { videos, times }));
    preflight = withFindings(preflight, residueFindings(ledger.residue?.[seg.key], packageMediaKey(pkg), await loadPitfalls(), seg.key));
  }
  if (isReplication(ledger) && ['show', 'presubmit'].includes(label)) {
    preflight = withFindings(preflight, replicationMethodFindings({
      videos: (params.videoList ?? []).filter(v => !manifest.ownClips?.[v.nodeId]).length,
      storyboards: (params.imageList ?? []).filter(i => keyframeTime(manifest.assets[i.nodeId]) !== null).length
    }));
  }
  return { readback, pkg, fingerprint: packageFingerprint(pkg), preflight, file: rel(root, file) };
}

/** A/B/C are replications; shotGate:false is the A-kind opt-out for ledgers without source gates. */
function isReplication(ledger) {
  return ['A', 'B', 'C'].includes(ledger.filmKind) && ledger.shotGate !== false;
}

/** A replication may give every segment its one redo (user 2026-12-22 “放宽上限”); originals keep 0–5. */
function checkExtra(ledger, extra, planned) {
  const max = ledger.filmKind === 'D' ? 5 : Math.max(5, planned);
  if (!Number.isInteger(extra) || extra < 0 || extra > max) throw new Error(`--extra must be a whole number from 0 to ${max}`);
}

export async function loadAssets(root) {
  return existsSync(join(root, ASSETS)) ? readJson(join(root, ASSETS)) : { kind: 'film_assets_v1', assets: {} };
}

async function colorOf(measure, path) {
  try { return { color: await measure(path) }; } catch (e) { return { color: null, error: String(e.message).slice(0, 120) }; }
}

/** 默认绑糊脸原片、一段 1–3 个镜头；没绑原片（深度、分镜路线）逐镜要图。镜头地图缺失由镜头地图门报，这里不重复。 */
async function bindFindings(root, ledger, key, { videos, times }) {
  const findings = boundVideoFindings(videos, ledger.sourceRejected?.[key] ?? ledger.depthRoute?.[key] ?? null, { storyboards: times.filter(t => t !== null).length });
  const window = ledger.shotMap?.windows?.[key];
  if (!window) return findings;
  const { shots } = await readJson(join(root, ledger.shotMap.file));
  const sourceBound = videos.some(isSourceVideo);
  return [...findings, ...shotCountFindings({ sourceBound, shots, window }), ...shotImageFindings({ sourceBound, shots, window, times: times.filter(t => t !== null), untimed: times.filter(t => t === null).length, skips: ledger.shotSkips })];
}

/**
 * The same two checks for a package that does not go through LibTV (小云雀): local files in, findings out.
 * Nothing is submitted or approved here.
 */
export async function filmBindCheck(root, { segment, images = [], videos = [], audios = [] }, { videoColor = measureVideoColor, pits } = {}) {
  const key = assertSegmentKey(segment);
  const ledger = await loadLedger(root);
  if (ledger.filmKind === 'D') return { kind: 'film_bindcheck', segment: key, pass: true, findings: [], note: '只查复刻（A、B、C 类）' };
  if (ledger.filmKind !== 'A') {
    const registeredB = new Map(Object.values((await loadAssets(root)).assets).map(a => [resolve(root, a.file), a]));
    for (const f of [...images, ...videos]) if (!existsSync(resolve(root, f))) throw new Error(`file not found: ${f}`);
    const findingsB = replicationMethodFindings({ videos: videos.length, storyboards: images.filter(f => keyframeTime(registeredB.get(resolve(root, f)) ?? { file: f }) !== null).length });
    return { kind: 'film_bindcheck', segment: key, pass: !findingsB.length, findings: findingsB };
  }
  const findings = ledger.shotMap?.windows?.[key] ? [] : [{ level: 'BLOCK', code: 'shot_window_missing', message: `镜头地图里没有 ${key} 对应原片哪几秒：重跑 film shots，--segments 里加上 ${key}:<起>-<止>` }];
  const manifest = await loadAssets(root);
  const abs = f => resolve(root, f);
  for (const f of [...images, ...videos, ...audios]) if (!existsSync(abs(f))) throw new Error(`file not found: ${f}`);
  const registered = new Map(Object.values(manifest.assets).map(a => [abs(a.file), a]));
  const ownShas = new Set(Object.values(manifest.ownClips ?? {}).map(c => c.sha256));
  const bound = await Promise.all(videos.map(async f => ({ label: f, ...(ownShas.has(await sha256File(abs(f))) ? { own: true } : await colorOf(videoColor, abs(f))) })));
  findings.push(...await bindFindings(root, ledger, key, { videos: bound, times: images.map(f => keyframeTime(registered.get(abs(f)) ?? { file: f })) }));
  if (shotGateOn(ledger)) findings.push(...residueFindings(ledger.residue?.[key], await filesMediaKey({ images: images.map(abs), videos: videos.map(abs), audios: audios.map(abs) }), pits ?? await loadPitfalls(), key));
  const pass = !findings.some(f => f.level === 'BLOCK');
  await log(root, { event: 'bindcheck', segment: key, pass, blocks: findings.filter(f => f.level === 'BLOCK').map(f => f.code) });
  return { kind: 'film_bindcheck', segment: key, pass, findings };
}

/** 这条 A 类片换不换人。写进账本，提交前的检查按它判断。 */
export async function filmSwap(root, { person, statement }) {
  if (!['yes', 'no'].includes(person)) throw new Error('--person must be yes or no');
  if (typeof statement !== 'string' || !statement.trim()) throw new Error('--statement 必填：写用户需求原话');
  return withProjectLock(root, async () => {
    const ledger = await loadLedger(root);
    if (ledger.filmKind !== 'A') throw new Error('film swap 只用于 A 类原片三换');
    ledger.swapPerson = person === 'yes';
    ledger.swapPersonStatement = { statement: statement.trim(), at: now() };
    await save(root, ledger);
    await log(root, { event: 'swap', person, statement: statement.trim() });
    return { kind: 'film_swap', swapPerson: ledger.swapPerson, next: '默认绑糊脸原片（换人也绑），一段 1–3 个镜头；人或房间照抄原片、或过不了审核，换深度 + 分镜' };
  });
}

/** 这一段原片过不了审核（LibTV 拒收或生成被拦）：记下原始报错，交包时写明。深度、分镜路线不靠这条记录放行。 */
export async function filmSourceRejected(root, { segment, note }) {
  const key = assertSegmentKey(segment);
  if (typeof note !== 'string' || note.trim().length < 6) throw new Error('--note 必填：写 LibTV 在哪一步拒的、原始报错');
  return withProjectLock(root, async () => {
    const ledger = await loadLedger(root);
    if (ledger.filmKind !== 'A') throw new Error('film source-rejected 只用于 A 类复刻');
    const entry = { note: note.trim(), at: now() };
    ledger.sourceRejected = { ...(ledger.sourceRejected ?? {}), [key]: entry };
    await save(root, ledger);
    await log(root, { event: 'source_rejected', segment: key, ...entry });
    return { kind: 'film_source_rejected', segment: key, ...entry, next: '不绑原片的段：深度视频或关键帧 + 原声，每个镜头配一张图' };
  });
}

/** 用户自己点名走深度路线（不是平台拒收）：引用原话留底。2026-12-24 起深度路线不靠这条记录放行。 */
export async function filmDepthRoute(root, { segment, statement }) {
  const key = assertSegmentKey(segment);
  if (typeof statement !== 'string' || statement.trim().length < 4) throw new Error('--statement 必填：引用用户点名深度路线的原话');
  return withProjectLock(root, async () => {
    const ledger = await loadLedger(root);
    if (ledger.filmKind !== 'A') throw new Error('film depth-route 只用于 A 类复刻');
    const entry = { userRoute: statement.trim(), at: now() };
    ledger.depthRoute = { ...(ledger.depthRoute ?? {}), [key]: entry };
    await save(root, ledger);
    await log(root, { event: 'depth_route', segment: key, ...entry });
    return { kind: 'film_depth_route', segment: key, ...entry };
  });
}

/** 某一镜确实不需要画面图（例：空镜、原片直接保留）：写明原因，重测镜头地图后切点变了就自动失效。 */
export async function filmShotSkip(root, { shot, note }) {
  if (typeof note !== 'string' || note.trim().length < 6) throw new Error('--note 必填：写清这一镜为什么不需要图');
  return withProjectLock(root, async () => {
    const ledger = await loadLedger(root);
    if (!ledger.shotMap) throw new Error('先 film shots 出原片镜头地图');
    const { shots } = await readJson(join(root, ledger.shotMap.file));
    const s = shots.find(x => x.index === shot);
    if (!s) throw new Error(`镜头地图里没有第 ${shot} 镜（共 ${shots.length} 镜）`);
    const entry = { start: s.start, end: s.end, note: note.trim(), at: now() };
    ledger.shotSkips = [...(ledger.shotSkips ?? []).filter(k => k.start !== s.start || k.end !== s.end), entry];
    await save(root, ledger);
    await log(root, { event: 'shot_skip', shot, ...entry });
    return { kind: 'film_shot_skip', shot, ...entry };
  });
}

/** 我们自己生成的片子（例：上一段成片当嘴型参考）允许绑进换人片：只收项目成片目录里的文件。 */
export async function filmOwnClip(root, { node, file, note }) {
  if (node !== undefined && !/^v-/.test(node)) throw new Error('--node must be a video node id (v-...)');
  if (typeof note !== 'string' || !note.trim()) throw new Error('--note 必填：写这是哪一段成片、拿来做什么');
  const abs = resolve(root, file);
  if (!existsSync(abs)) throw new Error(`file not found: ${file}`);
  if (!/^(film\/outputs|xyq|work\/final)\//.test(rel(root, abs))) throw new Error('只收本项目 film/outputs/、xyq/、work/final/ 里的成片；原片切段不能登记成自己的片子');
  return withProjectLock(root, async () => {
    const manifest = await loadAssets(root);
    const entry = { file: rel(root, abs), sha256: await sha256File(abs), note: note.trim(), at: now() };
    manifest.ownClips = { ...(manifest.ownClips ?? {}), [node ?? entry.sha256]: entry }; // 小云雀 files have no node
    await mkdir(join(root, 'film'), { recursive: true });
    await writeJsonAtomic(join(root, ASSETS), manifest);
    await log(root, { event: 'own_clip', node: node ?? null, file: entry.file });
    return { kind: 'film_own_clip', node: node ?? null, ...entry };
  });
}

// 镜头地图门（生产经验第 36 条）：A 类原片三换，原片固定就固定、原片切才切、逐句表演写透。
export function shotGateOn(ledger) {
  return ledger.filmKind === 'A' && ledger.shotGate !== false;
}

async function shotGateFindings(root, ledger, key, prompt) {
  const map = ledger.shotMap;
  if (!map) return [{ level: 'BLOCK', code: 'shot_map_missing', message: 'A 类复刻先出原片镜头地图：film shots --source <原片> --segments "S1:0-12.9,S2:12.9-22.2"（哪里硬切、固定还是运镜、是不是同一机位）' }];
  const window = map.windows?.[key];
  if (!window) return [{ level: 'BLOCK', code: 'shot_window_missing', message: `镜头地图里没有 ${key} 对应原片哪几秒：重跑 film shots，--segments 里加上 ${key}:<起>-<止>` }];
  const shotMap = await readJson(join(root, map.file));
  const transcript = map.transcript ? await readJson(join(root, map.transcript)) : null;
  const facts = windowFacts(shotMap, window, transcript);
  const findings = [...shotPromptFindings(prompt, facts), ...performanceFindings(prompt, facts)];
  const kf = ledger.keyframes?.[key];
  if (!kf) findings.push({ level: 'WARN', code: 'keyframes_unchecked', message: `${key} 的关键帧还没量背景：film bg --segment ${key} --images <同机位关键帧，第一张是底图> …` });
  else if (kf.decision !== 'pass') findings.push(keyframeGateFinding(key, kf));
  return findings;
}

/**
 * 关键帧背景没过时的拦截。用户看图放行（film bg --user-pass）只对“量不出来”的近景生效：
 * 量出来缩放/位移超标的照样拦；放行记着用户原话，图一改（重跑 film bg）就作废。
 */
export function keyframeGateFinding(key, kf) {
  if (kf.userPass) return { level: 'WARN', code: 'keyframes_user_pass', message: `${key} 的关键帧背景系统量不出来（近景露出房间太少），用户看图放行：“${kf.userPass.statement}”` };
  return { level: 'BLOCK', code: 'keyframes_bg_fail', message: `${key} 的关键帧背景对不上（${kf.rows.filter(r => !r.ok).map(r => `${r.name}：${r.problem}`).join('；')}）：在第一张关键帧上只改人物姿势重做，再 film bg；若只是近景量不出来，给用户看图，用户明说放行再 film bg --user-pass --statement "<原话>"` };
}

/** 用户看图放行：只限上一次 film bg 的失败全是“特征点太少、量不出来”，且图没改过。 */
export async function filmBgUserPass(root, { segment, statement }) {
  const key = assertSegmentKey(segment);
  if (!statement?.trim()) throw new Error('--statement 必填：写用户放行的原话');
  return withProjectLock(root, async () => {
    const ledger = await loadLedger(root);
    const kf = ledger.keyframes?.[key];
    if (!kf) throw new Error(`${key} 还没量过关键帧背景：先 film bg --segment ${key} --images <底图> <关键帧>`);
    if (kf.decision === 'pass') throw new Error(`${key} 关键帧背景已经通过，不需要放行`);
    const bad = kf.rows.filter(r => !r.ok);
    if (!bad.every(r => r.unmeasured)) throw new Error(`${key} 有量出来就对不上的关键帧（${bad.filter(r => !r.unmeasured).map(r => `${r.name}：${r.problem}`).join('；')}），不能人工放行，要重做`);
    for (const f of kf.files ?? []) {
      if (!existsSync(join(root, f.file)) || await sha256File(join(root, f.file)) !== f.sha256) throw new Error(`${f.file} 在量背景之后改过：重跑 film bg 再放行`);
    }
    kf.userPass = { statement: statement.trim(), at: now() };
    await save(root, ledger);
    await log(root, { event: 'bg_keyframes_user_pass', segment: key, statement: kf.userPass.statement });
    return { kind: 'film_bg_user_pass', segment: key, statement: kf.userPass.statement, files: (kf.files ?? []).map(f => f.file), next: `film show --segment ${key}` };
  });
}


function packageMarkdown(seg, pkg, fingerprint, preflight) {
  const mediaLines = (title, list) => list.length ? [`**${title}**`, ...list.map((m, i) => `${i + 1}. ${m.label || '(无标签)'} — ${m.nodeId ?? ''}${m.width ? ` ${m.width}×${m.height}` : ''}${m.durationSec ? ` ${m.durationSec}s` : ''}\n   ${m.url ?? ''}`), ''] : [];
  return [
    `# 生成包：${seg.key}（节点 ${seg.node}）`, '',
    `- 指纹：\`${fingerprint}\``,
    `- 模型：${pkg.model}　模式：${pkg.modeType}　生成次数：${pkg.count ?? '?'}`,
    `- 时长：${pkg.settings.duration ?? '?'} 秒　画幅：${pkg.settings.ratio ?? '?'}　分辨率：${pkg.settings.resolution ?? '?'}　声音：${pkg.settings.enableSound ?? '?'}　提示词扩写：${pkg.settings.extendPrompt ?? '?'}`,
    `- 平台体检：${preflight.pass ? '通过' : `有 ${preflight.blocks} 个 BLOCK`}${preflight.warnings ? `，${preflight.warnings} 个提醒` : ''}`,
    ...preflight.findings.map(f => `  - ${f.level} ${f.code}：${f.message}${f.ref ? `（${f.ref}）` : ''}`),
    '', '## 绑定素材', '',
    ...mediaLines('图片', pkg.images), ...mediaLines('视频', pkg.videos), ...mediaLines('音频', pkg.audios),
    '## 完整提示词', '', '```text', pkg.prompt, '```', '',
    '> 以上是将要提交的全部内容。用户看完明确同意后，用 film approve 记下原话；授权只对这个指纹有效、只能提交一次。'
  ].join('\n');
}

export async function filmStart(root, { title, kind, libtvProject, watermark = false, assetGate = false, shotGate = true }) {
  if (!Object.hasOwn(FILM_KINDS, kind)) throw new Error(`--kind must be one of ${Object.keys(FILM_KINDS).join(', ')}`);
  if (typeof title !== 'string' || !title.trim()) throw new Error('--title is required');
  await mkdir(root, { recursive: true });
  return withProjectLock(root, async () => {
    if (existsSync(join(root, LEDGER))) throw new Error('film ledger already exists in this project');
    const ledger = { kind: 'film_ledger_v1', title: title.trim(), filmKind: kind, filmKindLabel: FILM_KINDS[kind], libtvProject: libtvProject ?? null, watermark: Boolean(watermark), assetGate: Boolean(assetGate), ...(kind === 'A' ? { shotGate: Boolean(shotGate) } : {}), createdAt: now(), order: [], segments: {}, checks: [] };
    const cardPath = join(root, CARD);
    if (!existsSync(cardPath)) {
      await writeFile(cardPath, [
        `# 项目卡：${ledger.title}`, '',
        `> 类型：${kind} ${FILM_KINDS[kind]}。本卡不超过两页；用户每次纠正当场写进第 4 节。`, '',
        '## 1. 照抄程度', '', '（默认 1:1 照原片；改编须用户明说）', '',
        '## 2. 原片对照', '', '| 秒 | 镜头 | 台词 | 谁在想什么 |', '|---|---|---|---|', '',
        '## 3. 人物与状态', '', '| 人物 | 状态 | 图 | 节点 |', '|---|---|---|---|', '',
        '## 4. 已定决定与用户原话', '', '', ''
      ].join('\n'));
    }
    await save(root, ledger);
    await log(root, { event: 'start', title: ledger.title, kind });
    return { kind: 'film_start', project: root, ledger: LEDGER, card: CARD, next: 'film show --segment <段名> --node <LibTV 视频节点>' };
  });
}

/** Read the node back, run the platform check, write the full package for the user to see. */
export async function filmShow(root, { segment, node }, libtv = libtvCli({ cwd: process.cwd() })) {
  const key = assertSegmentKey(segment);
  const ledger = await loadLedger(root);
  const existing = ledger.segments[key];
  if (existing && ['submitting', 'submit_unknown', 'submitted'].includes(existing.status)) throw new Error(`segment ${key} is ${SEGMENT_STATUS[existing.status]}; finish it before showing a new package`);
  const nodeId = node ?? existing?.node;
  if (!nodeId) throw new Error('--node is required the first time a segment is shown');
  const draft = { key, node: nodeId };
  const current = await readCurrent(root, ledger, draft, libtv, 'show');
  if (current.pkg.taskInfo?.taskId && !knownTaskIds(existing).includes(current.pkg.taskInfo.taskId)) {
    throw new Error(`节点 ${nodeId} 已经生成过（任务 ${current.pkg.taskInfo.taskId}）：要新生成就换一个没生成过的节点；要把这次已有结果记进账本，用 film adopt`);
  }
  const pkgDir = join(root, 'film', 'packages');
  await mkdir(pkgDir, { recursive: true });
  const pkgFile = join(pkgDir, `${key}-${current.fingerprint.slice(0, 12)}.md`);
  await writeFile(pkgFile, `${packageMarkdown(draft, current.pkg, current.fingerprint, current.preflight)}\n`);
  return withProjectLock(root, async () => {
    const fresh = await loadLedger(root);
    const prior = fresh.segments[key];
    if (!prior) fresh.order.push(key);
    const history = prior ? [...(prior.history ?? []), { status: prior.status, fingerprint: prior.fingerprint, node: prior.node, model: prior.model ?? null, taskId: prior.taskId ?? null, output: prior.output ?? null, verdict: prior.verdict ?? null, closedAt: now() }] : [];
    // A review stays valid only while the package is byte-for-byte the one reviewed.
    const keptReview = prior?.review?.fingerprint === current.fingerprint ? prior.review : undefined;
    fresh.segments[key] = {
      key, node: nodeId, status: 'shown', fingerprint: current.fingerprint,
      model: current.pkg.model, duration: current.pkg.settings.duration,
      preflight: { pass: current.preflight.pass, blocks: current.preflight.blocks, warnings: current.preflight.warnings },
      readback: current.file, package: rel(root, pkgFile), shownAt: now(), history,
      ...(keptReview ? { review: keptReview } : {})
    };
    await save(root, fresh);
    await log(root, { event: 'show', segment: key, node: nodeId, fingerprint: current.fingerprint, preflightPass: current.preflight.pass });
    return {
      kind: 'film_show', segment: key, node: nodeId, fingerprint: current.fingerprint,
      preflight: current.preflight, package: rel(root, pkgFile),
      reviewStillValid: Boolean(keptReview),
      next: !current.preflight.pass ? '先修节点（BLOCK），再 film show'
        : keptReview ? '审查仍有效：把 package 文件内容展示给用户，用户明确同意后 film approve'
          : '先对 package 里的提示词做一轮零上下文对抗式审查，film review 记下结论；通过后展示给用户，用户明确同意再 film approve'
    };
  });
}

/**
 * Bring a segment that was already generated outside this path (canvas click or
 * direct CLI) into the ledger.  It records what the node shows; it never claims
 * an authorization that the ledger did not see.
 */
export async function filmAdopt(root, { segment, node, note }, libtv = libtvCli({ cwd: process.cwd() })) {
  const key = assertSegmentKey(segment);
  if (typeof note !== 'string' || !note.trim()) throw new Error('--note must say how this segment was generated (e.g. "11-17 经官方 CLI 直接提交，用户授权原话：…")');
  const ledger = await loadLedger(root);
  if (ledger.segments[key] && !['rejected', 'generation_failed'].includes(ledger.segments[key].status)) throw new Error(`segment ${key} already in the ledger (${SEGMENT_STATUS[ledger.segments[key].status]})`);
  const current = await readCurrent(root, ledger, { key, node }, libtv, 'adopt');
  const taskId = current.pkg.taskInfo?.taskId;
  if (!taskId) throw new Error(`节点 ${node} 还没有任务：没生成过的节点用 film show`);
  const outcome = taskOutcome(current.pkg.taskInfo, current.pkg.outputs);
  const status = outcome === 'failed' ? 'generation_failed' : outcome === 'done' ? 'ready_to_fetch' : 'submitted';
  return withProjectLock(root, async () => {
    const fresh = await loadLedger(root);
    const prior = fresh.segments[key];
    if (!prior) fresh.order.push(key);
    fresh.segments[key] = {
      key, node, status, taskId, fingerprint: current.fingerprint, model: current.pkg.model, duration: current.pkg.settings.duration,
      preflight: { pass: current.preflight.pass, blocks: current.preflight.blocks, warnings: current.preflight.warnings },
      readback: current.file, adopted: { note: note.trim(), at: now() },
      history: prior ? [...(prior.history ?? []), { status: prior.status, fingerprint: prior.fingerprint, node: prior.node, model: prior.model ?? null, taskId: prior.taskId ?? null, output: prior.output ?? null, verdict: prior.verdict ?? null, closedAt: now() }] : []
    };
    await save(root, fresh);
    await log(root, { event: 'adopt', segment: key, node, taskId, status, note: note.trim() });
    return { kind: 'film_adopt', segment: key, node, taskId, status, statusLabel: SEGMENT_STATUS[status], next: status === 'ready_to_fetch' ? 'film fetch 下载到项目里' : '' };
  });
}

/**
 * Record the adversarial review of the currently shown package (P15 §4.1: every
 * node, after every prompt change).  The review text is copied into the project
 * and bound to the package fingerprint, so any later change voids it.
 */
export async function filmReview(root, { segment, verdict, file, reviewer }) {
  if (!['pass', 'fail'].includes(verdict)) throw new Error('--verdict must be pass or fail');
  if (typeof reviewer !== 'string' || !reviewer.trim()) throw new Error('--reviewer must say who reviewed (e.g. "零上下文子代理")');
  const source = resolve(file ?? '');
  if (!file || !existsSync(source)) throw new Error(`--file must point to the written review: ${file}`);
  const text = await readFile(source, 'utf8');
  if (text.trim().length < 20) throw new Error('review file is too short to be a review');
  return withProjectLock(root, async () => {
    const ledger = await loadLedger(root);
    const seg = segmentOf(ledger, segment);
    if (seg.status !== 'shown') throw new Error(`segment ${seg.key} is ${SEGMENT_STATUS[seg.status]}; review the package right after film show`);
    const dir = join(root, 'film', 'reviews');
    await mkdir(dir, { recursive: true });
    const target = join(dir, `${seg.key}-${seg.fingerprint.slice(0, 12)}-${Date.now()}.md`);
    await writeFile(target, text);
    seg.review = { fingerprint: seg.fingerprint, verdict, reviewer: reviewer.trim(), file: rel(root, target), sha256: await sha256File(target), at: now() };
    await save(root, ledger);
    await log(root, { event: 'review', segment: seg.key, fingerprint: seg.fingerprint, verdict, reviewer: reviewer.trim(), file: rel(root, target) });
    return { kind: 'film_review', segment: seg.key, verdict, file: rel(root, target),
      next: verdict === 'pass' ? '把生成包展示给用户，用户明确同意后 film approve' : '按审查意见改节点，再 film show、film review' };
  });
}

/**
 * The user's standing allowance for this film: total paid submits may reach
 * segment count + extra, and each segment may be redone once without asking.
 * Set once; it cannot be raised afterwards.
 */
export async function filmBudget(root, { extra, statement, segments }) {
  if (typeof statement !== 'string' || !statement.trim()) throw new Error('--statement must quote what the user said');
  if (segments !== undefined && (!Number.isInteger(segments) || segments < 1 || segments > 20)) throw new Error('--segments must be a whole number from 1 to 20');
  return withProjectLock(root, async () => {
    const ledger = await loadLedger(root);
    if (ledger.reworkBudget) throw new Error(`这条片已经设过返修额度（最多 ${ledger.reworkBudget.maxSubmissions} 次），不能再改`);
    // Segments are written in story order, so later ones may not exist yet: the planned count can be declared, never below what is already shown.
    const planned = segments ?? ledger.order.length;
    if (!planned) throw new Error('还没有段落：先 film show 第一段，或用 --segments 写明整条片计划几段');
    if (planned < ledger.order.length) throw new Error(`--segments 不能少于账本里已有的 ${ledger.order.length} 段`);
    checkExtra(ledger, extra, planned);
    ledger.reworkBudget = { segments: planned, extra, maxSubmissions: planned + extra, statement: statement.trim(), at: now() };
    await save(root, ledger);
    await log(root, { event: 'budget', ...ledger.reworkBudget });
    return { kind: 'film_budget', ...ledger.reworkBudget, note: '每段最多自动返修 1 次；总提交数到上限就停，返修仍要先过对抗式审查' };
  });
}

/**
 * Simple replication on full autonomy: the user authorizes the whole film once at intake
 * (route, planned segments, submission cap), quoted.  Set once; cannot be raised later.
 */
export async function filmAutopilot(root, { segments, extra = segments, statement }) {
  if (typeof statement !== 'string' || !statement.trim()) throw new Error('--statement must quote the user handing this film over');
  if (!Number.isInteger(segments) || segments < 1 || segments > 20) throw new Error('--segments must be the planned segment count, 1 to 20');
  return withProjectLock(root, async () => {
    const ledger = await loadLedger(root);
    checkExtra(ledger, extra, segments);
    if (['B', 'D'].includes(ledger.filmKind)) throw new Error(`${ledger.filmKind} 类（${FILM_KINDS[ledger.filmKind]}）不算简单复刻，不能开全权：照旧逐节点或整条授权（batch-authorization.md）`);
    if (ledger.autopilot) throw new Error(`这条片已经开了全权（最多 ${ledger.autopilot.maxSubmissions} 次），不能再改`);
    if (segments < ledger.order.length) throw new Error(`--segments 不能少于账本里已有的 ${ledger.order.length} 段`);
    ledger.autopilot = { segments, extra, maxSubmissions: segments + extra, coversXyq: true, statement: statement.trim(), at: now() };
    await save(root, ledger);
    await log(root, { event: 'autopilot', ...ledger.autopilot });
    return { kind: 'film_autopilot', ...ledger.autopilot,
      note: `每段过审查、体检、不短于 ${minSecondsFor('S1', ledger.filmKind)} 秒后用 film approve --auto 自己授权，转小云雀的段用 xyq.mjs --film；每段最多返修 1 次；总数到上限、同段返修后还错就先空着做下一段，全部做完一起给用户看` };
  });
}

/** Record the user's explicit authorization, quoted, for exactly the shown fingerprint(s). */
export async function filmApprove(root, { segment, fingerprint, statement, rework = false, reason, auto = false }) {
  if (auto) {
    if (rework || segment === 'all') throw new Error('--auto 只能一段一段授权，不和 --rework 或 all 合用');
    return withProjectLock(root, async () => {
      const ledger = await loadLedger(root);
      const seg = segmentOf(ledger, segment);
      if (fingerprint && fingerprint !== seg.fingerprint) throw new Error(`${seg.key}：指纹不是刚展示的那一版（当前 ${seg.fingerprint.slice(0, 12)}）`);
      const problem = autopilotProblem(ledger, seg, reason);
      if (problem) throw new Error(`${seg.key}：${problem}`);
      const redo = (seg.history ?? []).some(h => h.taskId);
      const quoted = `简单复刻全权（用户原话：${ledger.autopilot.statement}）${redo ? `；返修原因：${reason.trim()}` : ''}`;
      Object.assign(seg, { status: 'approved', approval: { fingerprint: seg.fingerprint, statement: quoted, scope: redo ? 'autopilot_rework' : 'autopilot', at: now(), consumed: false } });
      await save(root, ledger);
      await log(root, { event: 'approve', scope: redo ? 'autopilot_rework' : 'autopilot', segments: [seg.key], fingerprints: [seg.fingerprint], statement: quoted });
      return { kind: 'film_approve', scope: redo ? 'autopilot_rework' : 'autopilot', approved: [seg.key], used: submissionsUsed(ledger), maxSubmissions: ledger.autopilot.maxSubmissions };
    });
  }
  if (!rework && (typeof statement !== 'string' || !statement.trim())) throw new Error('--statement must quote what the user said');
  if (typeof fingerprint !== 'string' || !fingerprint) throw new Error('--fingerprint is required');
  if (rework && segment === 'all') throw new Error('返修只能一段一段授权');
  return withProjectLock(root, async () => {
    const ledger = await loadLedger(root);
    if (rework) {
      const seg = segmentOf(ledger, segment);
      const problem = approvalProblem(seg, fingerprint, ledger.filmKind) ?? reworkProblem(ledger, seg, reason);
      if (problem) throw new Error(`${seg.key}：${problem}`);
      const quoted = `返修额度内自动返修（用户原话：${ledger.reworkBudget.statement}）；原因：${reason.trim()}`;
      Object.assign(seg, { status: 'approved', approval: { fingerprint: seg.fingerprint, statement: quoted, scope: 'rework', at: now(), consumed: false } });
      await save(root, ledger);
      await log(root, { event: 'approve', scope: 'rework', segments: [seg.key], fingerprints: [seg.fingerprint], statement: quoted });
      return { kind: 'film_approve', scope: 'rework', approved: [seg.key], used: submissionsUsed(ledger), maxSubmissions: ledger.reworkBudget.maxSubmissions, note: '这一段的返修机会已用掉；再不合格就停下问用户' };
    }
    let targets;
    if (segment === 'all') {
      targets = batchCandidates(ledger);
      if (!targets.length) throw new Error('no shown segments to approve');
      const expected = batchFingerprint(targets.map(s => s.fingerprint));
      if (fingerprint !== expected) throw new Error(`整条授权的指纹不对：当前这批（${targets.map(s => s.key).join('、')}）是 ${expected}；先 film status 看批次指纹`);
      for (const seg of targets) { const problem = approvalProblem(seg, seg.fingerprint, ledger.filmKind); if (problem) throw new Error(`${seg.key}：${problem}`); }
    } else {
      const seg = segmentOf(ledger, segment);
      const problem = approvalProblem(seg, fingerprint, ledger.filmKind);
      if (problem) throw new Error(`${seg.key}：${problem}`);
      targets = [seg];
    }
    const scope = segment === 'all' ? 'batch' : 'segment';
    for (const seg of targets) Object.assign(seg, { status: 'approved', approval: { fingerprint: seg.fingerprint, statement: statement.trim(), scope, at: now(), consumed: false } });
    await save(root, ledger);
    await log(root, { event: 'approve', scope, segments: targets.map(s => s.key), fingerprints: targets.map(s => s.fingerprint), statement: statement.trim() });
    return { kind: 'film_approve', scope, approved: targets.map(s => s.key), note: '每段只能提交一次；节点内容一变，授权作废' };
  });
}

/**
 * A paid submission made outside LibTV for this film (小云雀 via tools/three-swap/xyq.mjs).  Recorded in
 * the ledger before the call so it counts against the autopilot / rework cap like any other take; refused
 * once the cap is used up.  The user's quoted words are required: these takes are shown to the user first.
 */
export async function filmExternalSubmit(root, { tool, segment, statement, filmWide = false, fingerprint, reason }) {
  if (typeof tool !== 'string' || !tool.trim()) throw new Error('tool is required');
  if (!filmWide && (typeof statement !== 'string' || !statement.trim())) throw new Error('statement must quote the user approving this take');
  const key = assertSegmentKey(segment);
  return withProjectLock(root, async () => {
    const ledger = await loadLedger(root);
    const cap = ledger.autopilot?.maxSubmissions ?? ledger.reworkBudget?.maxSubmissions;
    const used = submissionsUsed(ledger);
    if (filmWide) {
      const problem = filmWideProblem(ledger, key, { fingerprint, reason });
      if (problem) throw new Error(problem);
      statement = `整条授权（用户原话：${(ledger.autopilot?.coversXyq ? ledger.autopilot : ledger.externalApproval).statement}）${reason?.trim() ? `；返修原因：${reason.trim()}` : ''}`;
    }
    // One redo per replication segment, LibTV and 小云雀 takes counted together; only a user-named extra-submit goes past it.
    if (cap !== undefined && ledger.filmKind !== 'D' && segmentTakes(ledger, key) >= 2 && !(ledger.extraGrants ?? []).some(g => g.segment === key)) {
      throw new Error(`${key} 已经返修过一次：先空着，接着做下一段，全部做完后一起给用户看`);
    }
    if (cap !== undefined && used >= cap) {
      const grants = (ledger.extraGrants ?? []).filter(g => g.segment === key);
      const spent = grants.length ? (ledger.externalSubmissions ?? []).filter(x => x.segment === key && !x.voided && x.at >= grants[0].at).length : 0;
      if (spent >= grants.length) throw new Error(`这条片的提交额度用完（最多 ${cap} 次，已用 ${used} 次，含小云雀）：停下问用户；用户点名追加后用 film extra-submit 记录`);
    }
    ledger.externalSubmissions = [...(ledger.externalSubmissions ?? []), { tool: tool.trim(), segment: key, statement: statement.trim(), ...(fingerprint ? { fingerprint } : {}), at: now() }];
    await save(root, ledger);
    await log(root, { event: 'external_submit', tool: tool.trim(), segment: key, statement: statement.trim() });
    return { kind: 'film_external_submit', segment: key, used: used + 1, ...(cap !== undefined ? { maxSubmissions: cap } : {}) };
  });
}

/** 小云雀整条授权：用户看过每一段的提交包后说一次，按每段指纹记下；每段首发 1 次 + 返修 1 次。新的授权整份替换旧的。 */
export async function filmExternalApprove(root, { items, statement }) {
  if (typeof statement !== 'string' || !statement.trim()) throw new Error('要引用用户同意整条提交的原话');
  const entries = Object.entries(items ?? {}).map(([k, fp]) => [assertSegmentKey(k), fp]);
  if (!entries.length || entries.some(([, fp]) => !/^[0-9a-f]{64}$/.test(fp ?? ''))) throw new Error('整条授权要列出每一段和它的指纹');
  return withProjectLock(root, async () => {
    const ledger = await loadLedger(root);
    if (ledger.externalApproval?.statement === statement.trim()) throw new Error('这句原话已经用过，不能重复授权');
    ledger.externalApproval = { statement: statement.trim(), items: Object.fromEntries(entries), at: now() };
    await save(root, ledger);
    await log(root, { event: 'external_approve', ...ledger.externalApproval });
    return { kind: 'film_external_approve', segments: entries.map(([k]) => k), maxSubmissions: entries.length * 2, note: '每段提交 1 次；自查不合格可返修 1 次；提示词、素材或时长一变，那一段要重新给用户看' };
  });
}

/** 额度用完后，用户点名给某几段各追加 1 次小云雀提交。原上限不变，必须引用用户原话。 */
export async function filmExtraSubmit(root, { segments, statement }) {
  if (typeof statement !== 'string' || !statement.trim()) throw new Error('--statement 必填：引用用户同意追加的原话');
  const keys = [...new Set((segments ?? []).map(assertSegmentKey))];
  if (!keys.length) throw new Error('--segments 必填：写明追加哪几段');
  return withProjectLock(root, async () => {
    const ledger = await loadLedger(root);
    const cap = ledger.autopilot?.maxSubmissions ?? ledger.reworkBudget?.maxSubmissions;
    if (cap === undefined || submissionsUsed(ledger) < cap) throw new Error('额度还没用完，不需要追加');
    if ((ledger.extraGrants ?? []).some(g => g.statement === statement.trim())) throw new Error('这句原话已经用过，不能重复追加');
    const at = now();
    ledger.extraGrants = [...(ledger.extraGrants ?? []), ...keys.map(segment => ({ segment, statement: statement.trim(), at }))];
    await save(root, ledger);
    await log(root, { event: 'extra_submit', segments: keys, statement: statement.trim() });
    return { kind: 'film_extra_submit', segments: keys, each: 1 };
  });
}

/**
 * An external attempt that never became a task (reference upload failed) gives its quota back.
 * All three must hold: the CLI itself said nothing was submitted, no run id came back, and the
 * caller checked the credit ledger. The entry stays in the ledger with the evidence.
 */
export async function filmExternalVoid(root, { segment, cliOutput, submitRecord, ledgerCheck, at }) {
  const key = assertSegmentKey(segment);
  if (!/未提交生成/.test(cliOutput ?? '')) throw new Error('命令行没有明确说“未提交生成”，不能作废');
  if (/"run_?id"\s*:\s*"[^"]+"/i.test(submitRecord ?? '')) throw new Error('已经拿到任务号，不能作废');
  if (typeof ledgerCheck !== 'string' || !ledgerCheck.trim()) throw new Error('要写明积分流水核对结果');
  return withProjectLock(root, async () => {
    const ledger = await loadLedger(root);
    const open = (ledger.externalSubmissions ?? []).filter(x => x.segment === key && !x.voided);
    const entry = at ? open.find(x => x.at === at) : open.at(-1);
    if (!entry) throw new Error(`${key} 没有可作废的提交记录`);
    entry.voided = { at: now(), reason: 'not_submitted', ledgerCheck: ledgerCheck.trim(), cliOutput: cliOutput.trim().slice(0, 2000) };
    await save(root, ledger);
    await log(root, { event: 'external_void', segment: key, submittedAt: entry.at, ledgerCheck: ledgerCheck.trim() });
    return { kind: 'film_external_void', segment: key, used: submissionsUsed(ledger) };
  });
}

/** One paid submit per approval, after a fresh readback matches the approved fingerprint. */
export async function filmSubmit(root, { segment }, libtv = libtvCli({ cwd: process.cwd() })) {
  const ledger = await loadLedger(root);
  const seg = segmentOf(ledger, segment);
  const order = seg.status === 'approved' ? batchOrderProblem(ledger, seg) : null;
  if (order) return { kind: 'film_submit', segment: seg.key, submitted: false, reason: order };
  const current = await readCurrent(root, ledger, seg, libtv, 'presubmit');
  const gate = submitGate(seg, { fingerprint: current.fingerprint, preflight: current.preflight, taskInfo: current.pkg.taskInfo });
  if (!gate.ok) {
    if (gate.existingTask && seg.status === 'approved') {
      await withProjectLock(root, async () => {
        const fresh = await loadLedger(root); const s = fresh.segments[seg.key];
        Object.assign(s, { status: 'submitted', taskId: gate.existingTask, approval: { ...s.approval, consumed: true, consumedBy: 'existing_task_found' } });
        await save(root, fresh);
      });
      await log(root, { event: 'submit_skipped_existing_task', segment: seg.key, taskId: gate.existingTask });
    }
    return { kind: 'film_submit', segment: seg.key, submitted: false, reason: gate.reason };
  }
  // Persist "submitting" and consume the approval before the paid call, so a crash can never lead to a second submit.
  await withProjectLock(root, async () => {
    const fresh = await loadLedger(root); const s = fresh.segments[seg.key];
    if (s.status !== 'approved' || s.approval?.consumed) throw new Error('approval changed while preparing the submit; nothing was sent');
    Object.assign(s, { status: 'submitting', approval: { ...s.approval, consumed: true, consumedAt: now() }, attempt: { at: now(), fingerprint: current.fingerprint, readback: current.file } });
    await save(root, fresh);
  });
  await log(root, { event: 'submit_start', segment: seg.key, node: seg.node, fingerprint: current.fingerprint });
  let result = null; let error = null;
  try { result = await libtv.runNode(seg.node, ledger.libtvProject); } catch (e) { error = e.message; }
  const data = result?.data ?? {};
  const taskId = result?.taskId ?? data.taskInfo?.taskId ?? null;
  const outputs = Array.isArray(data.url) ? data.url : (data.url ? [data.url] : []);
  const outcome = taskOutcome(data.taskInfo ?? (taskId ? { taskId, status: result?.status } : null), outputs);
  const status = !taskId ? 'submit_unknown' : outcome === 'failed' ? 'generation_failed' : outcome === 'done' ? 'ready_to_fetch' : 'submitted';
  await withProjectLock(root, async () => {
    const fresh = await loadLedger(root); const s = fresh.segments[seg.key];
    Object.assign(s, { status, taskId, attempt: { ...s.attempt, finishedAt: now(), error, taskStatus: data.taskInfo?.status ?? null } });
    await save(root, fresh);
  });
  await log(root, { event: 'submit_end', segment: seg.key, taskId, status, error });
  return {
    kind: 'film_submit', segment: seg.key, submitted: Boolean(taskId), taskId, status, statusLabel: SEGMENT_STATUS[status],
    note: taskId ? '' : '没拿到任务号：先 film reconcile --from-node 自动核对节点上的任务；核不上再去画布人工核实，用 --task-id 或 --not-created；不要重提', error
  };
}

// LibTV task ids start with the creation time in Beijing time to the minute: 20261125091903… = 2026-11-25 09:19.
// Replayed against all 23 manual reconciles of 2026-11-24/25: task time minus submit_start was −33…+15 s.
const TASK_WINDOW_MS = 2 * 60 * 1000;
export function taskCreatedAt(taskId) {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})\d+$/.exec(String(taskId ?? ''));
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 8, +m[5], +m[6]);
  return Number.isFinite(t) ? t : null;
}

/**
 * The submit lost its connection, so the ledger has no task id (submit_unknown).  Instead of a person
 * grepping `libtv node` and typing the id, read the node once and accept its task only when it is
 * provably this submit's: a task id that is new for the segment, created within two minutes of this
 * submit, on a node whose content still matches what was submitted.  Anything else is refused with the
 * reason, and the person checks the canvas and uses --task-id / --not-created as before.  An empty node
 * is never taken as "not created": the canvas write-back can fail while the task still runs (复刻#3 S3).
 */
// A submit whose process died (killed, timeout, app quit) leaves "submitting" with no finishedAt forever.
// After this long it is treated like submit_unknown, but only for --from-node, which proves the task is this submit's.
const STALE_SUBMIT_MS = 10 * 60 * 1000;
export function isStaleSubmitting(seg, nowMs = Date.now()) {
  if (seg?.status !== 'submitting' || seg.attempt?.finishedAt) return false;
  const at = Date.parse(seg.attempt?.at ?? '');
  return Number.isFinite(at) && nowMs - at > STALE_SUBMIT_MS;
}
const reconcilable = seg => seg.status === 'submit_unknown' || isStaleSubmitting(seg);

async function reconcileFromNode(root, ledger, seg, libtv) {
  if (!reconcilable(seg)) throw new Error(`segment ${seg.key} is ${SEGMENT_STATUS[seg.status]}, not submit_unknown${seg.status === 'submitting' ? ' (submit started under 10 minutes ago; wait, or let it finish)' : ''}`);
  const current = await readCurrent(root, ledger, seg, libtv, 'reconcile');
  const nodeTask = current.pkg.taskInfo?.taskId ?? null;
  const refuse = reason => ({ kind: 'film_reconcile', segment: seg.key, status: seg.status, reconciled: false, nodeTask, readback: current.file, reason,
    next: '去画布（含“生成历史”）人工核实：有这次的任务就 film reconcile --task-id <任务号>，确实没建就 --not-created；不要重提' });
  if (!nodeTask) return refuse('节点上没有任务号（可能是写回失败，任务仍在跑）');
  const earlier = new Set([...(seg.history ?? []).map(h => h.taskId), seg.taskId].filter(Boolean));
  if (earlier.has(nodeTask)) return refuse(`节点上的任务 ${nodeTask} 是这一段以前的任务，不是这次提交的`);
  const created = taskCreatedAt(nodeTask);
  if (created === null) return refuse(`任务号 ${nodeTask} 读不出创建时间`);
  const start = Date.parse(seg.attempt?.at ?? ''); const end = Date.parse(seg.attempt?.finishedAt ?? seg.attempt?.at ?? '');
  if (!Number.isFinite(start)) return refuse('账本里没有这次提交的时间');
  if (created < start - TASK_WINDOW_MS || created > end + TASK_WINDOW_MS) return refuse(`任务 ${nodeTask} 创建于 ${new Date(created).toISOString()}，不在这次提交（${seg.attempt.at}）前后 2 分钟内`);
  if (seg.attempt?.fingerprint && current.fingerprint !== seg.attempt.fingerprint) return refuse('节点内容和提交时不一样，无法确认这个任务就是这次提交的');
  return withProjectLock(root, async () => {
    const fresh = await loadLedger(root); const s = fresh.segments[seg.key];
    if (!reconcilable(s)) throw new Error(`segment ${seg.key} changed to ${SEGMENT_STATUS[s.status]} while reconciling`);
    const evidence = { taskId: nodeTask, at: now(), fromNode: { readback: current.file, taskCreatedAt: new Date(created).toISOString(), submitAt: s.attempt.at, ...(s.status === 'submitting' ? { staleSubmitting: true } : {}) } };
    Object.assign(s, { status: 'submitted', taskId: nodeTask, reconciled: evidence });
    await save(root, fresh);
    await log(root, { event: 'reconcile', segment: s.key, taskId: nodeTask, notCreated: false, fromNode: evidence.fromNode });
    return { kind: 'film_reconcile', segment: s.key, status: s.status, reconciled: true, taskId: nodeTask, evidence: evidence.fromNode, next: 'film fetch 读回进度；绝不重提' };
  });
}

/** After a person checked the canvas: attach the real task, or confirm nothing was created. */
export async function filmReconcile(root, { segment, taskId, notCreated, fromNode }, libtv = libtvCli({ cwd: process.cwd() })) {
  if (fromNode) {
    if (taskId || notCreated) throw new Error('--from-node cannot be combined with --task-id or --not-created');
    const ledger = await loadLedger(root);
    return reconcileFromNode(root, ledger, segmentOf(ledger, segment), libtv);
  }
  return withProjectLock(root, async () => {
    const ledger = await loadLedger(root);
    const seg = segmentOf(ledger, segment);
    if (seg.status !== 'submit_unknown') throw new Error(`segment ${seg.key} is ${SEGMENT_STATUS[seg.status]}, not submit_unknown`);
    if (taskId) Object.assign(seg, { status: 'submitted', taskId, reconciled: { taskId, at: now() } });
    else if (notCreated) Object.assign(seg, { status: 'shown', reconciled: { notCreated: true, at: now() }, approval: { ...seg.approval, consumed: true } });
    else throw new Error('reconcile needs --task-id or --not-created');
    await save(root, ledger);
    await log(root, { event: 'reconcile', segment: seg.key, taskId: taskId ?? null, notCreated: Boolean(notCreated) });
    return { kind: 'film_reconcile', segment: seg.key, status: seg.status, note: notCreated ? '确认没创建：旧授权已用掉，要再生成需重新授权' : '' };
  });
}

async function findVideo(dir) {
  const names = (await readdir(dir)).filter(n => /\.(mp4|mov|webm)$/i.test(n));
  if (!names.length) return null;
  const stats = await Promise.all(names.map(async n => ({ n, t: (await stat(join(dir, n))).mtimeMs })));
  return join(dir, stats.sort((a, b) => b.t - a.t)[0].n);
}

const MANUAL_VIDEO = /\.(mp4|mov)$/i;

/**
 * The task finished on LibTV (the user sees the video on the canvas) but the canvas node was never
 * written back, so the official CLI still reads it as running and cannot download it (2026-11-24,
 * 复刻#3 S3: the submit lost its connection mid-write).  The user downloads the video from the
 * canvas; this records it.  Still checks the node holds the same task as the ledger, never
 * resubmits, and keeps the user's words and the file's sha256 as evidence.
 */
async function importManualFetch(root, ledger, seg, { file, statement }, libtv) {
  if (!['submitted', 'ready_to_fetch'].includes(seg.status)) throw new Error(`segment ${seg.key} is ${SEGMENT_STATUS[seg.status]}; only a submitted segment can take a manually downloaded result`);
  if (!seg.taskId) throw new Error(`segment ${seg.key} has no taskId: reconcile it first`);
  if (typeof statement !== 'string' || !statement.trim()) throw new Error('--statement must quote the user saying the video is on the canvas');
  const source = resolve(file);
  if (!MANUAL_VIDEO.test(source) || !existsSync(source)) throw new Error(`--file must be the downloaded .mp4/.mov: ${file}`);
  const current = await readCurrent(root, ledger, seg, libtv, 'fetch');
  const nodeTask = current.pkg.taskInfo?.taskId;
  if (nodeTask !== seg.taskId) throw new Error(`节点 ${seg.node} 上的任务是 ${nodeTask ?? '无'}，账本里是 ${seg.taskId}：不是同一个任务，不能登记`);
  if (taskOutcome(current.pkg.taskInfo, current.pkg.outputs) === 'failed') throw new Error(`节点 ${seg.node} 的任务已失败，不能登记成片`);
  const dir = join(root, 'film', 'outputs', `${seg.key}-${seg.taskId}`);
  await mkdir(dir, { recursive: true });
  const target = join(dir, source.split(/[\\/]/).pop());
  await copyFile(source, target);
  const output = rel(root, target); const sha256 = await sha256File(target);
  const manualImport = { statement: statement.trim(), source: source.split(/[\\/]/).pop(), sha256, reason: 'canvas node not written back; downloaded by the user from the canvas', at: now() };
  await withProjectLock(root, async () => {
    const fresh = await loadLedger(root); const s = fresh.segments[seg.key];
    Object.assign(s, { status: 'generated', output, outputSha256: sha256, manualImport });
    await save(root, fresh);
  });
  await log(root, { event: 'fetch-manual', segment: seg.key, taskId: seg.taskId, output, sha256 });
  return { kind: 'film_fetch', segment: seg.key, outcome: 'done', status: 'generated', statusLabel: SEGMENT_STATUS.generated, output, manual: true,
    next: '按正常速度开声音看这一段，再 film check 看整片' };
}

/** Read the task back; when it finished, download the result into the project. Never resubmits. */
export async function filmFetch(root, { segment, file, statement }, libtv = libtvCli({ cwd: process.cwd() })) {
  const ledger = await loadLedger(root);
  const seg = segmentOf(ledger, segment);
  if (file !== undefined) return importManualFetch(root, ledger, seg, { file, statement }, libtv);
  if (!['submitted', 'ready_to_fetch', 'generated'].includes(seg.status)) throw new Error(`segment ${seg.key} is ${SEGMENT_STATUS[seg.status]}; nothing to fetch`);
  const current = await readCurrent(root, ledger, seg, libtv, 'fetch');
  // Same node name on another canvas answers just as happily: 1211-9 (12-11), 1212-3 and 1214-10 (12-15) and
  // 1215-1b (12-15) were all recorded with another film's clip because the CLI default canvas had moved.
  const nodeTask = current.pkg.taskInfo?.taskId ?? null;
  if (seg.taskId && nodeTask !== seg.taskId) {
    await log(root, { event: 'fetch_refused', segment: seg.key, taskId: seg.taskId, nodeTask });
    throw new Error(`读到的任务是 ${nodeTask ?? '无'}，账本里 ${seg.key} 是 ${seg.taskId}：不是同一个任务，没有下载，账本没改。多半读错了画布：在项目目录里先 libtv project use <film/canvas.json 里的画布 UUID>，再 film fetch；不要重提`);
  }
  const outcome = taskOutcome(current.pkg.taskInfo, current.pkg.outputs);
  let status = seg.status; let output = seg.output ?? null; let sha256 = seg.outputSha256 ?? null;
  if (outcome === 'failed') status = 'generation_failed';
  else if (outcome === 'done' && seg.status !== 'generated') {
    const dir = join(root, 'film', 'outputs', `${seg.key}-${current.pkg.taskInfo.taskId}`);
    await mkdir(dir, { recursive: true });
    await libtv.download(seg.node, dir, { libtvProject: ledger.libtvProject, watermark: ledger.watermark });
    const file = await findVideo(dir);
    if (!file) throw new Error(`download finished but no video file in ${rel(root, dir)}`);
    output = rel(root, file); sha256 = await sha256File(file); status = 'generated';
  }
  await withProjectLock(root, async () => {
    const fresh = await loadLedger(root); const s = fresh.segments[seg.key];
    Object.assign(s, { status, taskId: current.pkg.taskInfo?.taskId ?? s.taskId ?? null, output, outputSha256: sha256 });
    await save(root, fresh);
  });
  await log(root, { event: 'fetch', segment: seg.key, outcome, status, output });
  return { kind: 'film_fetch', segment: seg.key, outcome, status, statusLabel: SEGMENT_STATUS[status], output,
    next: status === 'generated' ? `先 film words --segment ${seg.key} --source <原片> --source-start <秒> --source-end <秒> 比对台词，再 film check 看整片` : status === 'generation_failed' ? '平台失败：不自动重试，告诉用户并找原因' : '还在生成，稍后再 fetch' };
}

/** Whole-film compare of every segment that has a usable result, in ledger order. */
export async function filmCheck(root, { source, sourceStart, sourceEnd, keepSourceVoice = false }, compare = runFilmCompare) {
  const ledger = await loadLedger(root);
  const usable = ledger.order.map(k => ledger.segments[k]).filter(s => ['generated', 'accepted'].includes(s.status) && s.output && !s.splicedInto);
  if (!usable.length) throw new Error('no generated segments yet');
  const outDir = join(root, 'film', 'checks', now().replace(/[:.]/g, '-'));
  const { report } = await compare({ segments: usable.map(s => join(root, s.output)), source: source ? resolve(source) : undefined, sourceStart, sourceEnd, outDir, keepSourceVoice });
  await withProjectLock(root, async () => {
    const fresh = await loadLedger(root);
    fresh.checks.push({ at: now(), dir: rel(root, outDir), segments: usable.map(s => s.key), outputs: Object.fromEntries(usable.map(s => [s.key, s.output])), signal: report.signal, findings: report.findings.length, card: null });
    await save(root, fresh);
  });
  await log(root, { event: 'check', dir: rel(root, outDir), segments: usable.map(s => s.key), signal: report.signal });
  return { kind: 'film_check', segments: usable.map(s => s.key), dir: rel(root, outDir), signal: report.signal, findings: report.findings.map(f => f.message), read: `${rel(root, outDir)}/report.md`, note: report.note,
    next: `交给用户前：审查者对照 frames/、seams.png、shots-*.png 和产品实物图填好 ${rel(root, outDir)}/card.json，再运行 film card --project <目录>` };
}

function checkEntry(ledger, dir) {
  if (!ledger.checks?.length) throw new Error('还没有 film check：先运行 film check');
  if (!dir) return ledger.checks.at(-1);
  const want = dir.split('\\').join('/').replace(/\/$/, '');
  const hit = ledger.checks.find(c => c.dir === want || c.dir.endsWith(`/${want}`));
  if (!hit) throw new Error(`没有这个检查目录：${dir}`);
  return hit;
}

/**
 * File the filled review card of a check: every row answered with evidence, audio
 * passed only by someone who can listen.  Records one decision; never accepts for the user.
 */
export async function filmCard(root, { check, file }) {
  const ledger = await loadLedger(root);
  const entry = checkEntry(ledger, check);
  const checkDir = join(root, entry.dir);
  const cardPath = file ? resolve(file) : join(checkDir, 'card.json');
  if (!existsSync(cardPath)) throw new Error(`找不到审片卡 ${cardPath}`);
  let card;
  try { card = JSON.parse(await readFile(cardPath, 'utf8')); } catch { throw new Error(`审片卡不是合法 JSON：${cardPath}`); }
  const inside = p => { const abs = resolve(checkDir, p); return !relative(checkDir, abs).startsWith('..') && existsSync(abs); };
  const duration = typeof card.duration === 'number' ? card.duration : null;
  const { problems } = validateCard(card, { duration, imageExists: inside });
  if (problems.length) {
    const error = new Error(`审片卡还不能用（${problems.length} 处）：\n- ${problems.join('\n- ')}`);
    error.problems = problems;
    throw error;
  }
  const result = decideCard(card);
  await writeFile(join(checkDir, 'card.md'), cardMarkdown(card, result));
  const sha256 = await sha256File(cardPath);
  await withProjectLock(root, async () => {
    const fresh = await loadLedger(root);
    const target = fresh.checks.find(c => c.dir === entry.dir);
    target.card = { file: rel(root, cardPath), sha256, reviewer: card.reviewer.trim(), decision: result.decision, fails: result.fails.map(r => r.id), unsure: result.unsure.map(r => r.id), listen: result.listen.map(r => r.id), at: now() };
    await save(root, fresh);
  });
  await log(root, { event: 'card', dir: entry.dir, decision: result.decision, reviewer: card.reviewer.trim(), fails: result.fails.map(r => r.id) });
  const next = {
    rework: '不交付：按不合格项返工（自查不合格用 film verdict --reject --self-check）',
    ask: '不交付：把拿不准的截图和问题发给用户，等用户定',
    listen: '把要听的片段用 film clip 切出来发给用户，写清听第几秒、听什么',
    ready: '可以把成片和 card.md 交给用户验收'
  }[result.decision];
  return { kind: 'film_card', dir: entry.dir, decision: result.decision, label: result.label, fails: result.fails, unsure: result.unsure, listen: result.listen, read: `${entry.dir}/card.md`, next };
}

const REPO = resolve(fileURLToPath(new URL('../..', import.meta.url)));

/** The local transcription tool registered in tools/prosody-pull (no external model, no download). */
export function localListener(platform = process.platform) {
  const script = join(REPO, 'tools', 'prosody-pull', 'prosody_pull.py');
  if (platform === 'win32') return { python: join(REPO, 'tools', 'asr-whisper', '.venv', 'Scripts', 'python.exe'), script, backend: 'faster-whisper' };
  return { python: 'python3', script, backend: 'mlx' };
}

/**
 * Local listening aid for a checked film: transcribe and measure every line with the
 * local tool, then name the spans the user should listen to and write a lip strip a
 * picture reviewer can read.  Never passes emotion or voice by itself.
 */
export async function filmListen(root, { check, lines, prompt, language }, { runner = runProcess, media = ffmpegMedia, listener = localListener() } = {}) {
  const ledger = await loadLedger(root);
  const entry = checkEntry(ledger, check);
  const checkDir = join(root, entry.dir);
  const film = join(checkDir, 'film.mp4');
  if (!existsSync(film)) throw new Error(`检查目录里没有 film.mp4：${entry.dir}`);
  const out = join(checkDir, 'audio');
  if (existsSync(out)) throw new Error(`这次检查已经听写过：${rel(root, out)}；要重听就重新 film check`);
  if (lines && !existsSync(resolve(lines))) throw new Error(`找不到台词定稿 ${lines}`);
  if (listener.python !== 'python3' && !existsSync(listener.python)) throw new Error(`本地转写环境不在：${listener.python}（见 tools/asr-whisper/README.md）`);
  const args = ['-I', listener.script, '--backend', listener.backend, '--input', film, '--out', out,
    ...(lines ? ['--lines', resolve(lines)] : []), ...(prompt ? ['--prompt', prompt] : []), ...(language ? ['--language', language] : [])];
  const result = await runner(listener.python, args, { cwd: REPO });
  if (result.code !== 0) throw new Error(`本地转写失败（退出码 ${result.code}）：${String(result.stderr || result.stdout || '').trim().slice(-400)}`);
  const prosody = JSON.parse(await readFile(join(out, 'prosody.json'), 'utf8'));
  const report = JSON.parse(await readFile(join(checkDir, 'report.json'), 'utf8'));
  const findings = audioFindings({ lines: prosody.lines, comparison: prosody.comparison, seamTimes: (report.seams ?? []).map(x => x.time), duration: report.film.duration });
  const spans = listenSpans(findings);
  let lipStrip = null;
  const lipTimes = [...findings.lipTimes.speaking, ...findings.lipTimes.silent];
  if (lipTimes.length) {
    const info = await media.probeVideo(film);
    await mkdir(join(checkDir, 'motion'), { recursive: true });
    const file = 'motion/lips.png';
    await writeStrip({ media, filmPath: film, info, times: lipTimes, outPath: join(checkDir, file), cellWidth: 240 });
    lipStrip = { file, ...findings.lipTimes };
  }
  await writeFile(join(out, 'listen.json'), `${JSON.stringify({ kind: 'film_listen_v1', backend: listener.backend, findings, spans, lipStrip }, null, 2)}\n`);
  await writeFile(join(out, 'listen.md'), listenMarkdown({ lines: prosody.lines, findings, spans, lipStrip }));
  // fill the audio hints of the card, but never touch a card that was already filed
  const cardPath = join(checkDir, 'card.json');
  let cardNote = '';
  if (entry.card) cardNote = '审片卡已经归档，没有改它；要用这次的提示就重新填卡再 film card';
  else if (existsSync(cardPath)) {
    const card = JSON.parse(await readFile(cardPath, 'utf8'));
    const hints = audioHints(findings, lipStrip?.file);
    for (const row of card.rows ?? []) if (hints[row.id]) row.hint = hints[row.id];
    await writeFile(cardPath, `${JSON.stringify(card, null, 2)}\n`);
    cardNote = 'card.json 的声音四项已写入提示';
  }
  await withProjectLock(root, async () => {
    const fresh = await loadLedger(root);
    const target = fresh.checks.find(c => c.dir === entry.dir);
    target.listen = { dir: rel(root, out), lines: prosody.lines.length, spans: spans.length, cutoffs: findings.cutoffs.length, monotone: findings.monotone.length, at: now() };
    await save(root, fresh);
  });
  await log(root, { event: 'listen', dir: entry.dir, lines: prosody.lines.length, spans: spans.length });
  return { kind: 'film_listen', dir: rel(root, out), lines: prosody.lines.length, spans, cutoffs: findings.cutoffs, wordsChanged: findings.wordsChanged, lipStrip: lipStrip?.file ?? null, card: cardNote, read: `${rel(root, out)}/listen.md`,
    next: spans.length ? '用 film clip 把这些片段切出来发给用户听，写清每段听什么' : '没有标出的片段；情绪和音色仍要用户听一遍' };
}

/** Cut a stretch of the checked film for the user to listen to (the assistant cannot hear). */
export async function filmClip(root, { check, from, to }, media = ffmpegMedia) {
  if (!(Number.isFinite(from) && Number.isFinite(to) && to > from && from >= 0)) throw new Error('--from/--to must be seconds with to > from');
  const ledger = await loadLedger(root);
  const entry = checkEntry(ledger, check);
  const film = join(root, entry.dir, 'film.mp4');
  if (!existsSync(film)) throw new Error(`检查目录里没有 film.mp4：${entry.dir}`);
  const dir = join(root, entry.dir, 'listen');
  await mkdir(dir, { recursive: true });
  const out = join(dir, `${from}-${to}s.mp4`);
  if (!existsSync(out)) await media.cutClip(film, out, { start: from, end: to });
  return { kind: 'film_clip', file: rel(root, out), from, to, next: '把这个文件发给用户，写清要听什么（情绪、口型、音色、台词是否念全）' };
}

const SPLICE_PART = /^([A-Za-z][A-Za-z0-9_-]{0,31}):(\d+)-(\d+)$/;

/**
 * Patch a few seconds of a segment with another generated segment ("只修出错的那几秒",
 * 生产经验第 28 条): `plan` lists frame ranges [from, to) of generated outputs in the
 * ledger, e.g. "S1:0-63,S1fix:0-106,S1:169-330".  The joined clip becomes the target
 * segment's output, so film check, the review card and the verdict all judge the
 * spliced version.  Parts used as patches are marked splicedInto and left out of
 * whole-film checks.  Nothing is generated or paid for; each part's sha256 is kept.
 */
export async function filmSplice(root, { segment, plan, note }, media = ffmpegMedia) {
  if (typeof note !== 'string' || !note.trim()) throw new Error('--note must say why and how the segment is patched');
  if (typeof plan !== 'string' || !plan.trim()) throw new Error('--plan must list parts like S1:0-63,S1fix:0-106,S1:169-330');
  const ledger = await loadLedger(root);
  const target = segmentOf(ledger, segment);
  // A rejected segment can be patched too (user found a flaw after accepting: 2026-11-24 果冻文胸 0:25 穿帮);
  // the patched clip goes back to “generated” and needs a new card and verdict.
  if (!['generated', 'rejected'].includes(target.status) || !target.output) throw new Error(`segment ${target.key} is ${SEGMENT_STATUS[target.status]}; only a generated or rejected, not accepted segment can be spliced`);
  const parts = plan.split(',').map(s => s.trim()).filter(Boolean).map(text => {
    const m = SPLICE_PART.exec(text);
    if (!m) throw new Error(`bad plan part "${text}": use <段名>:<起始帧>-<结束帧>`);
    const seg = segmentOf(ledger, m[1]);
    if (!(seg.key === target.key || ['generated', 'accepted'].includes(seg.status)) || !seg.output) throw new Error(`part ${seg.key} has no generated output`);
    if (seg.key !== target.key && seg.splicedInto && seg.splicedInto !== target.key) throw new Error(`part ${seg.key} is already spliced into ${seg.splicedInto}`);
    return { segment: seg.key, output: seg.output, from: Number(m[2]), to: Number(m[3]) };
  });
  if (!parts.some(p => p.segment === target.key)) throw new Error(`plan must use ${target.key} itself as at least one part`);
  if (!parts.some(p => p.segment !== target.key)) throw new Error('plan must patch in at least one other segment');
  const infos = new Map();
  for (const p of parts) if (!infos.has(p.output)) infos.set(p.output, await media.probeVideo(join(root, p.output)));
  const first = infos.get(parts[0].output);
  // Parts may differ in frame rate (Seedance 24 fps, Wan 30 fps); each range is in its own frames
  // and the joined clip uses the highest rate, so no generated frame is dropped.
  const fps = Math.max(...[...infos.values()].map(i => i.fps));
  for (const p of parts) {
    const info = infos.get(p.output);
    if (info.width !== first.width || info.height !== first.height) throw new Error(`part ${p.segment} is ${info.width}x${info.height}, not ${first.width}x${first.height}`);
    p.fps = info.fps;
    if (!info.hasAudio) throw new Error(`part ${p.segment} has no generated sound`);
    if (!(p.from >= 0 && p.to > p.from && p.to <= info.frames)) throw new Error(`part ${p.segment}:${p.from}-${p.to} is outside its ${info.frames} frames`);
  }
  for (const p of parts) p.sha256 = await sha256File(join(root, p.output));
  const dir = join(root, 'film', 'outputs', `${target.key}-splice-${now().replace(/[:.]/g, '-')}`);
  await mkdir(dir, { recursive: true });
  const file = join(dir, `${target.key}-spliced.mp4`);
  await media.spliceFrames({ parts: parts.map(p => ({ path: join(root, p.output), from: p.from, to: p.to, fps: p.fps })), fps, outPath: file });
  const output = rel(root, file); const sha256 = await sha256File(file);
  const duration = parts.reduce((t, p) => t + (p.to - p.from) / p.fps, 0);
  const frames = Math.round(duration * fps);
  await withProjectLock(root, async () => {
    const fresh = await loadLedger(root);
    const s = fresh.segments[target.key];
    if (s.status !== target.status || s.output !== target.output) throw new Error(`segment ${target.key} changed while splicing; run film splice again`);
    s.splices = [...(s.splices ?? []), { at: now(), note: note.trim(), plan: plan.trim(), parts, previousOutput: s.output, output, sha256 }];
    if (s.status === 'rejected') { s.previousVerdicts = [...(s.previousVerdicts ?? []), s.verdict]; delete s.verdict; s.status = 'generated'; }
    Object.assign(s, { output, outputSha256: sha256 });
    for (const p of parts) if (p.segment !== target.key) fresh.segments[p.segment].splicedInto = target.key;
    await save(root, fresh);
  });
  await log(root, { event: 'splice', segment: target.key, plan: plan.trim(), output, sha256 });
  return { kind: 'film_splice', segment: target.key, output, frames, fps, duration, parts,
    next: `${target.key} 现在的成片是拼接版：film check 看整片，再填审片卡；${parts.filter(p => p.segment !== target.key).map(p => p.segment).join('、')} 不再单独进整片检查` };
}

/** The local word-level transcriber (tools/asr-whisper; no external model). */
export function localTranscriber(platform = process.platform) {
  const script = join(REPO, 'tools', 'asr-whisper', 'transcribe.py');
  if (platform === 'win32') return { python: join(REPO, 'tools', 'asr-whisper', '.venv', 'Scripts', 'python.exe'), script };
  return { python: 'python3', script };
}

async function transcribeRange(runner, transcriber, media, outJson, { start, end, language, workDir, name }) {
  const wav = join(workDir, `${name}.wav`);
  const range = [...(start ? ['-ss', String(start)] : []), ...(Number.isFinite(end) ? ['-to', String(end)] : [])];
  const cut = await runner('ffmpeg', ['-v', 'error', '-nostdin', '-y', ...range, '-i', media, '-vn', '-ac', '1', '-ar', '16000', wav], { cwd: REPO });
  if (cut.code !== 0) throw new Error(`ffmpeg 抽音频失败：${String(cut.stderr || '').trim().slice(-300)}`);
  const res = await runner(transcriber.python, ['-I', transcriber.script, wav, outJson, '--model', 'small', ...(language ? ['--language', language] : [])], { cwd: REPO });
  if (res.code !== 0) throw new Error(`本地转写失败（退出码 ${res.code}）：${String(res.stderr || res.stdout || '').trim().slice(-300)}`);
  return JSON.parse(await readFile(outJson, 'utf8'));
}

/**
 * 台词比对门：transcribe the segment's output and the same stretch of the source with the
 * same local model and compare word by word.  MAGI-2 sometimes re-voices a segment bound to
 * the original voice (2026-11-27 ① S1 v1, ② S1 v3) and a picture check cannot catch it.
 * The result is stored on the segment; film verdict --accept needs a pass for this exact
 * output, or --words-heard (the user listened to the flagged stretches).
 */
export async function filmWords(root, { segment, source, sourceStart = 0, sourceEnd, language }, { runner = runProcess, transcriber = localTranscriber() } = {}) {
  const ledger = await loadLedger(root);
  const seg = segmentOf(ledger, segment);
  if (!['generated', 'accepted', 'rejected'].includes(seg.status) || !seg.output) throw new Error(`segment ${seg.key} is ${SEGMENT_STATUS[seg.status]}; no generated output to compare`);
  if (!source) throw new Error('--source is required: the original video (or its voice track)');
  const src = resolve(source);
  if (!existsSync(src)) throw new Error(`找不到原片 ${source}`);
  if (Number.isFinite(sourceEnd) && !(sourceEnd > sourceStart)) throw new Error('--source-end must be after --source-start');
  if (transcriber.python !== 'python3' && !existsSync(transcriber.python)) throw new Error(`本地转写环境不在：${transcriber.python}（见 tools/asr-whisper/README.md）`);
  const dir = join(root, 'film', 'words', `${seg.key}-${now().replace(/[:.]/g, '-')}`);
  await mkdir(dir, { recursive: true });
  const outputPath = join(root, seg.output);
  const outputSha256 = await sha256File(outputPath);
  const sourceT = await transcribeRange(runner, transcriber, src, join(dir, 'source.json'), { start: sourceStart, end: sourceEnd, language, workDir: dir, name: 'source' });
  const outputT = await transcribeRange(runner, transcriber, outputPath, join(dir, 'output.json'), { language, workDir: dir, name: 'output' });
  const result = compareWords(sourceT, outputT);
  await writeFile(join(dir, 'words.json'), `${JSON.stringify({ kind: 'film_words_v1', segment: seg.key, output: seg.output, outputSha256, source: src, sourceStart, sourceEnd: sourceEnd ?? null, ...result }, null, 2)}\n`);
  await writeFile(join(dir, 'words.md'), wordsMarkdown(seg.key, result, { output: seg.output, source: src, sourceStart, sourceEnd }));
  const record = { dir: rel(root, dir), output: seg.output, outputSha256, decision: result.decision, wer: result.wer, onsetShift: result.onsetShift, reasons: result.reasons, at: now() };
  await withProjectLock(root, async () => {
    const fresh = await loadLedger(root); const s = fresh.segments[seg.key];
    if (s.output !== seg.output) throw new Error(`segment ${seg.key} output changed while comparing; run film words again`);
    s.words = record;
    await save(root, fresh);
  });
  await log(root, { event: 'words', segment: seg.key, decision: result.decision, wer: result.wer, onsetShift: result.onsetShift });
  const flagged = result.spans.filter(x => x.changed >= 2).map(x => `${x.from}–${x.to}`).join('、');
  const next = {
    pass: '台词对上了；照常 film check、填审片卡',
    listen: `用 film clip 把 ${flagged || '标出的'} 秒切出来发给用户听；用户说没改词，采用时加 --words-heard`,
    fail: `台词被改：film verdict --segment ${seg.key} --reject --self-check，返修时把原声写成唯一说话来源；不要交给用户当成片`
  }[result.decision];
  return { kind: 'film_words', segment: seg.key, decision: result.decision, label: WORDS_LABEL[result.decision], wer: result.wer, onsetShift: result.onsetShift, reasons: result.reasons, spans: result.spans, read: `${rel(root, dir)}/words.md`, next };
}

/** The filed card that covers this exact output, or a reason why there is none. */
async function cardFor(root, ledger, seg) {
  const covering = [...(ledger.checks ?? [])].reverse().find(c => c.segments?.includes(seg.key) && c.outputs?.[seg.key] === seg.output);
  if (!covering) return { problem: `${seg.key} 现在这版还没有 film check：先 film check，再填审片卡并 film card` };
  if (!covering.card) return { problem: `${seg.key} 的检查 ${covering.dir} 还没有填审片卡：先填 card.json 并 film card` };
  const path = join(root, covering.card.file);
  if (!existsSync(path) || await sha256File(path) !== covering.card.sha256) return { problem: `审片卡 ${covering.card.file} 在 film card 之后被改过：重新 film card` };
  return { card: covering.card, dir: covering.dir };
}


/**
 * The verdict on one generated segment: the user's, quoted — or, only to reject,
 * the assistant's own self-check finding (selfCheck), which can open a budgeted redo.
 */
export async function filmVerdict(root, { segment, accepted, statement, selfCheck = false, wordsHeard = false, bgSeen = false }) {
  if (typeof statement !== 'string' || !statement.trim()) throw new Error(selfCheck ? '--statement must say what the self-check found' : '--statement must quote what the user said');
  if (selfCheck && accepted) throw new Error('自查只能判不合格；采用要用户说');
  return withProjectLock(root, async () => {
    const ledger = await loadLedger(root);
    const seg = segmentOf(ledger, segment);
    if (!['generated', 'accepted', 'rejected'].includes(seg.status)) throw new Error(`segment ${seg.key} is ${SEGMENT_STATUS[seg.status]}; there is no result to judge`);
    const by = selfCheck ? 'self_check' : 'user';
    // 采用前必须先有填好的审片卡（生产经验第 26 条：不带着穿帮交给用户）。打回不需要。
    let card = null;
    if (accepted) {
      const found = await cardFor(root, ledger, seg);
      if (found.problem) throw new Error(`不能记采用：${found.problem}`);
      card = { dir: found.dir, decision: found.card.decision, reviewer: found.card.reviewer };
      // 台词比对门（2026-11-29）：这一版成片必须比对过台词；没对上的，只有用户听过才能采用。
      const words = seg.words?.output === seg.output ? seg.words : null;
      if (!words && !wordsHeard) throw new Error(`不能记采用：${seg.key} 这一版还没比对台词：先 film words --segment ${seg.key} --source <原片> --source-start <秒> --source-end <秒>；没有台词的段，用户整段听过后加 --words-heard`);
      if (words && words.decision !== 'pass' && !wordsHeard) throw new Error(`不能记采用：${seg.key} 台词比对是“${WORDS_LABEL[words.decision]}”（${(words.reasons ?? []).join('；')}）：把这些片段发给用户听，用户说没改词再加 --words-heard`);
      if (wordsHeard) card.wordsHeard = true;
      // 背景门（生产经验第 36 条）：A 类成片的背景运动要跟原片一致，接缝前后背景不跳。
      if (shotGateOn(ledger)) {
        const bg = seg.bg?.output === seg.output ? seg.bg : null;
        if (!bg && !bgSeen) throw new Error(`不能记采用：${seg.key} 这一版还没量背景：先 film bg --segment ${seg.key}（看背景有没有忽大忽小、忽左忽右、接缝跳）`);
        if (bg && bg.decision !== 'pass' && !bgSeen) throw new Error(`不能记采用：${seg.key} 背景检查是“${bg.decision}”（${bg.summary}）：返修；量不出来的，用户看过对比视频说背景没跳再加 --bg-seen`);
        if (bgSeen) card.bgSeen = true;
      }
    }
    Object.assign(seg, { status: accepted ? 'accepted' : 'rejected', verdict: { accepted, statement: statement.trim(), by, at: now(), ...(card ? { card } : {}) } });
    await save(root, ledger);
    await log(root, { event: 'verdict', segment: seg.key, accepted, by, statement: statement.trim() });
    return { kind: 'film_verdict', segment: seg.key, status: seg.status, next: accepted ? '' : '返工：改节点（或换新节点）后 film show 重新展示' };
  });
}

/**
 * Across projects: how often a generated segment was accepted the first time,
 * per model, and how much attention the user spent (approvals, rejections, and an
 * approximate count of quoted user decisions in 项目卡/创作笔记).
 */
export async function filmStats(projectsRoot) {
  const dirs = (await listProjectDirs(projectsRoot)).map(name => ({ name }));
  const projects = []; const byModel = {};
  for (const d of dirs) {
    const root = join(projectsRoot, d.name);
    let quotes = 0;
    for (const name of [CARD, '创作笔记.md']) {
      if (existsSync(join(root, name))) quotes += ((await readFile(join(root, name), 'utf8')).match(/用户原话|用户[：:]\s*[“"]|用户[“"]/g) ?? []).length;
    }
    if (!existsSync(join(root, LEDGER))) { projects.push({ project: d.name, film: false, userQuotes: quotes }); continue; }
    const ledger = await readJson(join(root, LEDGER));
    const events = existsSync(join(root, LOG)) ? (await readFile(join(root, LOG), 'utf8')).split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
    let firstPass = 0; let judged = 0;
    for (const key of ledger.order) {
      const s = ledger.segments[key];
      const rounds = [...(s.history ?? []), s].filter(r => r.verdict);
      if (!rounds.length) continue;
      judged += 1;
      if (rounds[0].verdict.accepted) firstPass += 1;
      for (const r of rounds) {
        const model = r.model ?? 'unknown';
        byModel[model] ??= { judged: 0, accepted: 0 };
        byModel[model].judged += 1;
        if (r.verdict.accepted) byModel[model].accepted += 1;
      }
    }
    projects.push({
      project: d.name, film: true, segments: ledger.order.length, judgedSegments: judged, firstPassAccepted: firstPass,
      submits: events.filter(e => e.event === 'submit_start').length, approvals: events.filter(e => e.event === 'approve').length,
      rejections: events.filter(e => e.event === 'verdict' && !e.accepted).length, userQuotes: quotes
    });
  }
  const film = projects.filter(p => p.film);
  const judged = film.reduce((s, p) => s + p.judgedSegments, 0);
  return {
    kind: 'film_stats',
    projects: projects.length, onFilmLedger: film.length,
    firstPassRate: judged ? Number((film.reduce((s, p) => s + p.firstPassAccepted, 0) / judged).toFixed(2)) : null,
    byModel: Object.fromEntries(Object.entries(byModel).map(([m, v]) => [m, { ...v, acceptRate: Number((v.accepted / v.judged).toFixed(2)) }])),
    perProject: projects,
    note: 'userQuotes 是项目卡和创作笔记里“用户原话”类标记的粗略计数，只看趋势；首次通过率只统计账本里有用户结论的段'
  };
}

export async function filmStatus(root) {
  const ledger = await loadLedger(root);
  const batch = batchCandidates(ledger);
  const events = existsSync(join(root, LOG)) ? (await readFile(join(root, LOG), 'utf8')).split('\n').filter(Boolean).map(line => JSON.parse(line)) : [];
  return {
    kind: 'film_status', title: ledger.title, filmKind: `${ledger.filmKind} ${ledger.filmKindLabel}`,
    segments: ledger.order.map(k => { const s = ledger.segments[k]; return { segment: k, node: s.node, status: s.status, statusLabel: SEGMENT_STATUS[s.status], fingerprint: s.fingerprint, taskId: s.taskId ?? null, output: s.output ?? null, verdict: s.verdict ?? null, redoCount: (s.history ?? []).length }; }),
    batch: batch.length ? { segments: batch.map(s => s.key), fingerprint: batchFingerprint(batch.map(s => s.fingerprint)), allPreflightPass: batch.every(s => s.preflight?.pass) } : null,
    counts: {
      submits: events.filter(e => e.event === 'submit_start').length,
      approvals: events.filter(e => e.event === 'approve').length,
      rejected: events.filter(e => e.event === 'verdict' && !e.accepted).length,
      accepted: events.filter(e => e.event === 'verdict' && e.accepted).length
    },
    reworkBudget: ledger.reworkBudget ? { maxSubmissions: ledger.reworkBudget.maxSubmissions, used: submissionsUsed(ledger), statement: ledger.reworkBudget.statement } : null,
    autopilot: ledger.autopilot ? { maxSubmissions: ledger.autopilot.maxSubmissions, used: submissionsUsed(ledger), statement: ledger.autopilot.statement } : null,
    lastCheck: ledger.checks.at(-1) ?? null
  };
}

/**
 * Register an image node bound to video nodes. Character and product images count as
 * built only with --built and a note saying how they were built (realism pipeline or
 * the built library asset reused); film show blocks anything else when assetGate is on.
 */
export async function filmAsset(root, { node, role, file, built = false, note, t }) {
  if (typeof node !== 'string' || !/^i-/.test(node)) throw new Error('--node must be an image node id (i-...)');
  if (!Object.hasOwn(ASSET_ROLES, role)) throw new Error(`--role must be one of ${Object.keys(ASSET_ROLES).join(', ')}`);
  if (!file) throw new Error('--file is required (the local image uploaded to that node)');
  const abs = resolve(root, file);
  if (!existsSync(abs)) throw new Error(`file not found: ${file}`);
  if (built && (typeof note !== 'string' || !note.trim())) throw new Error('--built needs --note: how it was built (分层真实感步骤) or which built library asset it reuses');
  return withProjectLock(root, async () => {
    const path = join(root, ASSETS);
    const manifest = existsSync(path) ? await readJson(path) : { kind: 'film_assets_v1', assets: {} };
    const entry = { role, built: role === 'scene' ? true : Boolean(built), file: rel(root, abs), sha256: await sha256File(abs), note: note ?? null, ...(t === undefined ? {} : { t }), at: now() };
    manifest.assets[node] = entry;
    await mkdir(join(root, 'film'), { recursive: true });
    await writeJsonAtomic(path, manifest);
    await log(root, { event: 'asset', node, role, built: entry.built, file: entry.file });
    return { kind: 'film_asset', node, ...entry, next: entry.built ? 'film show' : '人物/产品图未构建：film show 会 BLOCK，先按分层真实感重建' };
  });
}


const BG_SCRIPT = () => join(REPO, 'tools', 'asr-whisper', 'bg_track.py');
async function runBgTrack(runner, transcriber, args) {
  const res = await runner(transcriber.python, ['-I', BG_SCRIPT(), ...args], { cwd: REPO });
  if (res.code !== 0) throw new Error(`背景跟踪失败（退出码 ${res.code}）：${String(res.stderr || res.stdout || '').trim().slice(-300)}`);
  return JSON.parse(String(res.stdout).trim().split('\n').pop());
}

/**
 * 原片镜头地图（生产经验第 36 条）：硬切在哪、每个镜头固定还是运镜、切点前后是不是同一机位，
 * 加上每段对应原片哪几秒。之后 A 类的 film show 按它检查提示词，film bg 按它量成片背景。
 */
export async function filmShots(root, { source, sourceStart = 0, sourceEnd, segments, transcript, manualCuts, manualCutsEvidence, falseCuts, falseCutsEvidence }, { runner = runProcess, transcriber = localTranscriber(), media = ffmpegMedia } = {}) {
  await loadLedger(root);
  if (!source) throw new Error('--source is required: the original video');
  const src = resolve(source);
  if (!existsSync(src)) throw new Error(`找不到原片 ${source}`);
  const windows = parseWindows(segments);
  const extra = parseManualCuts(manualCuts, manualCutsEvidence);
  const refuted = parseManualCuts(falseCuts, falseCutsEvidence, '--not-cuts');
  if (transcriber.python !== 'python3' && !existsSync(transcriber.python)) throw new Error(`本地环境不在：${transcriber.python}（见 tools/asr-whisper/README.md）`);
  const dir = join(root, 'film', 'shots');
  await mkdir(dir, { recursive: true });
  const clip = join(dir, 'source-range.mp4');
  // cutClip never overwrites (ffmpeg -n): drop the previous run's clip, or a re-run on another
  // source silently re-measures the old one (2026-11-30 返修-1130: cuts stayed those of the old film).
  await rm(clip, { force: true });
  await media.cutClip(src, clip, { start: sourceStart, end: sourceEnd });
  const info = await media.probeVideo(clip);
  const width = 160; const height = Math.max(2, Math.round(info.height * width / info.width / 2) * 2);
  // 同机位跳剪只有人物在跳，10 帧/秒会漏（2026-11-29 圣诞客厅原片漏了 12.93、15.33 两处），按原片帧率（最多 30）检测。
  const fps = Math.min(30, Math.max(10, Math.round(info.fps) || 30));
  const gray = (await media.decodeFrames(clip, { width, height, fps })).frames;
  const detected = detectShots(gray, fps, info.duration).cuts.filter(c => c.time > 0.2 && c.time < info.duration - 0.2).map(c => Math.round((c.time + sourceStart) * 1000) / 1000);
  const end = sourceStart + info.duration;
  const { kept, removed } = dropFalseCuts(detected, refuted);
  const cuts = mergeCuts(kept, extra.filter(t => t > sourceStart + 0.2 && t < end - 0.2));
  const corrections = { ...(extra.length ? { manualCuts: extra, manualCutsEvidence } : {}), ...(removed.length ? { falseCuts: removed, falseCutsEvidence } : {}) };
  const track = await runBgTrack(runner, transcriber, ['track', src, '--start', String(sourceStart), '--end', String(end), '--step', '0.25', '--cuts', cuts.join(',')]);
  const map = buildShotMap({ cuts, track });
  let transcriptRel;
  const given = transcript ? resolve(transcript) : join(root, 'work', 'analysis', 'transcript.json');
  const copy = join(dir, 'transcript.json');
  if (existsSync(given)) {
    await copyFile(given, copy);
  } else {
    const t = await transcribeRange(runner, transcriber, src, copy, { start: sourceStart, end: sourceEnd, workDir: dir, name: 'source-voice' });
    for (const seg of t.segments ?? []) { seg.start += sourceStart; seg.end += sourceStart; }
    await writeFile(copy, `${JSON.stringify(t, null, 2)}\n`);
  }
  transcriptRel = rel(root, copy);
  await writeFile(join(dir, 'shot-map.json'), `${JSON.stringify({ ...map, source: src, track }, null, 2)}\n`);
  await writeFile(join(dir, 'shot-map.md'), `${shotMapMarkdown(map, windows)}\n`);
  const sourceSha256 = await sha256File(src);
  await withProjectLock(root, async () => {
    const fresh = await loadLedger(root);
    fresh.shotMap = { ...corrections, file: rel(root, join(dir, 'shot-map.json')), md: rel(root, join(dir, 'shot-map.md')), source: src, sourceSha256, start: sourceStart, end: Math.round(end * 1000) / 1000, windows, transcript: transcriptRel, at: now() };
    await save(root, fresh);
  });
  await log(root, { event: 'shots', cuts: map.cuts, setups: map.setups, windows, ...corrections });
  return {
    kind: 'film_shots', cuts: map.cuts, setups: map.setups,
    shots: map.shots.map(s => ({ index: s.index, start: s.start, end: s.end, setup: s.setup, camera: CAMERA_LABEL[s.camera], cut: s.cutFromPrevious ? (s.cutFromPrevious.sameSetup ? '同机位跳剪' : '换机位') : null })),
    read: rel(root, join(dir, 'shot-map.md')),
    next: '按 shot-map.md 写每段：同一机位只做一张背景底图，固定机位就写固定机位，硬切只放在原片硬切处；关键帧做好后 film bg --segment <段> --images …'
  };
}

/**
 * 手动补切点（生产经验第 50、51 条）：自动检测在整条手持快跑、同机位换衣跳剪时会漏。
 * 只收助手逐帧核实过的切点，必须写明怎么核实的（帧号前后画面、帧差），记进账本和日志。
 */
export function parseManualCuts(value, evidence, flag = '--cuts') {
  if (value === undefined || value === null || value === '') return [];
  const cuts = String(value).split(',').map(x => x.trim()).filter(Boolean).map(Number);
  if (!cuts.length || cuts.some(t => !Number.isFinite(t) || t < 0)) throw new Error(`${flag} 要写成逗号分隔的原片秒数，例如 "2.57,16.73"`);
  if (typeof evidence !== 'string' || evidence.trim().length < 10) throw new Error(`${flag} 必须配 ${flag}-evidence，写明每个切点怎么逐帧核实的（前后帧画面、帧差）`);
  return [...new Set(cuts.map(t => Math.round(t * 1000) / 1000))].sort((a, b) => a - b);
}

/**
 * 排除误报切点（用户 2026-12-14 看过确认单后同意）：快速转身、掉帧卡顿会被自动检测当成硬切。
 * 只收逐帧核实过、并且检测确实报过的时刻；对不上就报错，避免写错秒数时悄悄放过真切点。
 */
export function dropFalseCuts(detected, refuted) {
  const removed = refuted.map(t => {
    const near = detected.filter(c => Math.abs(c - t) < 0.15);
    if (near.length !== 1) throw new Error(`--not-cuts ${t} 秒附近 0.15 秒内检测到 ${near.length} 个切点，要正好 1 个；检测到的切点：${detected.join('、') || '无'}`);
    return near[0];
  });
  return { kept: detected.filter(c => !removed.includes(c)), removed: [...new Set(removed)] };
}

export function mergeCuts(detected, manual) {
  const out = [...detected];
  for (const t of manual) if (!out.some(c => Math.abs(c - t) < 0.15)) out.push(t);
  return out.sort((a, b) => a - b);
}

/**
 * 量背景（生产经验第 36 条）。
 * --images：同一机位的关键帧，第一张是底图；每张背景相对底图的缩放、位移，超了就不合格（film show 会拦）。
 * 不给 --images：量这一段成片的背景运动，和原片同一段比；再和同机位的上一段成片开头比。
 */
export async function filmBg(root, { segment, images, pairs = false, statement }, { runner = runProcess, transcriber = localTranscriber() } = {}) {
  const ledger = await loadLedger(root);
  const key = assertSegmentKey(segment);
  if (!ledger.shotMap) throw new Error('先 film shots 出原片镜头地图');
  const window = ledger.shotMap.windows?.[key];
  if (!window) throw new Error(`镜头地图里没有 ${key}：重跑 film shots，--segments 里加上 ${key}`);
  if (transcriber.python !== 'python3' && !existsSync(transcriber.python)) throw new Error(`本地环境不在：${transcriber.python}`);
  const dir = join(root, 'film', 'bg');
  await mkdir(dir, { recursive: true });
  const stamp = now().replace(/[:.]/g, '-');
  if (images?.length) {
    if (images.length < 2) throw new Error('--images 至少两张：第一张是底图，后面是要比的关键帧');
    const files = images.map(f => resolve(f));
    for (const f of files) if (!existsSync(f)) throw new Error(`找不到图 ${f}`);
    // --pairs（用户看过总表同意）：段内有跳剪、取景本来就变时，每张关键帧只和它自己那一秒的原片帧比。
    if (pairs) {
      if (files.length % 2) throw new Error('--pairs 要成对给图：原片帧 关键帧 原片帧 关键帧 …');
      if (!statement?.trim()) throw new Error('--pairs 要 --statement 写用户同意逐帧对原片比的原话');
    }
    const raw = [];
    if (pairs) for (let i = 0; i < files.length; i += 2) raw.push({ ...(await runBgTrack(runner, transcriber, ['compare', files[i], files[i + 1]])).rows[0], name: rel(root, files[i + 1]) });
    else raw.push(...(await runBgTrack(runner, transcriber, ['compare', ...files])).rows.map((r, i) => ({ ...r, name: rel(root, files[i + 1]) })));
    const judged = judgeKeyframes(raw);
    const rows = judged.rows.map(({ item, ...r }) => r);
    const record = { decision: judged.decision, base: pairs ? 'pairs' : rel(root, files[0]), ...(pairs ? { pairs: { statement: statement.trim() } } : {}), rows, files: await Promise.all(files.map(async f => ({ file: rel(root, f), sha256: await sha256File(f) }))), at: now() };
    const mdFile = join(dir, `${key}-keyframes-${stamp}.md`);
    await writeFile(mdFile, [`# ${key} 关键帧背景（${pairs ? `逐张对自己那一秒的原片帧；用户：“${statement.trim()}”` : `底图 ${record.base}`}）`, '', `结论：${judged.decision === 'pass' ? '都对得上' : '有对不上的'}`, '',
      '| 关键帧 | 缩放 | 位移 dx/dy（% 画宽/高） | 特征点 | 结论 |', '|---|---|---|---|---|',
      ...rows.map(r => `| ${r.name} | ${r.scale ?? '—'} | ${r.dx ?? '—'} / ${r.dy ?? '—'} | ${r.inliers ?? 0} | ${r.ok ? '对得上' : r.problem} |`), ''].join('\n'));
    await withProjectLock(root, async () => { const fresh = await loadLedger(root); fresh.keyframes = { ...(fresh.keyframes ?? {}), [key]: record }; await save(root, fresh); });
    await log(root, { event: 'bg_keyframes', segment: key, decision: judged.decision });
    return { kind: 'film_bg_keyframes', segment: key, decision: judged.decision, rows: rows.map(r => ({ name: r.name, ok: r.ok, problem: r.problem ?? null })), read: rel(root, mdFile),
      next: judged.decision === 'pass' ? '关键帧背景一致：拼总表给用户看' : '在第一张关键帧上只改人物姿势，重做对不上的那几张，再 film bg' };
  }
  const seg = segmentOf(ledger, key);
  if (!seg.output) throw new Error(`${key} 还没有成片：先 film fetch`);
  const out = join(root, seg.output);
  const srcMap = await readJson(join(root, ledger.shotMap.file));
  const facts = windowFacts(srcMap, window);
  const srcTrack = await runBgTrack(runner, transcriber, ['track', ledger.shotMap.source, '--start', String(window.start), '--end', String(window.end), '--step', '0.25', '--cuts', srcMap.cuts.join(',')]);
  const outTrack = await runBgTrack(runner, transcriber, ['track', out, '--step', '0.25', '--cuts', facts.cuts.join(',')]);
  const motion = compareBackgroundMotion(srcTrack, outTrack, { offset: window.start, shots: srcMap.shots });
  // 接缝：同一机位的前一段，两段开头的背景关系要和原片里那两处一样。
  let seam = null;
  const prevKey = ledger.order[ledger.order.indexOf(key) - 1];
  const prev = prevKey ? ledger.segments[prevKey] : null;
  const prevWindow = prevKey ? ledger.shotMap.windows?.[prevKey] : null;
  if (prev?.output && prevWindow && windowFacts(srcMap, prevWindow).setups.some(x => facts.setups.includes(x))) {
    const pair = await runBgTrack(runner, transcriber, ['compare', `${join(root, prev.output)}@0.1`, `${out}@0.1`]);
    const srcPair = await runBgTrack(runner, transcriber, ['compare', `${ledger.shotMap.source}@${prevWindow.start + 0.1}`, `${ledger.shotMap.source}@${window.start + 0.1}`]);
    const o = pair.rows[0]; const sp = srcPair.rows[0];
    const ok = o?.scale != null && sp?.scale != null && Math.abs(o.scale - sp.scale) <= 0.02 && Math.hypot(o.dx - sp.dx, o.dy - sp.dy) <= 1.5;
    seam = { with: prevKey, ok, output: o, source: sp };
  }
  const decision = motion.decision === 'pass' && (!seam || seam.ok) ? 'pass' : motion.decision === 'unmeasured' && !seam ? 'unmeasured' : 'fail';
  const summary = [
    motion.flagged.length ? `${motion.flagged.length} 处背景和原片动得不一样（${motion.flagged.slice(0, 5).map(f => `${f.t}s 缩放差${f.scaleDiff}% 位移差${f.shiftDiff}%`).join('，')}）` : '',
    motion.unmeasured ? `${motion.unmeasured} 个时刻背景配不上` : '',
    seam && !seam.ok ? `和 ${prevKey} 的背景对不上` : ''
  ].filter(Boolean).join('；') || '背景跟原片一致';
  const mdFile = join(dir, `${key}-output-${stamp}.md`);
  await writeFile(mdFile, [`# ${key} 成片背景（原片 ${window.start}–${window.end} 秒）`, '', `结论：${decision}。${summary}`, '',
    `比了 ${motion.compared} 个时刻；${seam ? `接 ${prevKey}：${seam.ok ? '对得上' : '对不上'}` : '没有同机位的前一段'}`, '',
    ...(motion.flagged.length ? ['| 秒 | 缩放差 % | 位移差 % |', '|---|---|---|', ...motion.flagged.map(f => `| ${f.t} | ${f.scaleDiff} | ${f.shiftDiff} |`)] : []), ''].join('\n'));
  const record = { output: seg.output, decision, summary, flagged: motion.flagged, seam, read: rel(root, mdFile), at: now() };
  await withProjectLock(root, async () => {
    const fresh = await loadLedger(root); const s2 = fresh.segments[key];
    if (s2.output !== seg.output) throw new Error(`segment ${key} output changed while measuring; run film bg again`);
    s2.bg = record; await save(root, fresh);
  });
  await log(root, { event: 'bg_output', segment: key, decision, summary });
  return { kind: 'film_bg_output', segment: key, decision, summary, read: rel(root, mdFile),
    next: decision === 'pass' ? '背景一致：照常 film check、填审片卡' : `背景不对：film verdict --segment ${key} --reject --self-check，不要交给用户` };
}
