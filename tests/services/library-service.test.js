import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { libraryAdd, libraryList } from '../../src/services/library-service.js';
import { runLibrary } from '../../src/commands/library.js';

test('library copies approved references, skips duplicates and finds them by tag or note', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'library-'));
  try {
    const lib = join(dir, 'library');
    const a = join(dir, 'board.png'); const b = join(dir, 'other', 'board.png');
    await writeFile(a, 'front side back');
    await writeFile(join(dir, 'voice.mp3'), 'voice');
    await rm(join(dir, 'other'), { recursive: true, force: true });
    await (await import('node:fs/promises')).mkdir(join(dir, 'other'));
    await writeFile(b, 'a different board');
    const first = await libraryAdd(lib, { kind: 'character', name: 'Dana', files: [a], project: '背背佳-商场', note: '系列女主，11-17 用户采用', tags: ['背背佳', '驼背'] });
    assert.deepEqual(first.added, ['board.png']);
    const second = await libraryAdd(lib, { kind: 'character', name: 'Dana', files: [a, b], note: '补一张' });
    assert.deepEqual(second.added, ['board-2.png'], 'same content skipped, new file renamed instead of overwritten');
    assert.equal(second.skippedDuplicates, 1);
    assert.equal(await readFile(join(lib, 'character', 'Dana', 'board.png'), 'utf8'), 'front side back');
    await libraryAdd(lib, { kind: 'voice', name: 'Dana', files: [join(dir, 'voice.mp3')], note: '英语女声' });
    assert.equal((await libraryList(lib, { query: '驼背' })).entries.length, 1);
    assert.equal((await libraryList(lib, { kind: 'voice' })).entries[0].entry, 'voice/Dana');
    assert.equal((await libraryList(lib)).entries.length, 2);
    await assert.rejects(libraryAdd(lib, { kind: 'monster', name: 'x', files: [a], note: 'x' }), /--kind/);
    await assert.rejects(libraryAdd(lib, { kind: 'scene', name: '../x', files: [a], note: 'x' }), /--name/);
    await assert.rejects(libraryAdd(lib, { kind: 'scene', name: 'x', files: [a], note: '' }), /--note/);
    const cli = await runLibrary(['list', '--q', 'Dana'], { libraryRoot: lib });
    assert.equal(cli.entries.length, 2);
    assert.match((await runLibrary([], { libraryRoot: lib })).usage, /library add/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
