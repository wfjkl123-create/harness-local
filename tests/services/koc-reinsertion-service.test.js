import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildKocReinsertionPlan, executeKocReinsertion } from '../../src/services/koc-reinsertion-service.js';

// Whole-source original-audio reinsertion is a post-generation audio step and
// is forbidden by the user rule of 2026-11-11.
test('KOC reinsertion fails closed with the user-forbidden reason and writes nothing', async () => {
  const root = await mkdtemp(join(tmpdir(), 'koc-reinsert-'));
  const input = { schemaVersion: 1, kind: 'koc_reinsertion_job', projectId: 'koc-p1' };
  await assert.rejects(buildKocReinsertionPlan(root, input), /该策略已被用户禁止.*koc-reinsert/);
  await assert.rejects(executeKocReinsertion(root, input), /该策略已被用户禁止.*koc-reinsert/);
  assert.deepEqual(await readdir(root), []);
});
