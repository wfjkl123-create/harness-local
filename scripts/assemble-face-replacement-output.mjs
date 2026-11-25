#!/usr/bin/env node
// Deterministically turns the user's silent LibTV face-replacement result into
// the final short clip. This script never calls LibTV and never submits media.

import { createHash } from 'node:crypto';
import { access, constants, mkdir } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { spawn } from 'node:child_process';

function option(name) {
  const index = process.argv.indexOf(name);
  if (index < 0 || !process.argv[index + 1] || process.argv[index + 1].startsWith('--')) {
    throw new Error(`${name} is required`);
  }
  return process.argv[index + 1];
}

function run(executable, args) {
  return new Promise((resolveResult, reject) => {
    const processHandle = spawn(executable, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    processHandle.stdout.on('data', chunk => { stdout += chunk; });
    processHandle.stderr.on('data', chunk => { stderr += chunk; });
    processHandle.on('error', reject);
    processHandle.on('close', code => {
      if (code === 0) resolveResult({ stdout, stderr });
      else reject(new Error(`${executable} failed: ${stderr || stdout}`));
    });
  });
}

async function sha256(path) {
  const data = await import('node:fs/promises').then(({ readFile }) => readFile(path));
  return createHash('sha256').update(data).digest('hex');
}

async function readJson(path) {
  const { readFile } = await import('node:fs/promises');
  return JSON.parse(await readFile(path, 'utf8'));
}

async function main() {
  const project = resolve(option('--project'));
  const generated = resolve(option('--generated'));
  const output = resolve(option('--output'));
  const packagePath = resolve(project, option('--package'));
  await Promise.all([access(generated, constants.R_OK), access(packagePath, constants.R_OK)]);
  try { await access(output, constants.F_OK); throw new Error(`refusing to overwrite existing output: ${output}`); } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const executionPackage = await readJson(packagePath);
  const assembly = executionPackage.postGenerationAssembly;
  if (!assembly?.required || assembly.generatedAudioPolicy !== 'disabled') {
    throw new Error('package is not a silent face-replacement assembly package');
  }
  const audio = resolve(project, assembly.originalAudioAsset?.path ?? '');
  await access(audio, constants.R_OK);
  if (await sha256(audio) !== assembly.originalAudioAsset.sha256) throw new Error('locked original audio checksum mismatch');
  const frameCount = Number(assembly.finalVisualFrameCount);
  const frameRate = Number(assembly.finalVisualFrameRate);
  if (!Number.isInteger(frameCount) || frameCount < 1 || !Number.isFinite(frameRate) || frameRate <= 0) {
    throw new Error('package has an invalid visual trim contract');
  }
  await mkdir(dirname(output), { recursive: true });
  await run('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-nostdin', '-i', generated, '-i', audio,
    '-map', '0:v:0', '-map', '1:a:0', '-frames:v', String(frameCount), '-r', String(frameRate),
    '-c:v', 'libx264', '-crf', '18', '-preset', 'slow', '-c:a', 'aac', '-b:a', '192k',
    '-movflags', '+faststart', output
  ]);
  const probe = await run('ffprobe', [
    '-v', 'error', '-count_frames', '-select_streams', 'v:0',
    '-show_entries', 'stream=codec_type,nb_read_frames,r_frame_rate:format=duration', '-of', 'json', output
  ]);
  const info = JSON.parse(probe.stdout);
  const video = info.streams?.find(stream => stream.codec_type === 'video');
  const audioStream = info.streams?.find(stream => stream.codec_type === 'audio');
  if (Number(video?.nb_read_frames) !== frameCount || !audioStream) throw new Error('assembled output does not satisfy the frame/audio contract');
  process.stdout.write(`${JSON.stringify({
    status: 'ASSEMBLED', output, outputSha256: await sha256(output), frameCount,
    sourceGenerated: basename(generated), sourceAudioAssetId: assembly.originalAudioAsset.id,
    reportedContainerDurationSec: Number(info.format?.duration)
  }, null, 2)}\n`);
}

main().catch(error => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
