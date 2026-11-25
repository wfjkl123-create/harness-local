import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import * as ffmpegMedia from '../adapters/ffmpeg-media.js';
import { sha256File } from './video-source-diff-service.js';
import { rmsEnvelope } from '../domain/chain-qc.js';
import {
  FILM_THRESHOLDS, VOICE_CHECK, detectShots, alignShots, judgeShotRows, frozenSpans, frameGlitches, classifySeam, peakLevel, evaluateFilm, segmentVoiceCheck
} from '../domain/film-compare.js';
import { cardTemplate } from '../domain/film-card.js';

// Whole-film check: joins the generated segments in order, then compares the
// result with the source range (when there is one) shot by shot, checks every
// seam, silent segment and frozen hold, and writes pictures a person can look
// at.  Local only: no network, no generation, inputs are never modified.
// The report is advisory evidence; acceptance stays with the reviewer/user.

const ANALYSIS_WIDTH = 160;
const SEAM_WIDTH = 240;
const SHOT_WIDTH = 200;
const SHOTS_PER_SHEET = 10;
const FRAME_STEP = 1; // seconds between full-size review frames (frames/tNNN.png)
const STRIP_WIDTH = 160; // one cell of a motion strip (motion/*.png)
const SHOT_STRIP_FRAMES = 8;
const MAX_GLITCH_STRIPS = 6;

export const FILM_HUMAN_CHECKS = Object.freeze([
  'compare.mp4 按正常速度、开声音完整看一遍（左原片、右成片；没有原片时看 film.mp4）',
  'seams.png 每一行左右两张：脸、发型、服装、站位、手里的东西、背景和光线是否接得上',
  'shots-*.png 上原片下成片：每一镜的景别、谁在画面里、谁看谁、动作因果是否对得上',
  '声音：台词是否说全、是不是同一个人的声音、口型是否对得上（工具听不出这些）',
  '穿帮：多出来的人或手、镜子反射、产品露出、字幕乱码、水印'
]);

/** Full-size frames every FRAME_STEP seconds, so the card reviewer can zoom into details (产品、五金、手). */
async function writeReviewFrames({ media, filmPath, duration, outDir }) {
  await mkdir(join(outDir, 'frames'), { recursive: true });
  const files = [];
  for (let t = 0; t < duration - 0.05; t += FRAME_STEP) {
    const file = `frames/t${String(Math.round(t)).padStart(3, '0')}.png`;
    await media.extractFramePng(filmPath, join(outDir, file), t);
    files.push({ time: t, file });
  }
  return files;
}

/** One row of frames at the given times: lets a reviewer who only sees pictures follow the motion. */
export async function writeStrip({ media, filmPath, info, times, outPath, cellWidth = STRIP_WIDTH }) {
  const h = evenHeight(info, cellWidth);
  const sheet = new Uint8Array(cellWidth * times.length * h * 3);
  for (const [k, time] of times.entries()) {
    const frame = await media.decodeFrameAtTime(filmPath, time, { width: cellWidth, height: h });
    blit(sheet, cellWidth * times.length, frame, cellWidth, h, k * cellWidth, 0);
  }
  await media.writeRgbPng(sheet, cellWidth * times.length, h, outPath);
}

const span = (from, to, step) => { const out = []; for (let t = from; t <= to + 1e-6; t += step) out.push(round2(t)); return out; };

/** Motion strips (motion/*.png): the opening, every shot, every seam and every flagged glitch. */
async function writeMotionStrips({ media, filmPath, info, shots, seams, glitches, outDir }) {
  await mkdir(join(outDir, 'motion'), { recursive: true });
  const fps = Math.round(info.fps) || 24;
  const last = round2(info.duration - 1 / fps);
  const clamp = list => [...new Set(list.map(t => Math.min(Math.max(0, t), last)))];
  const strips = [];
  const add = async (file, what, times) => { await writeStrip({ media, filmPath, info, times, outPath: join(outDir, file) }); strips.push({ file, what, times }); };
  await add('motion/open.png', '开场 0–1.5 秒（第一秒）', clamp(span(0, 1.5, 1 / 6)));
  for (const shot of shots) {
    const step = shot.duration / SHOT_STRIP_FRAMES;
    await add(`motion/shot-${String(shot.index).padStart(2, '0')}.png`, `第 ${shot.index} 镜 ${shot.start}–${shot.end}s`, clamp(Array.from({ length: SHOT_STRIP_FRAMES }, (_, k) => round2(shot.start + (k + 0.5) * step))));
  }
  for (const seam of seams) await add(`motion/seam-${seam.after}.png`, `第 ${seam.after}→${seam.after + 1} 段接缝 ${seam.time}s 前后各 1 秒`, clamp(span(seam.time - 1, seam.time + 1, 1 / 6)));
  const flagged = [...glitches.flashes, ...glitches.jumps, ...glitches.duplicates].sort((a, b) => a.time - b.time).slice(0, MAX_GLITCH_STRIPS);
  for (const [k, g] of flagged.entries()) await add(`motion/glitch-${String(k + 1).padStart(2, '0')}.png`, `疑似卡顿 ${g.time}s 前后逐帧`, clamp(span(g.time - 3 / fps, g.time + 3 / fps, 1 / fps)));
  return strips;
}

const TIMELINE_STEP = 0.5;       // seconds between columns of the side-by-side timeline
const TIMELINE_PER_SHEET = 12;   // columns per sheet (6 seconds)

/**
 * Side-by-side timeline (timeline/*.png): every TIMELINE_STEP seconds, the source on
 * top and the film below at the same moment (source time scaled to the film length).
 * Added 2026-11-23 after the coordinator passed 复刻#6 from 1-fps film-only frames and
 * missed a bra coming off 3 s early and a strap that stayed on the shoulder.
 */
async function writeTimeline({ media, filmPath, filmInfo, sourcePath, sourceInfo, outDir }) {
  if (!sourcePath) return [];
  await mkdir(join(outDir, 'timeline'), { recursive: true });
  const scale = sourceInfo.duration / filmInfo.duration;
  const h = evenHeight(filmInfo, STRIP_WIDTH);
  const sh = evenHeight(sourceInfo, STRIP_WIDTH);
  const cell = Math.min(h, sh);
  const times = span(0, filmInfo.duration - 0.05, TIMELINE_STEP);
  const sheets = [];
  for (let start = 0; start < times.length; start += TIMELINE_PER_SHEET) {
    const page = times.slice(start, start + TIMELINE_PER_SHEET);
    const sheet = new Uint8Array(STRIP_WIDTH * page.length * cell * 2 * 3);
    for (const [k, t] of page.entries()) {
      const src = await media.decodeFrameAtTime(sourcePath, Math.min(t * scale, sourceInfo.duration - 0.05), { width: STRIP_WIDTH, height: sh });
      const film = await media.decodeFrameAtTime(filmPath, t, { width: STRIP_WIDTH, height: h });
      blit(sheet, STRIP_WIDTH * page.length, src.subarray(0, STRIP_WIDTH * cell * 3), STRIP_WIDTH, cell, k * STRIP_WIDTH, 0);
      blit(sheet, STRIP_WIDTH * page.length, film.subarray(0, STRIP_WIDTH * cell * 3), STRIP_WIDTH, cell, k * STRIP_WIDTH, cell);
    }
    const file = `timeline/t${String(Math.round(page[0])).padStart(3, '0')}.png`;
    await media.writeRgbPng(sheet, STRIP_WIDTH * page.length, cell * 2, join(outDir, file));
    sheets.push({ file, times: page });
  }
  return sheets;
}

function cardHints({ seams, frozen, findings, glitches, strips, timeline = [] }) {
  const files = prefix => strips.filter(x => x.file.startsWith(prefix)).map(x => x.file).join('、');
  const g = glitches;
  return {
    seam: (seams.length ? seams.map(s => `${s.after}→${s.after + 1} 在 ${s.time}s 差异 ${s.diff}：${s.note}`).join('；') : '只有一段，没有接缝') + (seams.length ? `。连拍：${files('motion/seam-')}` : ''),
    stutter: [
      frozen.length ? `冻帧：${frozen.map(f => `${f.start}–${f.end}s`).join('、')}` : '没有冻帧',
      `逐帧检测：重复帧 ${g.duplicates.length} 处、闪帧 ${g.flashes.length} 处、突然跳 ${g.jumps.length} 处`,
      files('motion/glitch-') ? `疑点连拍：${files('motion/glitch-')}` : ''
    ].filter(Boolean).join('；'),
    goof: findings.length ? `工具标出：${findings.map(f => f.message).join('；')}` : '',
    first_second: '看 motion/open.png（开场 1.5 秒连拍）',
    causality: `看每镜连拍 ${files('motion/shot-')}：每个变化前有没有起因`,
    scene_close: '看换场前一镜的连拍末尾有没有收住',
    exit_enter: '看换场前后两镜的连拍：先出画、再入画',
    timing: timeline.length ? `逐张看 ${timeline.map(t => t.file).join('、')}（上原片、下成片，每 0.5 秒一格）：每个动作（脱、穿、拉、转身、拿起东西）发生的时间和原片一致，没有提前或推后` : '没有原片对照，只能看成片本身',
    garment: `看 timeline/ 和 frames/：衣物合乎物理（内衣脱下或拉到腰上时肩带不在肩上；扣着的扣子没有凭空松开），肩带、调节环、扣子、印花和产品卡一致，没有多出来的带子或绳圈`
  };
}


function evenHeight(info, width) {
  return Math.max(2, Math.round((info.height * width) / info.width / 2) * 2);
}

function blit(target, targetWidth, src, srcWidth, srcHeight, x0, y0) {
  for (let y = 0; y < srcHeight; y += 1) target.set(src.subarray(y * srcWidth * 3, (y + 1) * srcWidth * 3), ((y0 + y) * targetWidth + x0) * 3);
}

const round2 = v => Math.round(v * 100) / 100;

function grayOf(rgb) {
  const out = new Uint8Array(rgb.length / 3);
  for (let p = 0; p < out.length; p += 1) out[p] = (rgb[p * 3] + rgb[p * 3 + 1] + rgb[p * 3 + 2]) / 3;
  return out;
}

function meanAbs(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i += 1) s += Math.abs(a[i] - b[i]);
  return s / a.length;
}

async function checkSeams({ media, segments, sourceCutTimes, outPath }) {
  const seams = [];
  if (segments.length < 2) return seams;
  const h = evenHeight(segments[0].info, SEAM_WIDTH);
  const sheet = new Uint8Array(SEAM_WIDTH * 2 * h * (segments.length - 1) * 3);
  let time = 0;
  for (let i = 0; i + 1 < segments.length; i += 1) {
    time += segments[i].info.duration;
    const last = await media.decodeFrameAtTime(segments[i].path, -1, { width: SEAM_WIDTH, height: h });
    const first = await media.decodeFrameAtTime(segments[i + 1].path, 0, { width: SEAM_WIDTH, height: h });
    const diff = round2(meanAbs(grayOf(last), grayOf(first)));
    const verdict = classifySeam({ diff, time, sourceCutTimes });
    seams.push({ after: i + 1, time: round2(time), diff, ...verdict });
    blit(sheet, SEAM_WIDTH * 2, last, SEAM_WIDTH, h, 0, i * h);
    blit(sheet, SEAM_WIDTH * 2, first, SEAM_WIDTH, h, SEAM_WIDTH, i * h);
  }
  await media.writeRgbPng(sheet, SEAM_WIDTH * 2, h * (segments.length - 1), outPath);
  return seams;
}

/** Mid-frame of each aligned shot: source on top, film below; a missing side stays black. */
async function writeShotSheets({ media, rows, sourcePath, sourceInfo, filmPath, filmInfo, outDir }) {
  const info = sourceInfo ?? filmInfo;
  const h = evenHeight(info, SHOT_WIDTH);
  const fh = evenHeight(filmInfo, SHOT_WIDTH);
  const cell = Math.min(h, fh);
  const files = [];
  for (let start = 0; start < rows.length; start += SHOTS_PER_SHEET) {
    const page = rows.slice(start, start + SHOTS_PER_SHEET);
    const lanes = sourcePath ? 2 : 1;
    const sheet = new Uint8Array(SHOT_WIDTH * page.length * cell * lanes * 3);
    for (const [k, row] of page.entries()) {
      if (sourcePath && row.source) {
        const s = await media.decodeFrameAtTime(sourcePath, (row.source.start + row.source.end) / 2, { width: SHOT_WIDTH, height: h });
        blit(sheet, SHOT_WIDTH * page.length, s.subarray(0, SHOT_WIDTH * cell * 3), SHOT_WIDTH, cell, k * SHOT_WIDTH, 0);
      }
      if (row.film) {
        const f = await media.decodeFrameAtTime(filmPath, (row.film.start + row.film.end) / 2, { width: SHOT_WIDTH, height: fh });
        blit(sheet, SHOT_WIDTH * page.length, f.subarray(0, SHOT_WIDTH * cell * 3), SHOT_WIDTH, cell, k * SHOT_WIDTH, (lanes - 1) * cell);
      }
    }
    const file = `shots-${String(files.length + 1).padStart(2, '0')}.png`;
    await media.writeRgbPng(sheet, SHOT_WIDTH * page.length, cell * lanes, join(outDir, file));
    files.push({ file, rows: [start + 1, start + page.length] });
  }
  return files;
}

/** Source-voice check per segment (see segmentVoiceCheck): each clip is aligned to the source on its own. */
function voiceCheck(segs, sourceSamples) {
  let filmStart = 0;
  const segments = segs.map(s => {
    const entry = { index: s.index, filmStart, duration: s.info.duration, env: s.samples?.length ? rmsEnvelope(s.samples, 16000, VOICE_CHECK.hopMs) : [] };
    filmStart += s.info.duration;
    return entry;
  });
  return segmentVoiceCheck(segments, rmsEnvelope(sourceSamples, 16000, VOICE_CHECK.hopMs));
}

function markdown(report) {
  const lines = [
    '# 成片对比报告', '',
    `> ${report.note}`, '',
    `结论信号：**${report.signal === 'LOOK' ? '有需要看的地方' : '自动指标没有标出问题（仍需人看）'}**`, '',
    `成片 ${report.film.segments.length} 段，共 ${report.film.duration}s，${report.film.shots.length} 镜` + (report.source ? `；原片 ${report.source.range.start}–${report.source.range.end}s，共 ${report.source.duration}s，${report.source.shots.length} 镜` : '；没有原片，只查成片本身'), ''
  ];
  lines.push('## 要看的地方', '');
  if (report.findings.length) report.findings.forEach((f, i) => lines.push(`${i + 1}. ${f.message}`));
  else lines.push('自动指标没有标出问题。');
  if (report.seams.length) {
    lines.push('', '## 接缝（seams.png，每行左=上一段最后一帧，右=下一段第一帧）', '', '| 接缝 | 时间 | 差异 | 判断 |', '|---|---|---|---|');
    report.seams.forEach(s => lines.push(`| ${s.after}→${s.after + 1} | ${s.time}s | ${s.diff} | ${s.note} |`));
  }
  if (report.shotRows) {
    lines.push('', '## 逐镜对照（shots-*.png，上原片、下成片，按本表顺序）', '');
    if (Math.abs(report.timeScale - 1) > 0.02) lines.push(`成片是原片这一段的 ${report.timeScale} 倍长，“问题”一栏按这个比例换算后判断；有意压缩的合并、删镜在这里也会列出，由人判断。`, '');
    lines.push('| # | 原片 | 成片 | 问题 |', '|---|---|---|---|');
    report.shotRows.forEach((r, i) => lines.push(`| ${i + 1} | ${r.source ? `${r.source.start}–${r.source.end}s（${r.source.duration}s）` : '—'} | ${r.film ? `${r.film.start}–${r.film.end}s（${r.film.duration}s）` : '—'} | ${r.issues.join('，') || '—'} |`));
  } else {
    lines.push('', '## 成片镜头（shots-*.png，按本表顺序）', '', '| # | 时间 | 时长 |', '|---|---|---|');
    report.film.shots.forEach(s => lines.push(`| ${s.index} | ${s.start}–${s.end}s | ${s.duration}s |`));
  }
  lines.push('', '## 声音', '');
  report.film.segments.forEach(s => lines.push(`- 第 ${s.index} 段：${s.hasAudio ? `有音轨，峰值 ${s.peak}` : '没有音轨'}`));
  if (report.voice) {
    lines.push(`- 原声保留（每段单独对齐原片）：${report.voice.verdict}（低相关时段：${report.voice.lowWindows.map(w => `${w.start}s`).join('、') || '无'}）`);
    (report.voice.segments ?? []).forEach(s => lines.push(s.verdict === 'no_audio' ? `  - 第 ${s.index} 段：没有声音`
      : `  - 第 ${s.index} 段：${s.verdict}，对上原片 ${s.sourceStart}s 起（按前一段推算应在 ${s.expectedSourceStart}s，偏 ${s.shiftSeconds}s），${s.judgedWindows} 个半秒里 ${s.lowWindows.length} 个对不上`));
  }
  lines.push('- 台词对不对、是不是同一个人的声音、口型：工具听不出，**未验证**', '', '## 仍需人看', '');
  report.humanChecks.forEach(c => lines.push(`- ${c}`));
  if (report.files?.timeline) lines.push('', '## 逐半秒对照原片（timeline/，上原片、下成片）', '', '审片先看这一组：每个动作发生的时间、衣物和肩带合不合物理、产品细节和实物是否一致。');
  if (report.motion?.length) {
    lines.push('', '## 动作连拍（motion/，每张从左到右按时间）', '', '| 文件 | 内容 | 每格时间（秒） |', '|---|---|---|');
    report.motion.forEach(m => lines.push(`| ${m.file} | ${m.what} | ${m.times.join(' ')} |`));
  }
  lines.push('', '## 审片卡', '', '交给用户前，由审查者（最好是零上下文的独立 agent）对照 frames/（逐秒原尺寸截图）、seams.png、shots-*.png 和产品实物图填好 card.json，再运行 film card。不合格或拿不准的不交付；声音行只有能听的模型或用户能判通过。');
  lines.push('', `阈值状态：${report.thresholdCalibration}`);
  return `${lines.join('\n')}\n`;
}

/**
 * segments: ordered paths of the generated clips (one path = an already joined film).
 * source / sourceStart / sourceEnd: optional source clip and the range this film remakes.
 * keepSourceVoice: also test whether the film still carries the source voice (A-type jobs).
 */
export async function runFilmCompare({ segments, source, sourceStart = 0, sourceEnd, outDir, keepSourceVoice = false, media = ffmpegMedia }) {
  if (!Array.isArray(segments) || !segments.length) throw new TypeError('at least one generated segment is required');
  for (const path of [...segments, ...(source ? [source] : [])]) if (!existsSync(path)) throw new Error(`video not found: ${path}`);
  if (typeof outDir !== 'string' || !outDir.trim()) throw new TypeError('outDir is required');
  if (keepSourceVoice && !source) throw new TypeError('keepSourceVoice needs a source video');
  const out = resolve(outDir);
  if (existsSync(out)) throw new Error(`output folder already exists, refusing to overwrite: ${out}`);
  await mkdir(out, { recursive: true });
  const t = FILM_THRESHOLDS;

  const segs = [];
  for (const [i, path] of segments.entries()) {
    const info = await media.probeVideo(path);
    const samples = info.hasAudio ? await media.decodeAudioMono(path) : new Int16Array(0);
    segs.push({ index: i + 1, path: resolve(path), sha256: await sha256File(path), info, hasAudio: info.hasAudio, peak: peakLevel(samples), ...(keepSourceVoice ? { samples } : {}) });
  }
  const first = segs[0].info;
  const width = Math.max(2, Math.round(first.width / 2) * 2); const height = Math.max(2, Math.round(first.height / 2) * 2);
  const fps = Math.round(first.fps) || 24;
  const filmPath = join(out, 'film.mp4');
  await media.concatClips({ inputs: segs.map(s => ({ path: s.path, hasAudio: s.hasAudio, duration: s.info.duration })), outPath: filmPath, width, height, fps });
  const filmInfo = await media.probeVideo(filmPath);

  let sourceClip = null; let sourceInfo = null; let sourceShots = null; let sourceGray = null; let sourceSha = null;
  if (source) {
    sourceSha = await sha256File(source);
    sourceClip = join(out, 'source-range.mp4');
    await media.cutClip(source, sourceClip, { start: sourceStart, end: sourceEnd });
    sourceInfo = await media.probeVideo(sourceClip);
    sourceGray = (await media.decodeFrames(sourceClip, { width: ANALYSIS_WIDTH, height: evenHeight(sourceInfo, ANALYSIS_WIDTH), fps: t.analysisFps })).frames;
    sourceShots = detectShots(sourceGray, t.analysisFps, sourceInfo.duration);
  }
  const filmGray = (await media.decodeFrames(filmPath, { width: ANALYSIS_WIDTH, height: evenHeight(filmInfo, ANALYSIS_WIDTH), fps: t.analysisFps })).frames;
  const filmShots = detectShots(filmGray, t.analysisFps, filmInfo.duration);

  const seams = await checkSeams({ media, segments: segs, sourceCutTimes: sourceShots?.cuts.map(c => c.time) ?? null, outPath: join(out, 'seams.png') });
  const timeScale = sourceInfo ? filmInfo.duration / sourceInfo.duration : 1;
  const shotRows = sourceShots ? judgeShotRows(alignShots(sourceShots.shots, filmShots.shots, FILM_THRESHOLDS, timeScale), FILM_THRESHOLDS, timeScale) : null;
  const frozen = frozenSpans(filmGray, t.analysisFps, sourceGray);
  const nativeFps = Math.round(filmInfo.fps) || fps;
  const nativeGray = (await media.decodeFrames(filmPath, { width: ANALYSIS_WIDTH, height: evenHeight(filmInfo, ANALYSIS_WIDTH), fps: nativeFps })).frames;
  const glitches = frameGlitches(nativeGray, nativeFps, filmShots.cuts.map(c => c.time));
  const voice = keepSourceVoice ? voiceCheck(segs, await media.decodeAudioMono(sourceClip)) : null;
  const { findings, signal } = evaluateFilm({
    seams, shotRows, sourceShotCount: sourceShots?.shots.length ?? null, filmShotCount: filmShots.shots.length, frozen, glitches,
    segmentsAudio: segs.map(s => ({ index: s.index, hasAudio: s.hasAudio, peak: s.peak })),
    filmDuration: filmInfo.duration, sourceDuration: sourceInfo?.duration ?? null, voice, timeScale
  });

  const rowsForSheet = shotRows ?? filmShots.shots.map(film => ({ source: null, film }));
  const frames = await writeReviewFrames({ media, filmPath, duration: filmInfo.duration, outDir: out });
  const strips = await writeMotionStrips({ media, filmPath, info: filmInfo, shots: filmShots.shots, seams, glitches, outDir: out });
  const timeline = await writeTimeline({ media, filmPath, filmInfo, sourcePath: sourceClip, sourceInfo, outDir: out });
  const shotSheets = await writeShotSheets({ media, rows: rowsForSheet, sourcePath: sourceClip, sourceInfo, filmPath, filmInfo, outDir: out });
  if (sourceClip) {
    await media.renderStack({ inputs: [sourceClip, filmPath], outPath: join(out, 'compare.mp4'), fps, audioFrom: 1,
      frameLimit: Math.ceil(Math.max(sourceInfo.duration, filmInfo.duration) * fps) });
  }

  const report = {
    kind: 'film_compare_report_v1',
    authority: 'advisory_only_user_decides',
    note: '本报告只是帮人看片的线索：能不能用、要不要返工由审片的人决定，不能当作审核通过或据此自动重新生成。',
    thresholdCalibration: t.calibration,
    signal,
    findings,
    film: {
      path: filmPath, duration: round2(filmInfo.duration), width, height, fps,
      segments: segs.map(s => ({ index: s.index, path: s.path, sha256: s.sha256, duration: round2(s.info.duration), width: s.info.width, height: s.info.height, fps: round2(s.info.fps), hasAudio: s.hasAudio, peak: s.peak })),
      cuts: filmShots.cuts, shots: filmShots.shots
    },
    source: source ? { path: resolve(source), sha256: sourceSha, range: { start: sourceStart, end: Number.isFinite(sourceEnd) ? sourceEnd : round2(sourceStart + sourceInfo.duration) }, duration: round2(sourceInfo.duration), cuts: sourceShots.cuts, shots: sourceShots.shots } : null,
    timeScale: round2(timeScale),
    seams, shotRows, frozen, glitches, motion: strips, voice,
    files: {
      film: 'film.mp4（各段按顺序拼好，用于完整看片）',
      ...(sourceClip ? { compare: 'compare.mp4（左原片、右成片，成片声音）', sourceRange: 'source-range.mp4（原片对应的这一段）' } : {}),
      ...(seams.length ? { seams: 'seams.png（每行：左=上一段最后一帧，右=下一段第一帧）' } : {}),
      shots: shotSheets.map(s => `${s.file}（第 ${s.rows[0]}–${s.rows[1]} 行，${sourceClip ? '上原片、下成片' : '成片'}，每镜取中间一帧）`),
      frames: `frames/tNNN.png（每 ${FRAME_STEP} 秒一张原尺寸截图，共 ${frames.length} 张，文件名是秒数）`,
      motion: `motion/*.png（动作连拍：开场、每一镜、每个接缝、每个卡顿疑点，共 ${strips.length} 张；每格的时间见 report.md）`,
      ...(timeline.length ? { timeline: `timeline/tNNN.png（上原片、下成片，每 0.5 秒一格，每张 6 秒，共 ${timeline.length} 张；审片先看这个）` } : {}),
      card: 'card.json（审片卡，填好后运行 film card）'
    },
    humanChecks: FILM_HUMAN_CHECKS
  };
  await writeFile(join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' });
  await writeFile(join(out, 'report.md'), markdown(report), { flag: 'wx' });
  const card = cardTemplate({ check: out.split(/[\\/]/).pop(), duration: round2(filmInfo.duration), hints: cardHints({ seams, frozen, findings, glitches, strips, timeline }) });
  await writeFile(join(out, 'card.json'), `${JSON.stringify(card, null, 2)}
`, { flag: 'wx' });
  return { outDir: out, report };
}
