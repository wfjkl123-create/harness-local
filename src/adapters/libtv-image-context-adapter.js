import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

async function executable() {
  for (const path of [join(homedir(), '.libtv', 'libtv'), join(homedir(), '.libtv', 'libtv.exe'), '/opt/homebrew/bin/libtv']) {
    try { await access(path, constants.X_OK); return path; } catch {}
  }
  throw new Error('official LibTV CLI unavailable');
}

// The official --run command owns submission and polling. This adapter never
// retries it, cancels it, adds a generation timeout, or exposes stderr contents.
export async function runLibTvImageCommand(args, { cwd, onProgress = async () => {}, binary, readTimeoutMs } = {}) {
  const path = binary ?? await executable();
  return new Promise((resolve, reject) => {
    const child = spawn(path, args, { cwd, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    const readOnly = (args[0] === 'project' && args.length === 2)
      || (args[0] === 'node' && args.length === 4 && args[2] === '-p');
    let readTimedOut = false;
    const timer = readOnly && Number.isSafeInteger(readTimeoutMs) && readTimeoutMs > 0
      ? setTimeout(() => { readTimedOut = true; child.kill('SIGTERM'); }, readTimeoutMs) : null;
    let stdout = '', pending = '', stderrTail = '', oversized = false, progress = Promise.resolve(), progressError = false;
    child.stdout.on('data', chunk => {
      if (Buffer.byteLength(stdout) + chunk.length > 4 * 1024 * 1024) oversized = true;
      else if (!oversized) stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', chunk => {
      stderrTail = (stderrTail + chunk.toString('utf8')).slice(-4096);
      pending = (pending + chunk.toString('utf8')).slice(-16 * 1024);
      const lines = pending.split(/[\r\n]+/); pending = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('[run]')) continue;
        const taskId = /\btask=([A-Za-z0-9_-]{1,160})/.exec(line)?.[1];
        const state = /\b(?:status|state)=([A-Za-z0-9_-]{1,60})/.exec(line)?.[1];
        if (taskId) progress = progress.then(() => onProgress({ taskId, state: state ?? 'observed', observedAt: new Date().toISOString() }))
          .catch(() => { progressError = true; });
      }
    });
    child.once('error', () => { clearTimeout(timer); reject(new Error('official LibTV process could not start; submission must be reconciled if claimed')); });
    child.once('close', async code => {
      clearTimeout(timer);
      await progress;
      if (readTimedOut) { reject(new Error('READ_TIMEOUT: side-effect-free LibTV read exceeded its observation budget; no generation was cancelled')); return; }
      if (code !== 0 || oversized || progressError) {
        const diagnostic = stderrTail.replace(/https?:\/\/[^\s"<>]+/g, '<URL>')
          .replace(/(?:authorization|cookie|token|secret|password)[^\r\n]*/gi, '<REDACTED_LINE>')
          .replace(/[A-Za-z0-9+/_=-]{80,}/g, '<LONG_VALUE>').replace(/\u001b\[[0-9;]*m/g, '').slice(-1200);
        reject(new Error(`official LibTV command did not yield a verifiable result (exit=${code}, oversized=${oversized}, journalError=${progressError}); never resubmit automatically. CLI diagnostic: ${diagnostic}`));
        return;
      }
      try { resolve(JSON.parse(stdout)); }
      catch {
        // CLI 1.2 download can report a plain-text filename after writing the
        // image. The service verifies the actual file and complete decoding.
        if (args[0] === 'download') resolve({ downloadCommandCompleted: true, stdoutBytes: Buffer.byteLength(stdout) });
        else reject(new Error('official LibTV returned non-JSON output; inspect original node without resubmitting'));
      }
    });
  });
}

export class LibTvImageContextAdapter {
  constructor({ cwd, runner = runLibTvImageCommand } = {}) { this.cwd = cwd; this.runner = runner; }
  async invoke(args, options = {}) {
    const readOnly = (args[0] === 'project' && args.length === 2)
      || (args[0] === 'node' && args.length === 4 && args[2] === '-p');
    const settings = { cwd: this.cwd, ...(readOnly ? { readTimeoutMs: 30_000 } : {}), ...options };
    try { return await this.runner(args, settings); }
    catch (error) {
      // A single bounded retry is limited to side-effect-free readbacks after a
      // diagnosed connection timeout. Never retry upload, node writes or --run.
      if (!readOnly || !/UND_ERR_CONNECT_TIMEOUT|ConnectTimeoutError|READ_TIMEOUT/.test(error.message)) throw error;
      return this.runner(args, settings);
    }
  }
  upload({ canvasUuid, name, path }) { return this.invoke(['upload', name, '-p', canvasUuid, '-t', 'image', '-f', path]); }
  create({ canvasUuid, name, model, prompt, inputs, ratio, quality, count }) {
    const args = ['node', 'create', name, '-p', canvasUuid, '-t', 'image', '-s', `model=${model}`,
      '-s', `ratio=${ratio}`, '-s', `quality=${quality}`, '-s', `count=${count}`,
      '-s', `modeType=${inputs.length ? 'image2image' : 'text2image'}`, '--prompt', prompt];
    for (const input of inputs) args.push('--left', input);
    return this.invoke(args); // Deliberately no --run.
  }
  inspect({ canvasUuid, nodeId }) { return this.invoke(['node', nodeId, '-p', canvasUuid]); }
  graph({ canvasUuid }) { return this.invoke(['project', canvasUuid]); }
  bindDraft({ canvasUuid, nodeId, inputs }) {
    const args = ['node', nodeId, '-p', canvasUuid, '-s', `modeType=${inputs.length ? 'image2image' : 'text2image'}`];
    for (const input of inputs) args.push('--left', input);
    return this.invoke(args); // Preparation only; never --run.
  }
  run({ canvasUuid, nodeId, onProgress }) { return this.invoke(['node', nodeId, '-p', canvasUuid, '--run'], { onProgress }); }
  download({ canvasUuid, nodeId, out, watermark }) {
    return this.invoke(['download', '-n', nodeId, '-p', canvasUuid, '-o', out, '--watermark', String(watermark)]);
  }
}
