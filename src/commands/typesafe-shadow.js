import { readFile, writeFile, mkdir, stat, lstat, realpath, rename, unlink, open } from 'node:fs/promises';
import { resolve, dirname, relative, isAbsolute, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { option } from './args.js';
import { buildTypeSafeShadowRequest, runTypeSafeShadow } from '../services/typesafe-shadow-service.js';

const MAX_INPUT_BYTES = 1024 * 1024;

function hasFlag(args, name) {
  return args.includes(`--${name}`);
}

function parseEnvValue(text, key) {
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || match[1] !== key) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    else value = value.replace(/\s+#.*$/, '');
    return value.trim();
  }
  return undefined;
}

async function readApiKey(root, env = process.env) {
  if (env.TYPESAFE_API_KEY?.trim()) return env.TYPESAFE_API_KEY.trim();
  for (const name of ['.env.local', '.env']) {
    try {
      const value = parseEnvValue(await readFile(resolve(root, name), 'utf8'), 'TYPESAFE_API_KEY');
      if (value) return value;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  throw new Error('TYPESAFE_API_KEY is not configured');
}

async function readJson(path) {
  const metadata = await stat(path);
  if (!metadata.isFile() || metadata.size > MAX_INPUT_BYTES) throw new Error('input JSON must be a file no larger than 1 MiB');
  const bytes = await readFile(path);
  try {
    return JSON.parse(bytes.toString('utf8'));
  } catch {
    throw new Error('input must contain valid JSON');
  }
}

function numberOption(args, name, fallback) {
  const raw = option(args, name, { required: false });
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error(`--${name} must be numeric`);
  return value;
}

function inside(root, target) {
  const path = relative(root, target);
  return path === '' || (!isAbsolute(path) && path !== '..' && !path.startsWith(`..${sep}`));
}

async function writeReport(root, output, report, force) {
  const outputPath = resolve(output);
  if (!inside(root, outputPath)) throw new Error('output must stay inside --root');
  await mkdir(dirname(outputPath), { recursive: true });
  const actualRoot = await realpath(root);
  const actualParent = await realpath(dirname(outputPath));
  if (!inside(actualRoot, actualParent)) throw new Error('output parent resolves outside --root');
  try {
    const metadata = await lstat(outputPath);
    if (metadata.isSymbolicLink()) throw new Error('output must not be a symbolic link');
    if (!force) throw new Error('output already exists; pass --force to replace it');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const contents = `${JSON.stringify(report, null, 2)}\n`;
  if (!force) {
    let handle;
    try {
      handle = await open(outputPath, 'wx', 0o600);
      await handle.writeFile(contents);
      await handle.sync();
    } catch (error) {
      if (handle) await unlink(outputPath).catch(() => {});
      throw error.code === 'EEXIST' ? new Error('output already exists; pass --force to replace it') : error;
    } finally {
      await handle?.close().catch(() => {});
    }
    return outputPath;
  }
  const temporary = `${outputPath}.tmp-${randomUUID()}`;
  try {
    await writeFile(temporary, contents, { mode: 0o600, flag: 'wx' });
    await rename(temporary, outputPath);
  } catch (error) {
    await unlink(temporary).catch(() => {});
    throw error;
  }
  return outputPath;
}

function consoleSafeSummary(report, outputPath) {
  if (report.kind !== 'typesafe_shadow_result') return report;
  const { request, ...summary } = report;
  return { ...summary, outputPath: outputPath ?? null, requestPersisted: Boolean(outputPath) };
}

export async function runTypeSafeShadowCommand(args, options = {}) {
  const mode = option(args, 'mode');
  const inputPath = resolve(option(args, 'input'));
  const root = resolve(option(args, 'root', { required: false }) ?? process.cwd());
  const input = await readJson(inputPath);
  const request = buildTypeSafeShadowRequest(mode, input);
  const report = hasFlag(args, 'live')
    ? await runTypeSafeShadow({
        request,
        apiKey: await readApiKey(root, options.env),
        model: option(args, 'model', { required: false }) ?? undefined,
        fetchImpl: options.fetchImpl,
        now: options.now,
        timeoutMs: numberOption(args, 'timeout-ms', 15_000),
        maxInputTokens: numberOption(args, 'max-input-tokens', 60_000),
        maxCostUsd: numberOption(args, 'max-cost-usd', 0.01)
      })
    : {
        schemaVersion: 1,
        kind: 'typesafe_shadow_preview',
        shadowOnly: true,
        automaticAction: 'none',
        request,
        limitations: ['Preview only; no TypeSafe API request was made.']
      };
  const output = option(args, 'output', { required: false });
  const outputPath = output ? await writeReport(root, output, report, hasFlag(args, 'force')) : null;
  return consoleSafeSummary(report, outputPath);
}
