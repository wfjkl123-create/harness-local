import { spawn } from 'node:child_process';

// Local ffmpeg/ffprobe calls for Recipe A. Argument arrays only (no shell), no network.

function run(executable, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    const out = []; const err = [];
    child.stdout.on('data', chunk => out.push(chunk));
    child.stderr.on('data', chunk => err.push(chunk));
    child.on('error', error => reject(new Error(`${executable} could not start: ${error.message}`)));
    child.on('close', code => {
      const stderr = Buffer.concat(err).toString('utf8');
      if (code !== 0) reject(new Error(`${executable} exited ${code}: ${stderr.trim().slice(-600)}`));
      else resolve({ stdout: Buffer.concat(out).toString('utf8'), stderr });
    });
  });
}

export async function probe(path) {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path]);
  const info = JSON.parse(stdout);
  const video = info.streams?.find(s => s.codec_type === 'video');
  if (!video) throw new Error(`no video stream in ${path}`);
  return { duration: Number(info.format?.duration ?? 0), width: video.width, height: video.height, hasAudio: info.streams.some(s => s.codec_type === 'audio') };
}

export async function detectCuts(path, threshold = 0.3) {
  const { stderr } = await run('ffmpeg', ['-hide_banner', '-nostdin', '-i', path, '-vf', `select='gt(scene,${threshold})',showinfo`, '-an', '-f', 'null', '-']);
  return [...stderr.matchAll(/pts_time:([0-9.]+)/g)].map(m => Number(m[1]));
}

export async function detectSilences(path, { noiseDb = -35, minSeconds = 0.3 } = {}) {
  const { stderr } = await run('ffmpeg', ['-hide_banner', '-nostdin', '-i', path, '-af', `silencedetect=n=${noiseDb}dB:d=${minSeconds}`, '-vn', '-f', 'null', '-']);
  const starts = [...stderr.matchAll(/silence_start: ([0-9.]+)/g)].map(m => Number(m[1]));
  const ends = [...stderr.matchAll(/silence_end: ([0-9.]+)/g)].map(m => Number(m[1]));
  return starts.slice(0, ends.length).map((start, i) => [start, ends[i]]);
}

export async function cutSegment(path, start, duration, outPath) {
  await run('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-ss', String(start), '-t', String(duration), '-i', path,
    '-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', outPath]);
}

export async function cutAudioMp3(path, start, duration, outPath) {
  await run('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-ss', String(start), '-t', String(duration), '-i', path, '-vn', '-c:a', 'libmp3lame', '-b:a', '192k', outPath]);
}

export async function grabFrame(path, time, outPath) {
  await run('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-ss', String(time), '-i', path, '-frames:v', '1', '-q:v', '2', outPath]);
}

/** rows: array of arrays of image paths (null = black placeholder). Every cell is scaled to cellWidth×cellHeight. */
export async function composeGrid(rows, outPath, { cellWidth = 360, cellHeight = 640 } = {}) {
  const args = ['-v', 'error', '-nostdin', '-y'];
  const cells = rows.flat();
  for (const cell of cells) {
    if (cell) args.push('-i', cell);
    else args.push('-f', 'lavfi', '-i', `color=c=black:s=${cellWidth}x${cellHeight}`);
  }
  const scaled = cells.map((_, i) => `[${i}:v]scale=${cellWidth}:${cellHeight}:force_original_aspect_ratio=decrease,pad=${cellWidth}:${cellHeight}:(ow-iw)/2:(oh-ih)/2:color=white,setsar=1[c${i}]`);
  const columns = rows[0].length;
  const layout = cells.map((_, i) => `${(i % columns) * cellWidth}_${Math.floor(i / columns) * cellHeight}`).join('|');
  const stack = cells.length === 1 ? '[c0]copy[out]' : `${cells.map((_, i) => `[c${i}]`).join('')}xstack=inputs=${cells.length}:layout=${layout}:fill=white[out]`;
  args.push('-filter_complex', [...scaled, stack].join(';'), '-map', '[out]', '-frames:v', '1', '-q:v', '3', outPath);
  await run('ffmpeg', args);
}
