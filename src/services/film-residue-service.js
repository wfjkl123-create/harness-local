import { existsSync } from 'node:fs';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { basename, extname, join, resolve } from 'node:path';
import * as ffmpegMedia from '../adapters/ffmpeg-media.js';
import { withProjectLock } from '../storage/project-lock.js';
import { DEPTH_MAX_COLOR, meanColor } from '../domain/film-bind-gate.js';
import { assertSegmentKey, nodePackage } from '../domain/film-ledger.js';
import { windowFacts } from '../domain/film-shots.js';
import { alteredShare, answerFlags, MAX_ALTERED, missingAnswers, parseResidueAnswer, RESIDUE_ITEMS, residueProblems, shotAnswerProblems } from '../domain/replication-residue.js';
import { sha256File } from './video-source-diff-service.js';
import { filesMediaKey, loadPitfalls, packageMediaKey } from './replication-pitfall-service.js';
import { libtvCli, loadAssets, loadLedger, log, save, shotGateOn } from './film-service.js';

// film residue：提交前查残留。第一次跑列出要看的图、这一段的镜头、八个问题和坑表；看完带结论再跑一次，可以只补缺的几项。
// 结论绑定在这次的素材上，素材一换就作废。不提交、不花积分。

const FRAME = { width: 36, height: 64, pixelFormat: 'rgb24', fps: 4 };

async function lookAtVideo(v, { source, window, media, sheet }) {
  const info = await media.probeVideo(v.path);
  const { frames } = await media.decodeFrames(v.path, FRAME);
  const color = meanColor(frames);
  if (color === null) throw new Error(`参考视频读不出画面：${v.label}`);
  const kind = v.own ? 'own' : color > DEPTH_MAX_COLOR ? 'source' : 'depth';
  let altered = null;
  if (kind === 'source' && source && window && existsSync(source)) {
    const start = Math.max(0, window.start - 0.5);
    altered = alteredShare(frames, (await media.decodeFrames(source, { ...FRAME, start, duration: window.end + 0.5 - start })).frames);
  }
  await rm(sheet, { force: true }); // the contact sheet never overwrites
  await media.renderContactSheet(v.path, sheet, { step: 0.5, width: 180, cols: 8, count: Math.max(1, Math.round(info.duration * 2)) });
  return { label: v.label, kind, color, hasAudio: Boolean(info.hasAudio), altered };
}

export async function filmResidue(root, { segment, node, images = [], videos = [], audios = [], answers, alteredOk }, { libtv, media = ffmpegMedia, pits } = {}) {
  const key = assertSegmentKey(segment);
  const ledger = await loadLedger(root);
  if (!shotGateOn(ledger)) throw new Error('film residue 只用于 A 类复刻');
  const window = ledger.shotMap?.windows?.[key];
  if (!window) throw new Error(`镜头地图里没有 ${key} 对应原片哪几秒：先 film shots，--segments 里加上 ${key}:<起>-<止>`);
  const { shots } = windowFacts(JSON.parse(await readFile(join(root, ledger.shotMap.file), 'utf8')), window);
  const manifest = await loadAssets(root);
  let mediaKey; let clips; let boundImages;
  const nodeId = node ?? (videos.length || images.length || audios.length ? undefined : ledger.segments[key]?.node);
  if (nodeId) {
    const pkg = nodePackage(await (libtv ?? libtvCli({ cwd: process.cwd() })).readNode(nodeId, ledger.libtvProject));
    mediaKey = packageMediaKey(pkg); boundImages = pkg.images.map(i => [i.label, i.nodeId].filter(Boolean));
    clips = pkg.videos.map(v => ({ label: `${v.nodeId ?? '?'} ${v.label ?? ''}`.trim(), path: v.url, own: Boolean(manifest.ownClips?.[v.nodeId]) }));
  } else {
    const abs = list => list.map(f => resolve(root, f));
    const files = { images: abs(images), videos: abs(videos), audios: abs(audios) };
    const all = Object.values(files).flat();
    if (!all.length) throw new Error('写明这一段绑了什么：--node <LibTV 视频节点>，或 --videos/--images/--audios <文件…>');
    for (const f of all) if (!existsSync(f)) throw new Error(`file not found: ${f}`);
    const own = new Set(Object.values(manifest.ownClips ?? {}).map(c => c.sha256));
    mediaKey = await filesMediaKey(files); boundImages = files.images.map(f => [basename(f), basename(f, extname(f))]);
    clips = await Promise.all(files.videos.map(async (path, i) => ({ label: videos[i], path, own: own.has(await sha256File(path)) })));
  }
  const table = pits ?? await loadPitfalls();
  const prior = ledger.residue?.[key];
  const same = prior?.mediaKey === mediaKey;
  if (answers && !same) throw new Error(`${key} 的素材还没看过（或看过之后换了）：先不带结论跑一次 film residue，看完拼图和坑表再写`);
  const dir = join(root, 'film', 'residue');
  let look = prior?.look;
  if (!same) {
    await mkdir(dir, { recursive: true });
    const seen = [];
    for (const [i, v] of clips.entries()) seen.push(await lookAtVideo(v, { source: ledger.shotMap.source, window, media, sheet: join(dir, `${key}-视频${i + 1}.png`) }));
    look = { images: boundImages.length, videos: seen };
  }
  const cut = look.videos.filter(v => v.altered !== null && v.altered > MAX_ALTERED);
  const altered = alteredOk?.trim() || (same ? prior.alteredOk : undefined);
  if (cut.length && !altered) {
    throw new Error(`参考视频和原片差太多：${cut.map(v => `${v.label} 有 ${Math.round(v.altered * 100)}% 的画面被改过`).join('；')}（糊脸一般不到 21%，抠图换背景都在 31% 以上）。不许抠图换背景，也不许自创做法：换房间走深度视频 + 分镜。确实不是抠图，把原因告诉用户，用户同意后加 --altered-ok "<用户原话>"`);
  }
  let parsed = same ? prior.answers : undefined;
  if (answers) {
    parsed = Object.fromEntries(Object.keys(RESIDUE_ITEMS).map(item => [item, answers[item] === undefined && prior.answers?.[item] ? prior.answers[item] : parseResidueAnswer(item, answers[item])]));
    const problems = [...residueProblems(parsed, look, { swapPerson: ledger.swapPerson }), ...shotAnswerProblems(parsed, { shots, window, images: boundImages, videos: look.videos })];
    if (problems.length) throw new Error(`提交前检查没过：${problems.join('；')}`);
  }
  const entry = { mediaKey, look, pits: table.map(p => p.id), ...(altered ? { alteredOk: altered } : {}), ...(parsed ? { answers: parsed } : {}), at: new Date().toISOString() };
  const missing = missingAnswers(parsed);
  await withProjectLock(root, async () => {
    const fresh = await loadLedger(root);
    fresh.residue = { ...(fresh.residue ?? {}), [key]: entry };
    await save(root, fresh);
    await log(root, { event: 'residue', segment: key, answered: !missing.length, pits: entry.pits.length, altered: look.videos.map(v => v.altered) });
  });
  return {
    kind: 'film_residue', segment: key, pass: !missing.length, videos: look.videos,
    sheets: look.videos.map((_, i) => `film/residue/${key}-视频${i + 1}.png`),
    ...(!missing.length ? { answers: parsed, next: '残留已查，可以继续提交检查' } : {
      shots: shots.map(s => `镜头${s.index} 原片 ${s.start}–${s.end} 秒`), images: boundImages.map(n => n[0]),
      ask: Object.fromEntries(missing.map(item => [item, `${RESIDUE_ITEMS[item].label}：${RESIDUE_ITEMS[item].ask}`])),
      pitfalls: table.map(p => `${p.id} ${p.when} → ${p.wrong} → ${p.act}`),
      next: `打开拼图逐格看，对照坑表，再跑：film residue --segment ${key} <同样的素材> ${answerFlags(missing)}，每项写“没有：”“处理了：”或“保留：”加说明`
    })
  };
}
