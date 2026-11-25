import { createHash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import * as ffmpegMedia from '../adapters/ffmpeg-media.js';
import { VIDEO_DIFF_MODES, VIDEO_DIFF_THRESHOLDS, analyzeVideoSourceDiff, edgeMap, findingWindows } from '../domain/video-source-diff.js';

// Offline source-vs-output comparison.  The report is advisory evidence only:
// whether a take is accepted, trimmed or re-run is always the user's decision.

const ANALYSIS_WIDTH = 320;
const COLOR_WIDTH = 160;
const SHEET_WIDTH = 480;
const SHEET_MOMENTS = 8;
const CROP_SIZE = 360;
const CROP_MOMENTS = 4;

export const EYES_ONLY_CHECKS = Object.freeze([
  'crops.png：真实品牌标记（衣服、鞋上的条纹/对勾/星标），即使提示词写了不要 logo',
  'crops.png：手指数量、握持方式、物体穿过手指',
  'crops.png：招牌、屏幕、产品上的文字',
  'crops.png：模型凭空加的道具',
  'sheet.png：换人时开头几帧是否带着参考图的表情；多个镜头间产品、服装、液体颜色是否一致',
  '声音：成片自带的声音是否与画面动作对得上'
]);

export async function sha256File(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

function evenHeight(info, width) {
  return Math.max(2, Math.round((info.height * width) / info.width / 2) * 2);
}

function blit(target, targetWidth, src, srcWidth, srcHeight, x0, y0) {
  for (let y = 0; y < srcHeight; y += 1) {
    target.set(src.subarray(y * srcWidth * 3, (y + 1) * srcWidth * 3), ((y0 + y) * targetWidth + x0) * 3);
  }
}

function pickMoments(count, frames) {
  if (frames <= 1) return [0];
  return Array.from({ length: count }, (_, k) => Math.round((k * (frames - 1)) / (count - 1)));
}

function gray(rgb, pixels) {
  const out = new Uint8Array(pixels);
  for (let p = 0; p < pixels; p += 1) out[p] = (rgb[p * 3] + rgb[p * 3 + 1] + rgb[p * 3 + 2]) / 3;
  return out;
}

/** The two most-changed, detail-weighted windows of one frame (where marks, fingers and letters show up). */
export function changedCropOrigins(sourceRgb, outputRgb, width, height, size) {
  const pixels = width * height;
  const g = gray(outputRgb, pixels);
  const edges = edgeMap(g, width, height);
  const score = new Float32Array(pixels);
  for (let p = 0; p < pixels; p += 1) {
    const k = p * 3;
    const change = (Math.abs(outputRgb[k] - sourceRgb[k]) + Math.abs(outputRgb[k + 1] - sourceRgb[k + 1]) + Math.abs(outputRgb[k + 2] - sourceRgb[k + 2])) / 3;
    score[p] = change * (1 + edges[p] / 64);
  }
  const step = Math.max(1, Math.floor(size / 2));
  const candidates = [];
  for (let y = 0; y + size <= height; y += step) {
    for (let x = 0; x + size <= width; x += step) {
      let sum = 0;
      for (let yy = y; yy < y + size; yy += 4) for (let xx = x; xx < x + size; xx += 4) sum += score[yy * width + xx];
      candidates.push({ sum, x, y });
    }
  }
  candidates.sort((a, b) => b.sum - a.sum);
  const taken = [];
  for (const c of candidates) {
    if (taken.every(t => Math.abs(c.x - t.x) >= size || Math.abs(c.y - t.y) >= size)) taken.push(c);
    if (taken.length === 2) break;
  }
  return taken.map(({ x, y }) => ({ x, y }));
}

async function writeSheet({ media, sourcePath, outputPath, sourceInfo, outputInfo, frames, structure, outPath }) {
  const sh = evenHeight(sourceInfo, SHEET_WIDTH);
  const oh = evenHeight(outputInfo, SHEET_WIDTH);
  const h = Math.min(sh, oh);
  const width = SHEET_WIDTH * SHEET_MOMENTS;
  const sheet = new Uint8Array(width * h * 2 * 3);
  const picks = pickMoments(SHEET_MOMENTS, frames);
  for (const [k, index] of picks.entries()) {
    const s = await media.decodeFrameAt(sourcePath, index, { width: SHEET_WIDTH, height: sh });
    const o = await media.decodeFrameAt(outputPath, index, { width: SHEET_WIDTH, height: oh });
    blit(sheet, width, s.subarray(0, SHEET_WIDTH * h * 3), SHEET_WIDTH, h, k * SHEET_WIDTH, 0);
    blit(sheet, width, o.subarray(0, SHEET_WIDTH * h * 3), SHEET_WIDTH, h, k * SHEET_WIDTH, h);
  }
  await media.writeRgbPng(sheet, width, h * 2, outPath);
  return picks.map(frame => ({ frame, structure: structure[frame] ?? null }));
}

async function writeCrops({ media, sourcePath, outputPath, outputInfo, frames, outPath }) {
  const { width, height } = outputInfo;
  const size = Math.min(CROP_SIZE, width, height);
  const crops = [];
  for (const index of pickMoments(CROP_MOMENTS, frames)) {
    const s = await media.decodeFrameAt(sourcePath, index, { width, height });
    const o = await media.decodeFrameAt(outputPath, index, { width, height });
    for (const { x, y } of changedCropOrigins(s, o, width, height, size)) {
      const pixels = new Uint8Array(size * size * 3);
      for (let yy = 0; yy < size; yy += 1) pixels.set(o.subarray(((y + yy) * width + x) * 3, ((y + yy) * width + x + size) * 3), yy * size * 3);
      crops.push({ frame: index, x, y, size, pixels });
    }
  }
  const cols = Math.min(4, Math.max(1, crops.length));
  const rows = Math.max(1, Math.ceil(crops.length / cols));
  const grid = new Uint8Array(size * cols * size * rows * 3);
  crops.forEach((c, slot) => blit(grid, size * cols, c.pixels, size, size, (slot % cols) * size, Math.floor(slot / cols) * size));
  await media.writeRgbPng(grid, size * cols, size * rows, outPath);
  return crops.map(({ pixels, ...origin }) => origin);
}

export async function runVideoSourceDiffCheck({ sourcePath, outputPath, outDir, mode, context = 12, media = ffmpegMedia }) {
  if (!Object.hasOwn(VIDEO_DIFF_MODES, mode)) throw new TypeError(`--mode must be one of ${Object.keys(VIDEO_DIFF_MODES).join(', ')}`);
  for (const [field, path] of [['source', sourcePath], ['output', outputPath]]) {
    if (typeof path !== 'string' || !existsSync(path)) throw new Error(`${field} video not found: ${path}`);
  }
  if (typeof outDir !== 'string' || !outDir.trim()) throw new TypeError('outDir is required');
  const out = resolve(outDir);
  if (existsSync(out)) throw new Error(`output folder already exists, refusing to overwrite: ${out}`);
  await mkdir(join(out, 'segments'), { recursive: true });

  const [sourceSha256, outputSha256, sourceInfo, outputInfo] = await Promise.all([
    sha256File(sourcePath), sha256File(outputPath), media.probeVideo(sourcePath), media.probeVideo(outputPath)
  ]);
  const fps = sourceInfo.fps;
  const resample = Math.abs(outputInfo.fps - fps) > 0.01 ? fps : undefined;
  const decode = (path, info, width, pixelFormat, rate) => media.decodeFrames(path, { width, height: evenHeight(info, width), pixelFormat, fps: rate });
  const analysis = analyzeVideoSourceDiff({
    mode,
    source: await decode(sourcePath, sourceInfo, ANALYSIS_WIDTH, 'gray'),
    output: await decode(outputPath, outputInfo, ANALYSIS_WIDTH, 'gray', resample),
    sourceColor: await decode(sourcePath, sourceInfo, COLOR_WIDTH, 'rgb'),
    outputColor: await decode(outputPath, outputInfo, COLOR_WIDTH, 'rgb', resample)
  });

  const n = analysis.framesCompared;
  const audioFrom = outputInfo.hasAudio ? 1 : undefined;
  const segments = [];
  for (const [i, w] of findingWindows(analysis.findings, n, context).entries()) {
    const file = `segments/segment-${String(i + 1).padStart(2, '0')}-frames-${w.start}-${w.end}.mp4`;
    await media.renderStack({ inputs: [sourcePath, outputPath], outPath: join(out, file), startFrame: w.start, endFrame: w.end, fps, audioFrom });
    segments.push({ file, startFrame: w.start, endFrame: w.end, startSec: Number((w.start / fps).toFixed(3)), endSec: Number(((w.end + 1) / fps).toFixed(3)), kinds: w.kinds, layout: '左：原片，右：成片' });
  }
  await media.renderStack({ inputs: [sourcePath, outputPath], outPath: join(out, 'compare.mp4'), fps, audioFrom, frameLimit: Math.max(sourceInfo.frames, outputInfo.frames, n) });
  const sheet = await writeSheet({ media, sourcePath, outputPath, sourceInfo, outputInfo, frames: n, structure: analysis.structurePerFrame, outPath: join(out, 'sheet.png') });
  const crops = await writeCrops({ media, sourcePath, outputPath, outputInfo, frames: n, outPath: join(out, 'crops.png') });

  const report = {
    kind: 'video_source_diff_report_v1',
    authority: 'advisory_only_user_decides',
    note: '本报告只供参考：是否接受、是否裁剪、是否重跑都由用户决定，不得写入审核结论或据此自动操作。',
    thresholdCalibration: VIDEO_DIFF_THRESHOLDS.calibration,
    method: 'adapted from scenario-alter alter_check.py (MIT, Scenario Labs)',
    source: { path: sourcePath, sha256: sourceSha256, ...sourceInfo },
    output: { path: outputPath, sha256: outputSha256, ...outputInfo },
    ...analysis,
    segments,
    files: { compare: 'compare.mp4（左原片、右成片，成片声音）', sheet: 'sheet.png（上原片、下成片，8 个时刻）', crops: 'crops.png（成片改动最大处的 100% 裁切）' },
    sheetMoments: sheet,
    cropOrigins: crops,
    eyesOnlyChecks: EYES_ONLY_CHECKS
  };
  await writeFile(join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' });
  return { outDir: out, report };
}
