import { readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { probeVideo, decodeFrames, decodeAudioMono, renderContactSheet } from '../adapters/ffmpeg-media.js';
import { sha256File } from '../storage/checksum.js';
import { writeJsonAtomic } from '../storage/json-store.js';
import { frameDiffs, detectHardCuts, fastMotionSpans, activitySpans, planSegments, riskChecklist, attachTranscript, markSuspectCuts } from '../domain/source-inventory.js';
import { rmsEnvelope } from '../domain/chain-qc.js';
import { insideProject, safeKey } from './source-chain-paths.js';

const FPS = 30;

function transcriptLines(json) {
  const segments = Array.isArray(json) ? json : json?.segments;
  return Array.isArray(segments) ? segments : [];
}

/**
 * 原片体检: hard cuts, fast-motion spans, sound activity, a ≤maxSeconds chunk plan
 * and a human risk checklist, plus a contact sheet.  Read-only for the source.
 */
export async function sourceInventory(root, { source, name, transcript, maxSeconds = 10, minSeconds = 4 }, media = { probeVideo, decodeFrames, decodeAudioMono, renderContactSheet, sha256File }) {
  safeKey(name, 'name');
  const sourcePath = insideProject(root, source);
  const info = await media.probeVideo(sourcePath);
  const { frames } = await media.decodeFrames(sourcePath, { width: 96, height: 170, fps: FPS });
  const diffs = frameDiffs(frames);
  const cuts = detectHardCuts(diffs, FPS);
  const fast = fastMotionSpans(diffs, FPS);
  let speech = [];
  if (info.hasAudio) {
    const samples = await media.decodeAudioMono(sourcePath, { sampleRate: 16000 });
    speech = activitySpans(rmsEnvelope(samples, 16000, 20), 0.02);
  }
  let segments = planSegments({ duration: info.duration, fps: FPS, diffs, cuts: cuts.cuts, fast, speech, maxSeconds, minSeconds });
  if (transcript) segments = attachTranscript(segments, transcriptLines(JSON.parse(await readFile(insideProject(root, transcript), 'utf8'))));
  const outDir = `inventory/${name}`;
  const sheetRel = `${outDir}/contact-sheet-0.5s.png`;
  await mkdir(dirname(insideProject(root, sheetRel)), { recursive: true });
  const count = Math.ceil(info.duration / 0.5);
  await media.renderContactSheet(sourcePath, insideProject(root, sheetRel), { step: 0.5, width: 160, cols: 10, count });
  const result = {
    kind: 'source_inventory',
    source: { path: source, sha256: await media.sha256File(sourcePath), duration: info.duration, fps: info.fps, width: info.width, height: info.height, hasAudio: info.hasAudio },
    hardCuts: { ...cuts, cuts: markSuspectCuts(cuts.cuts, fast) },
    fastMotion: fast,
    soundActivity: speech,
    segments,
    riskChecklist: riskChecklist(),
    contactSheet: { path: sheetRel, stepSeconds: 0.5, columns: 10, note: '第 n 格（从 0 数）= n×0.5 秒' },
    nextSteps: [
      '人工逐帧复核 hardCuts（排除手/物体划过）',
      '填 riskChecklist 每项 findings（说话人、配饰、他人的手、推镜、字幕、撩衣/触碰）',
      '有 fastMotion 跨分段点时挪开分段点',
      '在最难的一段做能力探针（capability-probe record），通过后再批量'
    ]
  };
  await writeJsonAtomic(insideProject(root, `${outDir}/inventory.json`), result);
  return { ...result, written: `${outDir}/inventory.json` };
}
