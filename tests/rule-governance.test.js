import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const root = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');
const sha256 = value => createHash('sha256').update(value).digest('hex');

test('original rule sections remain byte-for-byte accounted for and reachable', async () => {
  const manifest = JSON.parse(await read('docs/rules/migration.json'));
  const original = await read(manifest.source);
  assert.equal(sha256(original), manifest.sourceSha256);
  assert.equal(sha256(await read(manifest.claudeSource)), manifest.claudeSha256);
  const headings = [...original.matchAll(/^## /gm)];
  assert.equal(manifest.sections.length, headings.length);
  const map = await read('AGENTS.md');
  assert.equal(await read('CLAUDE.md'), map);
  assert.ok(Buffer.byteLength(map) <= 8192);
  let position = headings[0].index;
  for (const section of manifest.sections) {
    assert.equal(section.sourceStart, position);
    const current = await read(section.target);
    const revision = manifest.authorizedRevisions?.[section.target];
    const migrated = revision ? await read(revision.previousPath) : current;
    assert.equal(migrated, original.slice(section.sourceStart, section.sourceEnd), section.id);
    assert.equal(sha256(migrated), section.sha256, section.id);
    if (revision) {
      assert.ok(revision.authorization && revision.date);
      assert.equal(sha256(current), revision.sha256, `unrecorded revision ${section.id}`);
    }
    assert.ok(map.includes(section.target), `unreachable ${section.id}`);
    position = section.sourceEnd;
  }
  assert.equal(position, original.length);
  for (const match of map.matchAll(/\]\(([^)]+)\)/g)) await access(new URL(match[1], root));
});

test('every historical rule has explicit disposition and existing evidence', async () => {
  const { entries } = JSON.parse(await read('docs/rules/legacy-coverage.json'));
  assert.deepEqual(entries.map(entry => entry.id), Array.from({ length: 30 }, (_, index) => `L${String(index + 1).padStart(2, '0')}`));
  const ledger = await read('docs/rules/legacy-coverage.md');
  for (const entry of entries) {
    assert.ok(entry.decision && entry.verification && entry.tests.length);
    assert.ok(ledger.includes(entry.id));
    for (const path of [entry.rule, entry.enforcer, ...entry.tests]) await access(new URL(path, root));
  }
  const engineering = await read('docs/rules/engineering.md');
  for (const constraint of ['SUBMITTING', 'taskId', 'reconcile', '--resume', 'candidate', 'hard', 'Keychain', 'Darwin/Linux', '._*', 'nonCanonical', 'npm run test:e2e']) {
    assert.ok(engineering.includes(constraint), `lost engineering constraint ${constraint}`);
  }
  assert.match(await read('docs/rules/env/python-policy.md'), /允许 Python/);
});

test('asset publication cannot revert to unconditional hard links', async () => {
  const command = await read('src/commands/generate-assets.js');
  assert.doesNotMatch(command, /\b(?:await\s+)?link\s*\(/);
  assert.match(command, /publishFileExclusive\(source, asset.normalizedOutputPath\)/);
  assert.match(command, /publishFileExclusive\(source, destination\)/);
});
