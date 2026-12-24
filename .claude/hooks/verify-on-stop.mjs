#!/usr/bin/env node
// Stop hook：只有核心文件在上次 verify 通过后被改过，才运行 npm run verify。
// 失败时第一次用退出码 2 挡住结束、把失败摘要交回给 Claude 去修；
// 修完再次结束（stop_hook_active=true）若仍失败，只提示用户，不再挡，避免死循环。
// 失败后没有新改动时不重跑（避免和本轮无关的失败每轮都跑 400 秒再挡一次）；npm 本身没跑起来按 hook 故障提示，不当成测试失败。
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync, statSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const stampPath = join(root, '.claude', 'hooks', '.verify-stamp');
const failPath = join(root, '.claude', 'hooks', '.verify-fail');
const WATCHED = ['src', 'tests', 'scripts', 'schemas', 'templates', 'apps', 'tools', 'knowledge', join('.claude', 'hooks'), join('docs', 'rules'), 'CLAUDE.md', 'AGENTS.md', 'package.json'];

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
let lastFail = null;
try { lastFail = JSON.parse(readFileSync(failPath, 'utf8')); } catch { /* 没有失败记录 */ }
if (lastFail && newest <= lastFail.startedAt) {
  process.stdout.write(JSON.stringify({ systemMessage: `npm run verify 上次失败后没有新改动，这次不重跑：\n${(lastFail.failing ?? []).slice(0, 10).join('\n')}` }));
  process.exit(0);
}

const startedAt = Date.now();
const run = spawnSync('npm run verify', { cwd: root, shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const output = `${run.stdout || ''}\n${run.stderr || ''}`;

if (run.status === 0) {
  writeFileSync(stampPath, String(startedAt));
  rmSync(failPath, { force: true });
  process.exit(0);
}
if (run.status === null) {
  process.stdout.write(JSON.stringify({ systemMessage: `verify hook 没能运行 npm（${run.error?.message ?? run.signal ?? '未知原因'}）：这是 hook 故障，不是测试失败，请手动跑 npm run verify。` }));
  process.exit(0);
}

const lines = output.split(/\r?\n/);
const failing = lines.filter(l => /^\s*(✖|not ok)\b/.test(l)).slice(0, 30);
writeFileSync(failPath, JSON.stringify({ startedAt, failing }));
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
