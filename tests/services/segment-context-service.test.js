import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { initializeProject } from '../../src/services/project-service.js';
import { getSegmentContext } from '../../src/services/segment-context-service.js';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';
import { registerArtifact } from '../../src/services/intake-service.js';

import { NO_SYMLINK } from '../helpers/platform.js';
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'segment-context-regression-'));
  await initializeProject(root, { projectId: 'CONTEXT', workflowVersion: 1 });
  return root;
}

test('continuation excludes superseded and scope-invalidated inputs rather than showing both as current', async () => {
  const root = await fixture();
  const state = await readJson(join(root, 'project-state.json'));
  const prompt = (id, revision, extra = {}) => ({ id, revision, type: 'seedance_prompt', status: 'draft', path: `prompts/${id}.txt`, segmentId: 'segment-001', ...extra });
  state.artifacts = [prompt('old', 1), prompt('current', 2, { supersedesArtifactId: 'old' }),
    { id: 'wrong-direction', type: 'project_asset', revision: 1, status: 'draft', path: 'assets/old.png', invalidatedByScopeRevisionId: 'scope-2', invalidationReason: 'user changed scope' }];
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  const result = await getSegmentContext(root, 'segment-001');
  assert.deepEqual(result.segment.artifacts.map(a => a.id), ['current']);
  assert.deepEqual(result.projectArtifacts, []);
  assert.equal(result.excludedHistoricalArtifactCount, 2);
});

test('continuation rejects ambiguous singleton versions rather than guessing the latest', async () => {
  const root = await fixture();
  const state = await readJson(join(root, 'project-state.json'));
  state.artifacts = ['a', 'b'].map(id => ({ id, revision: 1, type: 'story_plan', status: 'draft', path: `planning/${id}.json` }));
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  await assert.rejects(() => getSegmentContext(root, 'segment-001'), /ambiguous current/);
});

test('continuation rejects unsafe segment identifiers before reading summary paths', async () => {
  const root = await fixture();
  await assert.rejects(() => getSegmentContext(root, '../outside'), /segmentId/);
});

test('continuation carries route and direction fields instead of reducing them to phase', async () => {
  const root = await fixture();
  const state = await readJson(join(root, 'project-state.json'));
  state.workflowProfile = { id: 'simple_remake', selectedBy: 'user', reason: 'keep the accepted scope', updatedAt: state.updatedAt };
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  const result = await getSegmentContext(root, 'segment-001');
  assert.equal(result.project.workflowProfile.id, 'simple_remake');
  assert.equal(result.project.projectId, 'CONTEXT');
});

test('a changed locked segmentation cannot silently fall back to empty continuity', async () => {
  const root = await fixture();
  const path = join(root, 'segments', 'segmentation.json');
  await writeJsonAtomic(path, { segments: [{ id: 'segment-001' }, { id: 'segment-002' }] });
  await registerArtifact(root, { id: 'segmentation-v1', type: 'segmentation', revision: 1, status: 'draft', path: 'segments/segmentation.json' });
  // Fixture review only; this test has no platform or production access.
  const state = await readJson(join(root, 'project-state.json'));
  const artifact = state.artifacts[0];
  const { sha256File } = await import('../../src/storage/checksum.js');
  artifact.sha256 = await sha256File(path);
  artifact.status = 'locked'; artifact.lockedByReviewId = 'test-review';
  await writeJsonAtomic(join(root, 'reviews', 'test-review.json'), { id: 'test-review', actor: 'human', decision: 'approved', artifactId: artifact.id, artifactSha256: artifact.sha256 });
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  await writeFile(path, '{"segments":[]}');
  await assert.rejects(() => getSegmentContext(root, 'segment-002'), /checksum changed/);
});

async function continuityFixture({ stale = false } = {}) {
  const root = await fixture();
  const state = await readJson(join(root, 'project-state.json'));
  const { sha256File } = await import('../../src/storage/checksum.js');
  for (const [id, type, path, content, extra] of [
    ['segments-v1', 'segmentation', 'segments/current.json', JSON.stringify({ segments: [{ id: 'segment-001' }, { id: 'segment-002' }] }), {}],
    ['video-v2', 'video_segment', 'outputs/current.mp4', 'isolated test media bytes', { segmentId: 'segment-001' }]
  ]) {
    await writeFile(join(root, path), content);
    const sha256 = await sha256File(join(root, path));
    state.artifacts.push({ id, type, path, revision: 2, status: 'locked', sha256, lockedByReviewId: `review-${id}`, ...extra });
    await writeJsonAtomic(join(root, 'reviews', `review-${id}.json`), { id: `review-${id}`, actor: 'human', decision: 'approved', artifactId: id, artifactSha256: sha256 });
  }
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  const video = state.artifacts.find(a => a.id === 'video-v2');
  await writeJsonAtomic(join(root, 'segments', 'segment-001-summary.json'), {
    segmentId: 'segment-001', status: 'complete', videoArtifactId: stale ? 'old-video' : video.id,
    videoRevision: video.revision, videoSha256: video.sha256, videoPath: video.path,
    promptArtifactId: 'stale-prompt', auditDecision: 'unverified-old-PASS'
  });
  return root;
}

test('a stale prior segment summary is flagged instead of becoming continuity authority', async () => {
  const root = await continuityFixture({ stale: true });
  const context = await getSegmentContext(root, 'segment-002');
  assert.equal(context.previousSegmentSummary, null);
  assert.equal(context.issues[0].code, 'stale_previous_segment_summary');
});

test('a valid prior video is byte and review checked without copying stale prompt or audit claims', async () => {
  const root = await continuityFixture();
  const context = await getSegmentContext(root, 'segment-002');
  assert.equal(context.previousSegmentSummary.videoArtifactId, 'video-v2');
  assert.equal(context.previousSegmentSummary.provesFinalDelivery, false);
  assert.doesNotMatch(JSON.stringify(context.previousSegmentSummary), /stale-prompt|unverified-old-PASS/);
  await writeFile(join(root, 'outputs', 'current.mp4'), 'drifted bytes');
  await assert.rejects(() => getSegmentContext(root, 'segment-002'), /checksum changed/);
});

test('a prior video older than the current segment contract is not restored as continuity evidence', async () => {
  const root = await continuityFixture();
  const state = await readJson(join(root, 'project-state.json'));
  const reviewPath = join(root, 'reviews', 'review-video-v2.json');
  const oldReview = await readJson(reviewPath);
  await writeJsonAtomic(reviewPath, { ...oldReview, createdAt: '2026-09-18T00:00:00Z' });
  const path = 'segments/new-contract.json';
  await writeJsonAtomic(join(root, path), { testFixture: true });
  const { sha256File } = await import('../../src/storage/checksum.js');
  const sha256 = await sha256File(join(root, path));
  state.artifacts.push({ id: 'new-contract', type: 'segment_contract', revision: 2,
    segmentId: 'segment-001', status: 'locked', path, sha256, lockedByReviewId: 'review-new-contract' });
  await writeJsonAtomic(join(root, 'reviews', 'review-new-contract.json'), {
    id: 'review-new-contract', actor: 'human', decision: 'approved', artifactId: 'new-contract',
    artifactSha256: sha256, createdAt: '2026-09-18T01:00:00Z'
  });
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  const context = await getSegmentContext(root, 'segment-002');
  assert.equal(context.previousSegmentSummary, null);
  assert.equal(context.issues[0].code, 'stale_previous_segment_summary');
});

test('summary evidence refuses an external symlink and oversized JSON', { skip: NO_SYMLINK }, async () => {
  const { unlink, symlink } = await import('node:fs/promises');
  const root = await continuityFixture();
  const summaryPath = join(root, 'segments', 'segment-001-summary.json');
  const outside = await mkdtemp(join(tmpdir(), 'summary-external-'));
  const externalPath = join(outside, 'external.json');
  await writeJsonAtomic(externalPath, await readJson(summaryPath));
  await unlink(summaryPath);
  await symlink(externalPath, summaryPath);
  await assert.rejects(() => getSegmentContext(root, 'segment-002'), /escape project root/);
  await unlink(summaryPath);
  await writeFile(summaryPath, JSON.stringify({ content: 'x'.repeat(600 * 1024) }));
  await assert.rejects(() => getSegmentContext(root, 'segment-002'), /size limit/);
});
