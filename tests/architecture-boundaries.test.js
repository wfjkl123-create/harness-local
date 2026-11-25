import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';

// docs/rules/engineering.md: domain/ 校验状态，领域校验不直接产生外部副作用。
// Existing violations are frozen below; new ones fail, and fixed ones must be removed.
const root = new URL('../', import.meta.url);
const ALLOWED_BUILTINS = new Set(['node:crypto', 'node:path', 'node:url', 'node:util', 'node:assert']);
const ALLOWED_LAYERS = new Set(['config']);
const KNOWN_VIOLATIONS = new Set([
  'src/domain/external-audit-only-approval.js -> ../adapters/opencodex-audit-adapter.js',
  'src/domain/third-party-prompt-audit.js -> ../adapters/opencodex-audit-adapter.js',
  'src/domain/execution-ledger.js -> ../storage/checksum.js'
]);

async function domainFiles(directory = 'src/domain') {
  const entries = await readdir(new URL(directory, root), { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith('.')) continue;
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) files.push(...await domainFiles(path));
    else if (entry.name.endsWith('.js')) files.push(path);
  }
  return files;
}

function specifiers(source) {
  return [...source.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|^\s*import\s+)['"]([^'"]+)['"]/gm)].map(match => match[1]);
}

function violation(file, specifier) {
  if (specifier.startsWith('./')) return null;
  if (specifier.startsWith('node:')) return ALLOWED_BUILTINS.has(specifier) ? null : 'node builtin with side effects';
  const layer = specifier.match(/^\.\.\/([^/]+)\//)?.[1];
  if (layer && ALLOWED_LAYERS.has(layer)) return null;
  return layer ? `domain imports ${layer}/` : 'domain imports external package';
}

test('domain layer stays free of adapters, storage, services and side-effect builtins', async () => {
  const found = [];
  for (const file of await domainFiles()) {
    for (const specifier of specifiers(await readFile(new URL(file, root), 'utf8'))) {
      const reason = violation(file, specifier);
      if (reason) found.push({ key: `${file} -> ${specifier}`, reason });
    }
  }
  const fresh = found.filter(item => !KNOWN_VIOLATIONS.has(item.key));
  assert.deepEqual(fresh, [], [
    'WHAT: new cross-layer import in src/domain/.',
    'WHY: domain/ holds pure state validation; adapters/storage/services and fs/child_process/net bring side effects into checks.',
    'FIX: move the side effect into a service and pass the result (or a pure function) into the domain check; config/ and node:crypto/path are allowed.'
  ].join('\n'));
  const stale = [...KNOWN_VIOLATIONS].filter(key => !found.some(item => item.key === key));
  assert.deepEqual(stale, [], 'A frozen violation was fixed: delete it from KNOWN_VIOLATIONS so it cannot return.');
});

test('import scanner sees static, side-effect and dynamic imports', () => {
  const source = "import a from './a.js';\nimport '../adapters/x.js';\nconst m = await import('node:fs');\nexport { b } from '../storage/y.js';";
  assert.deepEqual(specifiers(source), ['./a.js', '../adapters/x.js', 'node:fs', '../storage/y.js']);
  assert.equal(violation('f', 'node:fs'), 'node builtin with side effects');
  assert.equal(violation('f', '../config/defaults.js'), null);
  assert.equal(violation('f', '../services/s.js'), 'domain imports services/');
});
