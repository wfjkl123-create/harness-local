import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { constants } from 'node:fs';
import { copyFile, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { publishFileExclusive } from '../../src/storage/publish-file.js';
import { sha256File } from '../../src/storage/checksum.js';

for (const code of ['ENOTSUP', 'EPERM', 'EXDEV']) {
  test(`publication falls back exclusively on ${code} and preserves existing files`, async () => {
    const root = await mkdtemp(join(tmpdir(), 'publish-'));
    const source = join(root, 'source'), destination = join(root, 'destination');
    await writeFile(source, 'evidence');
    const operations = {
      link: async () => { throw Object.assign(new Error(code), { code }); },
      copyFile: async (from, to, flags) => { assert.equal(flags, constants.COPYFILE_EXCL); await copyFile(from, to, flags); },
      sha256File
    };
    await publishFileExclusive(source, destination, operations);
    assert.equal(await readFile(destination, 'utf8'), 'evidence');
    await writeFile(source, 'changed');
    await assert.rejects(publishFileExclusive(source, destination, operations), { code: 'EEXIST' });
    assert.equal(await readFile(destination, 'utf8'), 'evidence');
  });
}

test('publication does not suppress unexpected failures or checksum mismatches', async () => {
  await assert.rejects(publishFileExclusive('source', 'target', {
    link: async () => { throw Object.assign(new Error('denied'), { code: 'EACCES' }); }
  }), { code: 'EACCES' });
  await assert.rejects(publishFileExclusive('source', 'target', {
    link: async () => {}, sha256File: async path => path
  }), /checksum mismatch/);
});
