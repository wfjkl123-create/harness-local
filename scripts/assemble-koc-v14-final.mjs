#!/usr/bin/env node
/* Assemble the already generated, source-timed V14 replacements without
 * submitting any generation. The source audio is stream-copied verbatim. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';

const project = resolve(process.argv[2] ?? 'projects/koc-unboxing-2w-face-replace-001');
const source = join(project, 'brief/reference/source-unboxing-2w-5759bf5e2e4a.mp4');
const work = join(project, 'work/koc-v14-final-assembly-20260907');
const output = join(project, 'deliverables/开头开箱-2W点赞-换脸换产品-最终成片-480p.mp4');

const generated = relative => join(project, 'work/libtv-workspace-7292045-unique-video-downloads', relative);
const timeline = [
  { id: 'SOURCE-001', kind: 'source', start: 0, end: 21 },
  { id: 'AR001', kind: 'generated', start: 21, end: 384, path: generated('010/KOC-V14-AR001-480P.mp4') },
  { id: 'AR002_BR001A_BR001B', kind: 'generated', start: 384, end: 790, path: generated('005/KOC-V14-AR002_BR001A_BR001B-480P.mp4') },
  { id: 'AR003_BR001C', kind: 'generated', start: 790, end: 1078, path: generated('014/KOC-V14-AR003_BR001C-480P.mp4') },
  { id: 'AR004', kind: 'generated', start: 1078, end: 1423, path: generated('013/KOC-V14-AR004-480P.mp4') },
  { id: 'SOURCE-002', kind: 'source', start: 1423, end: 1529 },
  { id: 'AR005', kind: 'generated', start: 1529, end: 1682, path: generated('007/KOC-V14-AR005-480P.mp4') },
  { id: 'BR003_AR006', kind: 'generated', start: 1682, end: 2064, path: generated('011/KOC-V14-BR003_AR006-480P.mp4') },
  { id: 'SOURCE-003', kind: 'source', start: 2064, end: 2173 },
  { id: 'AR007', kind: 'generated', start: 2173, end: 2399, path: generated('001/KOC-V14-AR007-480P.mp4') }
];

function run(command, args) {
  return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}
function sha256(path) {
  return new Promise((resolveHash, reject) => {
    const hash = createHash('sha256');
    createReadStream(path).on('data', chunk => hash.update(chunk)).on('error', reject).on('end', () => resolveHash(hash.digest('hex')));
  });
}
function audioHash(path) {
  const text = run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-i', path, '-map', '0:a:0', '-c', 'copy', '-f', 'hash', '-hash', 'sha256', '-']);
  const match = text.match(/SHA256=([a-f0-9]{64})/i);
  if (!match) throw new Error(`could not hash audio for ${path}`);
  return match[1].toLowerCase();
}
function probe(path) {
  return JSON.parse(run('ffprobe', ['-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json', path]));
}

if (existsSync(output)) throw new Error(`refusing to overwrite existing output: ${output}`);
for (const piece of timeline) if (piece.kind === 'generated' && !existsSync(piece.path)) throw new Error(`missing generated candidate: ${piece.path}`);
mkdirSync(work, { recursive: true });
mkdirSync(dirname(output), { recursive: true });

const normalized = [];
for (const [index, piece] of timeline.entries()) {
  const frames = piece.end - piece.start;
  const target = join(work, `${String(index + 1).padStart(3, '0')}-${piece.id}.mp4`);
  if (existsSync(target)) throw new Error(`refusing to overwrite existing part: ${target}`);
  const input = piece.kind === 'source' ? source : piece.path;
  const trim = piece.kind === 'source' ? `trim=start_frame=${piece.start}:end_frame=${piece.end}` : `fps=30,trim=start_frame=0:end_frame=${frames}`;
  const filter = `${trim},setpts=PTS-STARTPTS,scale=480:854:force_original_aspect_ratio=increase,crop=480:854,setsar=1`;
  run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-n', '-i', input, '-an', '-vf', filter, '-frames:v', String(frames), '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', target]);
  const video = probe(target).streams.find(stream => stream.codec_type === 'video');
  if (Number(video?.nb_read_frames) !== frames || Number(video?.width) !== 480 || Number(video?.height) !== 854) throw new Error(`${piece.id} normalization verification failed`);
  normalized.push({ ...piece, frames, target });
}
if (normalized.reduce((sum, piece) => sum + piece.frames, 0) !== 2399) throw new Error('timeline does not cover exactly 2399 source frames');
const concat = join(work, 'timeline.ffconcat');
writeFileSync(concat, `${normalized.map(piece => `file '${piece.target.replaceAll("'", "'\\''")}'`).join('\n')}\n`);
run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-n', '-f', 'concat', '-safe', '0', '-i', concat, '-i', source, '-map', '0:v:0', '-map', '1:a:0', '-frames:v', '2399', '-c:v', 'copy', '-c:a', 'copy', '-movflags', '+faststart', output]);
const finalProbe = probe(output);
const finalVideo = finalProbe.streams.find(stream => stream.codec_type === 'video');
const finalAudio = finalProbe.streams.filter(stream => stream.codec_type === 'audio');
const sourceAudioSha256 = audioHash(source);
const finalAudioSha256 = audioHash(output);
if (Number(finalVideo?.nb_read_frames) !== 2399 || Number(finalVideo?.width) !== 480 || Number(finalVideo?.height) !== 854 || finalAudio.length !== 1 || sourceAudioSha256 !== finalAudioSha256) throw new Error('final verification failed');
const audit = { schemaVersion: 1, kind: 'koc_v14_final_assembly_audit', status: 'PASS', source, output, outputSha256: await sha256(output), sourceAudioSha256, finalAudioSha256, audioIntegrity: 'PASS', frameCount: 2399, resolution: '480x854', timeline: normalized.map(piece => ({ id: piece.id, kind: piece.kind, sourceFrameRange: [piece.start, piece.end], frames: piece.frames, input: piece.kind === 'source' ? source : piece.path })) };
const auditPath = join(work, 'assembly-audit.json');
writeFileSync(auditPath, `${JSON.stringify(audit, null, 2)}\n`);
console.log(JSON.stringify({ output, auditPath, outputSha256: audit.outputSha256, sourceAudioSha256, finalAudioSha256 }, null, 2));
