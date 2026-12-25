import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assertWritablePath } from '../../src/storage/path-guard.js';
import { writeJsonAtomic } from '../../src/storage/json-store.js';
import { writeTextAtomic } from '../../src/storage/text-store.js';
import { publishFileExclusive } from '../../src/storage/publish-file.js';

const missingRoot = undefined;

test('assertWritablePath rejects paths built from a missing value', () => {
  for (const path of [`${missingRoot}/planning/x.json`, 'a/null/b.json', 'a\\NaN\\b.json', `${{}}/x.json`]) {
    assert.throws(() => assertWritablePath(path), /likely built from a missing project root/, path);
  }
  assert.throws(() => assertWritablePath(''), TypeError);
  assert.throws(() => assertWritablePath(undefined), TypeError);
});

test('assertWritablePath keeps ordinary names that only contain the words', () => {
  for (const path of ['/p/planning/undefined-behavior.json', '/p/nullable/x.json', 'reviews/null-check.md']) {
    assert.equal(assertWritablePath(path), path);
  }
});

test('storage writers refuse a missing-root path and create no stray directory', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'harness-path-guard-'));
  const stray = join(dir, `${missingRoot}/planning/sh01.json`);
  await assert.rejects(writeJsonAtomic(stray, { ok: true }), /missing project root/);
  await assert.rejects(writeTextAtomic(stray, 'x'), /missing project root/);
  await assert.rejects(publishFileExclusive(join(dir, 'source.txt'), stray), /missing project root/);
  await assert.rejects(access(join(dir, 'undefined')), { code: 'ENOENT' });
});
