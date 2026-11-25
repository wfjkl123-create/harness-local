import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { option } from './args.js';
import { compileKocGate3Packages } from '../services/koc-gate3-package-service.js';

export async function runKocGate3Package(args) {
  const root = resolve(option(args, 'project'));
  const inputPath = resolve(option(args, 'input'));
  const input = JSON.parse(await readFile(inputPath, 'utf8'));
  return compileKocGate3Packages(root, input);
}
