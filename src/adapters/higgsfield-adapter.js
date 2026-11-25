import { existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { runProcess } from './process-runner.js';

// Official Higgsfield CLI only.  On Windows the npm shim is a .cmd that Node
// cannot spawn without a shell, so the JS entry is run with this Node binary.
// Prompts go through stdin, never through a shell command line.
export function resolveHiggsfield(env = process.env, platform = process.platform) {
  if (env.HARNESS_HIGGSFIELD_JS) return { executable: process.execPath, prefix: [env.HARNESS_HIGGSFIELD_JS] };
  if (platform === 'win32') {
    for (const dir of (env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean)) {
      const script = join(dir, 'node_modules', '@higgsfield', 'cli', 'bin', 'higgsfield.js');
      if (existsSync(script)) return { executable: process.execPath, prefix: [script] };
    }
  }
  return { executable: 'higgsfield', prefix: [] };
}

export function createHiggsfieldAdapter({ run = runProcess, resolve = resolveHiggsfield, fetchImpl = globalThis.fetch } = {}) {
  async function cli(args, { stdin } = {}) {
    const { executable, prefix } = resolve();
    return run(executable, [...prefix, ...args], { stdin });
  }
  return {
    /** Creates one job and returns as soon as the platform returns its id (no --wait). */
    async createJob({ model, prompt, params }) {
      const args = ['generate', 'create', model];
      for (const [flag, value] of params) args.push(flag, String(value));
      args.push('--json');
      const result = await cli(args, { stdin: prompt });
      const text = `${result.stdout}\n${result.stderr}`;
      const id = text.match(/"id"\s*:\s*"([0-9a-f-]{36})"/)?.[1] ?? result.stdout.match(/\b([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b/)?.[1];
      return { code: result.code, jobId: id ?? null, message: result.code === 0 ? '' : text.trim().slice(-400) };
    },
    /** Platform price for a job (credits), from `generate cost`; no job is created. */
    async cost({ model, params }) {
      const args = ['generate', 'cost', model, '--prompt', 'x'];
      for (const [flag, value] of params) args.push(flag, String(value));
      const result = await cli(args);
      const value = Number(result.stdout.match(/([0-9]+(?:\.[0-9]+)?)\s*credits/i)?.[1]);
      if (result.code !== 0 || !Number.isFinite(value)) throw new Error('higgsfield cost unavailable');
      return value;
    },
    async balance() {
      const result = await cli(['account', 'status']);
      const value = Number(result.stdout.match(/([0-9]+(?:\.[0-9]+)?)\s*credits/i)?.[1]);
      if (result.code !== 0 || !Number.isFinite(value)) throw new Error('higgsfield balance unavailable');
      return value;
    },
    async getJob(jobId) {
      const result = await cli(['generate', 'get', jobId, '--json']);
      if (result.code !== 0) return { status: 'unknown', message: result.stderr.trim().slice(-300) };
      let data; try { data = JSON.parse(result.stdout); } catch { return { status: 'unknown', message: 'unparseable job json' }; }
      const job = Array.isArray(data) ? data[0] : data;
      const urls = JSON.stringify(job).match(/https:\/\/[^"]+?\.mp4/g) ?? [];
      return { status: job?.status ?? 'unknown', url: urls.at(-1) ?? null };
    },
    async upload(path) {
      const result = await cli(['upload', 'create', path, '--json']);
      if (result.code !== 0) throw new Error(`higgsfield upload failed: ${result.stderr.trim().slice(-300)}`);
      const data = JSON.parse(result.stdout);
      const id = (Array.isArray(data) ? data[0] : data)?.id;
      if (!id) throw new Error('higgsfield upload returned no id');
      return id;
    },
    async download(url, outPath) {
      const response = await fetchImpl(url);
      if (!response.ok) throw new Error(`download failed: HTTP ${response.status}`);
      await pipeline(Readable.fromWeb(response.body), createWriteStream(outPath, { flags: 'wx' }));
    }
  };
}
