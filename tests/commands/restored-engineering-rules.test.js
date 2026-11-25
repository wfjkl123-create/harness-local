import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runSegments } from '../../src/commands/segments.js';

test('coarse segmentation cannot write a project or mix with a rich input', async () => {
  await assert.rejects(runSegments(['--project', '/unused', '--duration', '15', '--beats', '5,10']), /nonCanonical/);
  await assert.rejects(runSegments(['--project', '/unused', '--input', 'plan.json', '--duration', '15']), /cannot be combined/);
  const proposed = await runSegments(['--duration', '15', '--beats', '0,5,10,15']);
  assert.ok(proposed.length > 0);
  assert.ok(proposed.every(segment => segment.nonCanonical === true));
});

test('both asset publication stages keep using the exclusive filesystem fallback', async () => {
  const source = await readFile(new URL('../../src/commands/generate-assets.js', import.meta.url), 'utf8');
  assert.equal((source.match(/await publishFileExclusive\(/g) ?? []).length, 2);
  assert.doesNotMatch(source, /await link\(/);
});
