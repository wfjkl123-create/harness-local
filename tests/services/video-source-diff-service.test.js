import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ffmpegAvailable, probeVideo } from '../../src/adapters/ffmpeg-media.js';
import { runVideoSourceDiffCheck } from '../../src/services/video-source-diff-service.js';
import { buildVideoVersionsReel } from '../../src/services/video-versions-reel-service.js';

const hasFfmpeg = await ffmpegAvailable();

function ffmpeg(args) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', ...args], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
}

async function fixtures() {
  const dir = await mkdtemp(join(tmpdir(), 'video-diff-'));
  const src = join(dir, 'src.mp4'); const swap = join(dir, 'swap.mp4'); const out = join(dir, 'out.mp4');
  ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=24:duration=2', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', src]);
  ffmpeg(['-i', src, '-vf', 'drawbox=x=280:y=140:w=80:h=80:color=red@1:t=fill', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'copy', swap]);
  ffmpeg(['-i', swap, '-f', 'lavfi', '-i', 'mandelbrot=size=640x360:rate=24', '-filter_complex',
    '[0:v]trim=end_frame=40,setpts=PTS-STARTPTS[a];[1:v]trim=end_frame=8,setpts=PTS-STARTPTS,format=yuv420p[b];[a][b]concat=n=2:v=1:a=0[v]',
    '-map', '[v]', '-map', '0:a', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'copy', out]);
  return { dir, src, swap, out };
}

test('diff check writes advisory report, segment clips and eye-check images without touching inputs', { skip: !hasFfmpeg && 'ffmpeg not installed' }, async () => {
  const f = await fixtures();
  try {
    const qa = join(f.dir, 'qa');
    const { report } = await runVideoSourceDiffCheck({ sourcePath: f.src, outputPath: f.out, outDir: qa, mode: 'swap' });
    assert.equal(report.authority, 'advisory_only_user_decides');
    assert.match(report.thresholdCalibration, /uncalibrated/);
    assert.match(report.source.sha256, /^[a-f0-9]{64}$/);
    const tail = report.findings.find(x => x.kind === 'tail_drift');
    assert.ok(tail, JSON.stringify(report.findings));
    assert.equal(report.outputFrames, 48, 'the output is never trimmed');
    assert.ok(report.segments.length >= 1);
    for (const s of report.segments) {
      const info = await probeVideo(join(qa, s.file));
      assert.equal(info.frames, s.endFrame - s.startFrame + 1);
      assert.equal(info.hasAudio, true, 'segment keeps the output sound');
    }
    for (const name of ['compare.mp4', 'sheet.png', 'crops.png', 'report.json']) assert.ok(existsSync(join(qa, name)), name);
    const saved = JSON.parse(await readFile(join(qa, 'report.json'), 'utf8'));
    assert.equal(saved.kind, 'video_source_diff_report_v1');
    await assert.rejects(runVideoSourceDiffCheck({ sourcePath: f.src, outputPath: f.out, outDir: qa, mode: 'swap' }), /refusing to overwrite/);
  } finally {
    await rm(f.dir, { recursive: true, force: true });
  }
});

test('versions reel stacks source and versions on one clock and refuses to overwrite', { skip: !hasFfmpeg && 'ffmpeg not installed' }, async () => {
  const f = await fixtures();
  try {
    const reel = join(f.dir, 'reel.mp4');
    const { legend } = await buildVideoVersionsReel({ sourcePath: f.src, versions: [f.swap, f.out], labels: ['第一遍', '第二遍'], outPath: reel });
    assert.deepEqual(legend.panels.map(p => p.label), ['原片', '第一遍', '第二遍']);
    const info = await probeVideo(reel);
    assert.equal(info.frames, 48);
    assert.equal(info.hasAudio, true);

    const grid = join(f.dir, 'grid.mp4');
    await buildVideoVersionsReel({ sourcePath: f.src, versions: [f.swap, f.out, f.swap, f.out], outPath: grid, audioFrom: '2' });
    const g = await probeVideo(grid);
    assert.equal(g.frames, 48);
    assert.ok(g.height > 480, 'five panels use two rows');

    const noSource = join(f.dir, 'nosource.mp4');
    const r = await buildVideoVersionsReel({ sourcePath: f.src, versions: [f.swap, f.out], outPath: noSource, withSource: false });
    assert.equal(r.legend.panels.length, 2, 'source audio does not add a panel');

    await assert.rejects(buildVideoVersionsReel({ sourcePath: f.src, versions: [f.out], outPath: reel }), /refusing to overwrite/);
  } finally {
    await rm(f.dir, { recursive: true, force: true });
  }
});
