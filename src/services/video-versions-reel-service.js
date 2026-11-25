import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import * as ffmpegMedia from '../adapters/ffmpeg-media.js';
import { sha256File } from './video-source-diff-service.js';

// Lays several versions of one source take (re-runs, or different changes to
// the same take) next to each other on one clock, optionally with the source
// as the first panel.  Reads finished files only; never triggers generation.

export async function buildVideoVersionsReel({ sourcePath, versions, labels = [], outPath, withSource = true, audioFrom = 'source', media = ffmpegMedia }) {
  if (!Array.isArray(versions) || versions.length < 1) throw new TypeError('at least one --version is required');
  if (versions.length + (withSource ? 1 : 0) > 8) throw new TypeError('at most 8 panels (source included)');
  const inputs = [...(withSource ? [sourcePath] : []), ...versions];
  for (const path of [sourcePath, ...versions]) if (typeof path !== 'string' || !existsSync(path)) throw new Error(`video not found: ${path}`);
  const out = resolve(outPath);
  const legendPath = out.replace(/\.[^./]+$/, '') + '.legend.json';
  for (const path of [out, legendPath]) if (existsSync(path)) throw new Error(`refusing to overwrite: ${path}`);

  const sourceInfo = await media.probeVideo(sourcePath);
  const infos = await Promise.all(versions.map(path => media.probeVideo(path)));
  const panels = inputs.map((path, i) => {
    const isSource = withSource && i === 0;
    const v = isSource ? -1 : i - (withSource ? 1 : 0);
    const info = isSource ? sourceInfo : infos[v];
    return { panel: i + 1, path, label: isSource ? '原片' : (labels[v] ?? `版本 ${v + 1}`), frames: info.frames, hasAudio: info.hasAudio,
      frameDelta: info.frames - sourceInfo.frames };
  });

  let audioIndex;
  if (audioFrom === 'source') {
    if (!sourceInfo.hasAudio) throw new Error('source has no audio; choose a version with --audio-from <n>');
    audioIndex = withSource ? 0 : versions.length; // when the source is not a panel, add it as an extra input
    if (!withSource) inputs.push(sourcePath);
  } else if (audioFrom !== 'none') {
    const n = Number(audioFrom);
    if (!Number.isInteger(n) || n < 1 || n > versions.length) throw new TypeError(`--audio-from must be source, none or 1..${versions.length}`);
    if (!infos[n - 1].hasAudio) throw new Error(`version ${n} has no audio`);
    audioIndex = n - 1 + (withSource ? 1 : 0);
  }

  await media.renderStack({
    inputs,
    panelCount: panels.length,
    outPath: out,
    fps: sourceInfo.fps,
    audioFrom: audioIndex,
    frameLimit: Math.max(...panels.map(p => p.frames))
  });

  const legend = {
    kind: 'video_versions_reel_v1',
    authority: 'advisory_only_user_decides',
    reel: out,
    layout: panels.length <= 4 ? '从左到右' : '两行，从左到右、从上到下',
    audio: audioFrom === 'source' ? '原片声音' : audioFrom === 'none' ? '无声' : `版本 ${audioFrom} 的声音`,
    panels: await Promise.all(panels.map(async p => ({ ...p, sha256: await sha256File(p.path) }))),
    notes: panels.some(p => p.frameDelta !== 0) ? ['有版本与原片帧数不同：较短的版本最后一帧会停住，对照时注意'] : []
  };
  await writeFile(legendPath, `${JSON.stringify(legend, null, 2)}\n`, { flag: 'wx' });
  return { reel: out, legendPath, legend };
}
