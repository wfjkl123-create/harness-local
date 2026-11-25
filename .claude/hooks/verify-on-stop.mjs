#!/usr/bin/env node
// Stop hook：只有核心文件在上次 verify 通过后被改过，才运行 npm run verify。
// 失败时第一次用退出码 2 挡住结束、把失败摘要交回给 Claude 去修；
// 修完再次结束（stop_hook_active=true）若仍失败，只提示用户，不再挡，避免死循环。
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, statSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const stampPath = join(root, '.claude', 'hooks', '.verify-stamp');
const WATCHED = ['src', 'tests', 'scripts', 'schemas', 'templates', join('docs', 'rules'), 'CLAUDE.md', 'AGENTS.md', 'package.json'];

let input = {};
try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { /* 无输入时按首次结束处理 */ }

function newestMtime(path) {
  let st;
  try { st = statSync(path); } catch { return 0; }
  if (!st.isDirectory()) return st.mtimeMs;
  let newest = st.mtimeMs;
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    newest = Math.max(newest, newestMtime(join(path, entry.name)));
  }
  return newest;
}

const lastPass = existsSync(stampPath) ? Number(readFileSync(stampPath, 'utf8')) || 0 : 0;
const newest = Math.max(...WATCHED.map(p => newestMtime(join(root, p))));
if (newest <= lastPass) process.exit(0);

const startedAt = Date.now();
const run = spawnSync('npm run verify', { cwd: root, shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const output = `${run.stdout || ''}\n${run.stderr || ''}`;

if (run.status === 0) {
  writeFileSync(stampPath, String(startedAt));
  process.exit(0);
}

const lines = output.split(/\r?\n/);
const failing = lines.filter(l => /^\s*(✖|not ok)\b/.test(l)).slice(0, 30);
const summary = [
  `npm run verify 失败（退出码 ${run.status}）。`,
  failing.length ? `失败项：\n${failing.join('\n')}` : '',
  `输出末尾：\n${lines.slice(-40).join('\n')}`
].filter(Boolean).join('\n\n');

if (input.stop_hook_active) {
  process.stdout.write(JSON.stringify({ systemMessage: `verify 仍未通过，已停止自动返工，请查看：\n${failing.join('\n') || lines.slice(-10).join('\n')}` }));
  process.exit(0);
}
process.stderr.write(summary);
process.exit(2);
