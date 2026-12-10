import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

// 本地生成深度视频已被永久禁止，这几份旧脚本只作留档，不修到能跑。
const RETIRED = new Set([
  'scripts/derive-fengmeisi-r8-tail-depth.py',
  'scripts/derive-full-depth-video-cleaned-v2.py',
  'scripts/derive-full-depth-video.py',
  'scripts/derive-summer-bra-depth-v1.py',
]);
const MACHINE_PATH = /\/Volumes\/|\/Users\/(?!<)[A-Za-z]|[A-Za-z]:[\\/]+Users[\\/]+(?![<$%])[A-Za-z]|vmware-wangfan/;

test('code and schemas carry no path that exists on only one computer', () => {
  const files = execFileSync('git', ['ls-files', '-z', '--', 'src', 'scripts', 'tools', 'schemas', 'package.json'], { cwd: root, encoding: 'utf8' })
    .split('\0').filter(file => /\.(js|mjs|cjs|py|ps1|sh|json|swift)$/.test(file) && !RETIRED.has(file));
  const bad = [];
  for (const file of files) {
    readFileSync(`${root}/${file}`, 'utf8').split('\n').forEach((line, i) => { if (MACHINE_PATH.test(line)) bad.push(`${file}:${i + 1}`); });
  }
  assert.deepEqual(bad, [], 'use the home directory, the repo root or an environment variable instead');
});

test('current docs do not link to a path that exists on only one computer', () => {
  const files = execFileSync('git', ['ls-files', '-z', '--', '*.md'], { cwd: root, encoding: 'utf8' })
    .split('\0').filter(file => file && !/^docs\/(rules\/archive|retrospectives|research)\/|^tests\/fixtures\//.test(file));
  const bad = files.filter(file => /\]\((\/Volumes|\/Users|[A-Za-z]:[\\/])/.test(readFileSync(`${root}/${file}`, 'utf8')));
  assert.deepEqual(bad, []);
});
