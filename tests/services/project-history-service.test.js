import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { findProjectHistory } from '../../src/services/project-history-service.js';

const REF = 'a'.repeat(64);

async function project(root, name, { state, request, videos = [] }) {
  const dir = join(root, name);
  await mkdir(join(dir, 'brief'), { recursive: true });
  if (state) await writeFile(join(dir, 'project-state.json'), JSON.stringify(state));
  if (request) await writeFile(join(dir, 'brief', 'director-intake-v1.json'), JSON.stringify({ requestText: request }));
  for (const video of videos) {
    await mkdir(join(dir, 'outputs', 'trial'), { recursive: true });
    await writeFile(join(dir, 'outputs', 'trial', video), 'x');
  }
}

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'project-history-'));
  await project(root, 'gift-home', {
    state: { projectId: 'gift-home', phase: 'story_plan_review', updatedAt: '2026-10-17T00:00:00Z', artifacts: [
      { id: 'product-8095', type: 'project_asset', status: 'locked', path: 'assets/p.png' },
      { id: 'source-ad', type: 'reference_video', status: 'locked', path: 'r.mp4', sha256: REF },
      { id: 'brief-v2', type: 'creative_brief', status: 'locked', revision: 2, path: 'b2.json' },
      { id: 'story-v1', type: 'story_plan', status: 'locked', revision: 1, path: 's.json' }
    ] },
    videos: ['take.mp4']
  });
  await project(root, 'supermarket', {
    state: { projectId: 'supermarket', phase: 'intake', updatedAt: '2026-10-19T00:00:00Z', artifacts: [
      { id: 'source-ad', type: 'reference_video', status: 'locked', path: 'r.mp4', sha256: REF }
    ] },
    request: '超市版，不提产品编号'
  });
  await project(root, 'other-sku', {
    state: { projectId: 'other-sku', phase: 'intake', updatedAt: '2026-10-18T00:00:00Z', artifacts: [
      { id: 'clip', type: 'video_segment', status: 'locked', path: 'v.mp4', sha256: 'b8095b'.padEnd(64, '0') }
    ] },
    request: '产品 18095 不是同一款'
  });
  await project(root, '8095-broken', {});
  return root;
}

test('finds projects by product code token and summarizes their stage without SHA or longer-number false hits', async () => {
  const result = await findProjectHistory(await fixture(), { productCode: '8095' });
  assert.deepEqual(result.projects.map(item => item.directory), ['gift-home']);
  const [home] = result.projects;
  assert.deepEqual(home.matchedOn, ['artifact']);
  assert.equal(home.latestLockedCreativeBrief, 'brief-v2');
  assert.equal(home.stage, '剧本与分镜已锁定');
  assert.equal(home.videoFilesInOutputs, 1);
  assert.deepEqual(result.unreadable, [{ directory: '8095-broken', reason: 'project-state.json missing or unreadable' }]);
});

test('finds projects that used the exact same reference video even when the product code is absent', async () => {
  const result = await findProjectHistory(await fixture(), { productCode: '8095', referenceSha256: REF });
  assert.deepEqual(result.projects.map(item => item.directory), ['supermarket', 'gift-home']);
  assert.deepEqual(result.projects[0].matchedOn, ['same_reference_video']);
  assert.equal(result.projects[0].requestText, '超市版，不提产品编号');
});

test('rejects a lookup without any key', async () => {
  await assert.rejects(findProjectHistory(await fixture(), {}), /required/);
});
