#!/usr/bin/env node
import fs from 'node:fs';

const [filePath, activeSamplesRaw, containerSamplesRaw] = process.argv.slice(2);
if (!filePath || !activeSamplesRaw || !containerSamplesRaw) {
  throw new Error('usage: verify-pcm-tail-silence.mjs <wav> <active-samples> <container-samples>');
}
const activeSamples = Number(activeSamplesRaw);
const containerSamples = Number(containerSamplesRaw);
if (!Number.isInteger(activeSamples) || !Number.isInteger(containerSamples) || activeSamples < 0 || activeSamples > containerSamples) {
  throw new Error('active and container sample counts must be integers with 0 <= active <= container');
}

const bytes = fs.readFileSync(filePath);
if (bytes.subarray(0, 4).toString('ascii') !== 'RIFF' || bytes.subarray(8, 12).toString('ascii') !== 'WAVE') {
  throw new Error('not a RIFF/WAVE file');
}
let offset = 12;
let format;
let data;
while (offset + 8 <= bytes.length) {
  const id = bytes.subarray(offset, offset + 4).toString('ascii');
  const size = bytes.readUInt32LE(offset + 4);
  const start = offset + 8;
  const end = start + size;
  if (end > bytes.length) throw new Error(`truncated ${id} chunk`);
  if (id === 'fmt ') {
    format = {
      audioFormat: bytes.readUInt16LE(start),
      channels: bytes.readUInt16LE(start + 2),
      sampleRateHz: bytes.readUInt32LE(start + 4),
      bitsPerSample: bytes.readUInt16LE(start + 14),
    };
  }
  if (id === 'data') data = bytes.subarray(start, end);
  offset = end + (size % 2);
}
if (!format || !data) throw new Error('missing fmt or data chunk');
if (format.audioFormat !== 1 || format.channels !== 1 || format.sampleRateHz !== 48000 || format.bitsPerSample !== 16) {
  throw new Error(`unexpected PCM format: ${JSON.stringify(format)}`);
}
if (data.length !== containerSamples * 2) throw new Error(`unexpected data bytes: ${data.length}, expected ${containerSamples * 2}`);

let nonZeroCount = 0;
let lastNonZeroSample = -1;
let tailPeak = 0;
for (let sample = activeSamples; sample < containerSamples; sample += 1) {
  const value = data.readInt16LE(sample * 2);
  if (value !== 0) {
    nonZeroCount += 1;
    lastNonZeroSample = sample;
    tailPeak = Math.max(tailPeak, Math.abs(value));
  }
}
const result = { filePath, format, activeSamples, containerSamples, tailSamples: containerSamples - activeSamples, nonZeroCount, lastNonZeroSample, tailPeak, pass: nonZeroCount === 0 };
console.log(JSON.stringify(result, null, 2));
if (!result.pass) process.exitCode = 2;
