import { spawn } from 'node:child_process';

// Local ffmpeg/ffprobe access for offline comparison tools.  Argument arrays
// only (never a shell), no network, binary stdout kept as Buffers.

function run(executable, args, { input } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { shell: false, stdio: ['pipe', 'pipe', 'pipe'] });
    const out = []; const err = [];
    child.stdout.on('data', chunk => out.push(chunk));
    child.stderr.on('data', chunk => err.push(chunk));
    child.on('error', error => reject(new Error(`${executable} could not start: ${error.message}`)));
    child.on('close', code => {
      const stderr = Buffer.concat(err).toString('utf8').trim();
      if (code !== 0) reject(new Error(`${executable} exited ${code}: ${stderr.slice(-800)}`));
      else resolve(Buffer.concat(out));
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

function rate(value) {
  const [a, b] = String(value ?? '').split('/').map(Number);
  return b ? a / b : a || 0;
}

export async function ffmpegAvailable() {
  try { await run('ffmpeg', ['-hide_banner', '-version']); await run('ffprobe', ['-hide_banner', '-version']); return true; }
  catch { return false; }
}

export async function probeVideo(path) {
  const raw = await run('ffprobe', ['-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json', path]);
  const info = JSON.parse(raw.toString('utf8'));
  const video = info.streams?.find(s => s.codec_type === 'video');
  if (!video) throw new Error(`no video stream in ${path}`);
  const rotation = Math.abs(Number(video.tags?.rotate ?? video.side_data_list?.find(d => d.rotation !== undefined)?.rotation ?? 0)) % 180;
  const [width, height] = rotation === 90 ? [video.height, video.width] : [video.width, video.height];
  return {
    width, height,
    fps: rate(video.avg_frame_rate) || rate(video.r_frame_rate),
    frames: Number(video.nb_read_frames ?? video.nb_frames ?? 0),
    duration: Number(info.format?.duration ?? video.duration ?? 0),
    hasAudio: info.streams.some(s => s.codec_type === 'audio')
  };
}

/** Decode every stored frame (no duplicates/drops) scaled to `width`. */
export async function decodeFrames(path, { width, height, pixelFormat = 'gray', fps, limit, start = 0, duration } = {}) {
  const channels = pixelFormat === 'gray' ? 1 : 3;
  const filters = [`scale=${width}:${height}:flags=area`];
  if (fps) filters.unshift(`fps=${fps}`);
  const sync = fps ? [] : ['-fps_mode', 'passthrough'];
  const raw = await run('ffmpeg', ['-v', 'error', '-nostdin', ...(start > 0 ? ['-ss', String(start)] : []), ...(duration ? ['-t', String(duration)] : []), '-i', path, '-vf', filters.join(','), ...sync, ...(limit ? ['-frames:v', String(limit)] : []),
    '-f', 'rawvideo', '-pix_fmt', pixelFormat === 'gray' ? 'gray' : 'rgb24', '-']);
  const size = width * height * channels;
  const frames = [];
  for (let offset = 0; offset + size <= raw.length; offset += size) frames.push(new Uint8Array(raw.buffer, raw.byteOffset + offset, size));
  return { width, height, frames };
}

export async function decodeFrameAt(path, index, { width, height }) {
  const raw = await run('ffmpeg', ['-v', 'error', '-nostdin', '-i', path, '-vf', `select=eq(n\\,${index}),scale=${width}:${height}`,
    '-fps_mode', 'passthrough', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  return new Uint8Array(raw.buffer, raw.byteOffset, width * height * 3);
}

export async function writeRgbPng(rgb, width, height, outPath) {
  await run('ffmpeg', ['-v', 'error', '-nostdin', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${width}x${height}`, '-i', '-',
    '-frames:v', '1', '-n', outPath], { input: Buffer.from(rgb.buffer, rgb.byteOffset, rgb.byteLength) });
}

/**
 * Stack several clips side by side (or in a two-row grid), each scaled to the
 * same height, optionally cut to a frame window, keeping one chosen audio
 * track.  Shorter clips hold their last frame so every panel runs on one clock.
 */
export async function renderStack({ inputs, panelCount = inputs.length, outPath, panelHeight = 480, startFrame, endFrame, fps, audioFrom, frameLimit }) {
  const args = ['-v', 'error', '-nostdin'];
  for (const input of inputs) args.push('-i', input);
  const window = Number.isInteger(startFrame) && Number.isInteger(endFrame);
  const panels = inputs.slice(0, panelCount);
  const parts = panels.map((_, i) => {
    const cut = window ? `trim=start_frame=${startFrame}:end_frame=${endFrame + 1},` : '';
    // fps first so frame indexes in the trim are counted on the source clock
    return `[${i}:v]fps=${fps},${cut}setpts=PTS-STARTPTS,scale=-2:${panelHeight},setsar=1,tpad=stop_mode=clone:stop_duration=600[v${i}]`;
  });
  const labels = panels.map((_, i) => `[v${i}]`).join('');
  let layout;
  if (panels.length === 1) layout = `${labels}null[vs]`;
  else if (panels.length <= 4) layout = `${labels}hstack=inputs=${panels.length}:shortest=1[vs]`;
  else {
    const cols = Math.ceil(panels.length / 2);
    const positions = panels.map((_, i) => {
      const col = i % cols; const row = Math.floor(i / cols);
      const x = col === 0 ? '0' : Array.from({ length: col }, (_, k) => `w${k}`).join('+');
      const y = row === 0 ? '0' : 'h0';
      return `${x}_${y}`;
    }).join('|');
    layout = `${labels}xstack=inputs=${panels.length}:layout=${positions}:fill=black:shortest=1[vs]`;
  }
  const filters = [...parts, layout];
  const maps = ['-map', '[vs]'];
  if (Number.isInteger(audioFrom)) {
    const cut = window ? `atrim=start=${startFrame / fps}:end=${(endFrame + 1) / fps},` : '';
    filters.push(`[${audioFrom}:a]${cut}asetpts=PTS-STARTPTS[as]`);
    maps.push('-map', '[as]', '-c:a', 'aac', '-b:a', '160k');
  }
  // the longest real clip bounds the result; tpad clones would otherwise run on
  const frames = window ? endFrame - startFrame + 1 : frameLimit;
  if (!Number.isInteger(frames) || frames < 1) throw new TypeError('renderStack needs a frame window or frameLimit');
  const limit = ['-frames:v', String(frames)];
  args.push('-filter_complex', filters.join(';'), ...maps, ...limit, '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', '-n', outPath);
  await run('ffmpeg', args);
}

/** Mono signed 16-bit PCM of the first audio stream (empty when there is none). */
export async function decodeAudioMono(path, { sampleRate = 16000 } = {}) {
  const raw = await run('ffmpeg', ['-v', 'error', '-nostdin', '-i', path, '-vn', '-ac', '1', '-ar', String(sampleRate), '-f', 's16le', '-']);
  return new Int16Array(raw.buffer, raw.byteOffset, Math.floor(raw.length / 2));
}

/** One PNG of frames taken every `step` seconds, tiled `cols` wide (no text overlay). */
export async function renderContactSheet(path, outPath, { step = 0.5, width = 160, cols = 10, count }) {
  const rows = Math.max(1, Math.ceil(count / cols));
  await run('ffmpeg', ['-v', 'error', '-nostdin', '-i', path, '-vf', `fps=${1 / step},scale=${width}:-2,tile=${cols}x${rows}`,
    '-frames:v', '1', '-update', '1', '-n', outPath]);
}

/** One RGB frame at a time offset (seconds, or negative = from the end), scaled to width x height. */
export async function decodeFrameAtTime(path, seconds, { width, height }) {
  // From the end: decode the tail and keep its very last frame (a tiny -sseof can land past the last frame).
  const fromEnd = seconds < 0;
  const seek = fromEnd ? ['-sseof', String(Math.min(seconds, -1))] : ['-ss', String(seconds)];
  const raw = await run('ffmpeg', ['-v', 'error', '-nostdin', ...seek, '-i', path, '-vf', `scale=${width}:${height}:flags=area`,
    ...(fromEnd ? [] : ['-frames:v', '1']), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  const size = width * height * 3;
  if (raw.length < size) throw new Error(`no frame at ${seconds}s in ${path}`);
  const offset = fromEnd ? Math.floor(raw.length / size) * size - size : 0;
  return new Uint8Array(raw.buffer, raw.byteOffset + offset, size);
}

/** Re-encode [start, end) seconds of a clip (accurate seek, sound kept when present). */
export async function cutClip(path, outPath, { start = 0, end } = {}) {
  const range = ['-ss', String(start), ...(Number.isFinite(end) ? ['-to', String(end)] : [])];
  await run('ffmpeg', ['-v', 'error', '-nostdin', '-i', path, ...range, '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '160k', '-n', outPath]);
}

/**
 * Join clips end to end on one frame size and frame rate (letterboxed, never
 * stretched).  A clip without sound gets silence of its own length so the
 * sound stays in step with the picture.
 */
export async function concatClips({ inputs, outPath, width, height, fps }) {
  if (!inputs.length) throw new TypeError('concatClips needs at least one input');
  const args = ['-v', 'error', '-nostdin'];
  for (const input of inputs) args.push('-i', input.path);
  const silent = inputs.map((input, i) => (input.hasAudio ? null : i)).filter(i => i !== null);
  silent.forEach(i => args.push('-f', 'lavfi', '-t', String(inputs[i].duration), '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000'));
  const parts = []; const labels = [];
  inputs.forEach((input, i) => {
    parts.push(`[${i}:v]fps=${fps},scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,setpts=PTS-STARTPTS[v${i}]`);
    const audioIndex = input.hasAudio ? i : inputs.length + silent.indexOf(i);
    parts.push(`[${audioIndex}:a]aresample=48000,aformat=channel_layouts=stereo,apad,atrim=duration=${input.duration},asetpts=PTS-STARTPTS[a${i}]`);
    labels.push(`[v${i}][a${i}]`);
  });
  parts.push(`${labels.join('')}concat=n=${inputs.length}:v=1:a=1[v][a]`);
  args.push('-filter_complex', parts.join(';'), '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '160k', '-n', outPath);
  await run('ffmpeg', args);
}

/**
 * Join frame ranges [from, to) of generated clips into one clip, picture and its own
 * generated sound cut at the same frame boundaries (no sound is added or replaced).
 * All parts share one size; nothing is rescaled. Each part is cut on its own frame clock
 * (part.fps, default fps) and then conformed to the output fps, so 24 fps and 30 fps
 * generations can be joined (2026-11-24 果冻文胸: Seedance 24 fps + Wan 30 fps).
 */
export async function spliceFrames({ parts, fps, outPath }) {
  if (!parts.length) throw new TypeError('spliceFrames needs at least one part');
  const args = ['-v', 'error', '-nostdin'];
  for (const part of parts) args.push('-i', part.path);
  const filters = []; const labels = [];
  parts.forEach((part, i) => {
    const partFps = part.fps ?? fps;
    const conform = Math.abs(partFps - fps) > 0.01 ? `,fps=${fps}` : '';
    filters.push(`[${i}:v]trim=start_frame=${part.from}:end_frame=${part.to},setpts=PTS-STARTPTS${conform}[v${i}]`);
    filters.push(`[${i}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=start=${(part.from / partFps).toFixed(6)}:end=${(part.to / partFps).toFixed(6)},asetpts=PTS-STARTPTS[a${i}]`);
    labels.push(`[v${i}][a${i}]`);
  });
  filters.push(`${labels.join('')}concat=n=${parts.length}:v=1:a=1[v][a]`);
  args.push('-filter_complex', filters.join(';'), '-map', '[v]', '-map', '[a]', '-r', String(fps), '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '192k', '-n', outPath);
  await run('ffmpeg', args);
}

/** Single frame at a time offset (seconds) or from the end (negative), written as PNG. */
export async function extractFramePng(path, outPath, seconds) {
  const seek = seconds < 0 ? ['-sseof', String(seconds)] : ['-ss', String(seconds)];
  await run('ffmpeg', ['-v', 'error', '-nostdin', ...seek, '-i', path, '-frames:v', '1', '-update', '1', '-y', outPath]);
}

/**
 * Whole-frame pixel mosaic of [start, end) seconds, picture only (for a canvas depth
 * extraction when LibTV refuses the plain source).  `filter` comes from mosaicFilter().
 */
export async function mosaicClip(path, outPath, { filter, start = 0, end } = {}) {
  const range = ['-ss', String(start), ...(Number.isFinite(end) ? ['-to', String(end)] : [])];
  await run('ffmpeg', ['-v', 'error', '-nostdin', '-i', path, ...range, '-vf', filter, '-an',
    '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', '-n', outPath]);
}

/** One mosaic still at `seconds` (pose/framing reference for a keyframe). */
export async function mosaicFramePng(path, outPath, seconds, { filter }) {
  await run('ffmpeg', ['-v', 'error', '-nostdin', '-ss', String(seconds), '-i', path, '-frames:v', '1', '-vf', filter, '-update', '1', '-n', outPath]);
}
