import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { option } from './args.js';
import { preflightLibTvNode, evaluateUpscaleGate } from '../domain/libtv-node-preflight.js';

async function readText(path) {
  const text = await readFile(resolve(path), 'utf8');
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

// node src/cli.js libtv-preflight --readback <file printed by `libtv node <id>`>
export async function runLibTvPreflight(args) {
  const report = preflightLibTvNode(JSON.parse(await readText(option(args, 'readback'))));
  if (!report.pass) process.exitCode = 2;
  return report;
}

// node src/cli.js upscale-gate --card <验收卡.md>
export async function runUpscaleGate(args) {
  const report = evaluateUpscaleGate(await readText(option(args, 'card')));
  if (!report.pass) process.exitCode = 2;
  return report;
}
