import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ffmpegAvailable, probeVideo } from '../../src/adapters/ffmpeg-media.js';
import { runFilmCompare } from '../../src/services/film-compare-service.js';
import { runFilmCompareCommand } from '../../src/commands/film-compare.js';

const hasFfmpeg = await ffmpegAvailable();

function ffmpeg(args) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', ...args], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
}

const color = (c, seconds) => ['-f', 'lavfi', '-i', `color=c=${c}:size=320x568:rate=24:duration=${seconds}`];

// Source: 2 s red, 2 s blue, 2 s green (two hard cuts) with a tone.
// Segment 1: red 2 s + blue 2 s with sound.  Segment 2: yellow 2 s, no sound track.
async function fixtures() {
  const dir = await mkdtemp(join(tmpdir(), 'film-compare-'));
  const src = join(dir, 'src.mp4'); const s1 = join(dir, 's1.mp4'); const s2 = join(dir, 's2.mp4');
  // brown noise: a loudness envelope that varies like speech (a steady tone has nothing to correlate)
  ffmpeg([...color('red', 2), ...color('blue', 2), ...color('green', 2), '-f', 'lavfi', '-i', 'anoisesrc=d=6:c=brown:a=0.5:r=48000',
    '-filter_complex', '[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]', '-map', '[v]', '-map', '3:a', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', src]);
  ffmpeg([...color('red', 2), ...color('blue', 2), '-f', 'lavfi', '-i', 'sine=frequency=300:duration=4',
    '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]', '-map', '[v]', '-map', '2:a', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', s1]);
  ffmpeg([...color('yellow', 2), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', s2]);
  return { dir, src, s1, s2 };
}

test('film compare joins segments, aligns shots with the source and flags the silent segment', { skip: !hasFfmpeg && 'ffmpeg not installed' }, async () => {
  const f = await fixtures();
  try {
    const before = await Promise.all([f.src, f.s1, f.s2].map(p => stat(p)));
    const out = join(f.dir, 'qa');
    const { report } = await runFilmCompare({ segments: [f.s1, f.s2], source: f.src, outDir: out });
    assert.equal(report.authority, 'advisory_only_user_decides');
    assert.equal(report.film.segments.length, 2);
    const film = await probeVideo(join(out, 'film.mp4'));
    assert.equal(existsSync(join(out, 'timeline', 't000.png')), true, 'side-by-side timeline against the source is written');
    assert.ok(JSON.parse(await readFile(join(out, 'card.json'), 'utf8')).rows.some(r => r.id === 'timing'), 'card asks for action timing');
    assert.ok(Math.abs(film.duration - 6) < 0.2, `joined length ${film.duration}`);
    assert.equal(film.hasAudio, true, 'a silent segment is padded so sound stays in step');
    assert.equal(report.source.shots.length, 3);
    assert.equal(report.film.shots.length, 3);
    assert.ok(report.shotRows.every(r => r.source && r.film), JSON.stringify(report.shotRows));
    assert.equal(report.seams.length, 1);
    assert.equal(report.seams[0].status, 'matches_source_cut', 'segment boundary sits on a source hard cut');
    assert.ok(report.findings.some(x => x.kind === 'silent_segment' && x.segment === 2));
    for (const name of ['film.mp4', 'source-range.mp4', 'compare.mp4', 'seams.png', 'shots-01.png', 'report.json', 'report.md']) assert.ok(existsSync(join(out, name)), name);
    const md = await readFile(join(out, 'report.md'), 'utf8');
    assert.match(md, /第 2 段没有音轨/);
    assert.match(md, /未验证/);
    const after = await Promise.all([f.src, f.s1, f.s2].map(p => stat(p)));
    assert.deepEqual(after.map(s => s.mtimeMs), before.map(s => s.mtimeMs), 'inputs untouched');
    await assert.rejects(runFilmCompare({ segments: [f.s1], outDir: out }), /refusing to overwrite/);
  } finally {
    await rm(f.dir, { recursive: true, force: true });
  }
});

test('keep-source-voice confirms a film that still carries the source sound', { skip: !hasFfmpeg && 'ffmpeg not installed' }, async () => {
  const f = await fixtures();
  try {
    const { report } = await runFilmCompare({ segments: [f.src], source: f.src, outDir: join(f.dir, 'qa-voice'), keepSourceVoice: true });
    assert.ok(report.voice, 'voice check ran');
    assert.notEqual(report.voice.verdict, 'likely_revoiced_or_replaced', JSON.stringify(report.voice));
    assert.ok(!report.findings.some(x => x.kind === 'shots'), 'identical film has no shot differences');
    await assert.rejects(runFilmCompare({ segments: [f.s1], outDir: join(f.dir, 'qa-x'), keepSourceVoice: true }), /needs a source/);
  } finally {
    await rm(f.dir, { recursive: true, force: true });
  }
});

test('film compare works without a source and through the CLI command', { skip: !hasFfmpeg && 'ffmpeg not installed' }, async () => {
  const f = await fixtures();
  try {
    const out = join(f.dir, 'qa-cli');
    const result = await runFilmCompareCommand(['--segment', f.s1, '--segment', f.s2, '--out', out]);
    assert.equal(result.signal, 'LOOK');
    assert.ok(result.findings.some(m => m.includes('第 2 段没有音轨')));
    const report = JSON.parse(await readFile(join(out, 'report.json'), 'utf8'));
    assert.equal(report.source, null);
    assert.equal(report.shotRows, null);
    assert.equal(report.seams[0].status, 'look', 'without a source a big change at a seam is listed for a person to judge');
    assert.equal(existsSync(join(out, 'compare.mp4')), false);
    await assert.rejects(runFilmCompareCommand(['--segment', f.s1, '--out', join(f.dir, 'x'), '--source-end', '3']), /need --source/);
    await assert.rejects(runFilmCompareCommand(['--out', join(f.dir, 'y')]), /usage/);
  } finally {
    await rm(f.dir, { recursive: true, force: true });
  }
});
