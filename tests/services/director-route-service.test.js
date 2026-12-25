import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { loadVerifiedCapabilityManifest, routeLockedStoryPlan, reconcileCapabilityManifestSegmentIds } from '../../src/services/director-route-service.js';
import { initializeProject } from '../../src/services/project-service.js';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';

test('rejects an invalidated verified capability manifest before reading its file', async () => {
  const state = {
    verifiedCapabilityManifestId: 'capability-old',
    artifacts: [{
      id: 'capability-old', type: 'capability_manifest', revision: 1, status: 'locked',
      path: 'planning/capability-old.json', sha256: 'a'.repeat(64),
      invalidatedByScopeRevisionId: 'direction-revision-3'
    }]
  };
  await assert.rejects(
    loadVerifiedCapabilityManifest('/path-that-must-not-be-read', state),
    /was invalidated by direction-revision-3/
  );
});

test('does not route an invalidated locked story plan', async () => {
  const root = await mkdtemp(join(tmpdir(), 'director-route-invalidated-'));
  await initializeProject(root, { projectId: 'DIRECTOR-ROUTE-INVALIDATED', workflowVersion: 2 });
  const state = await readJson(join(root, 'project-state.json'));
  state.artifacts = [{
      id: 'story-old', type: 'story_plan', revision: 1, status: 'locked', path: 'planning/story-old.json',
      sha256: 'b'.repeat(64), lockedByReviewId: 'review-story-old',
      invalidatedByScopeRevisionId: 'direction-revision-2', invalidationReason: 'scope changed'
    }];
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  await assert.rejects(routeLockedStoryPlan(root), /a locked story_plan is required/);
});


function rawEditorialFixture() {
  return {
    manifest: { shots: [{ segmentId: 'segment-001' }], executability: { generationGuidance: [
      { segmentId: 'segment-001', finalEditDurationSec: 7, generationDurationSec: 8 }
    ] } },
    segment: { id: 'segment-001', duration: 8, editorialDuration: 7,
      firstFrameProvenance: { profileId: 'reviewed_static_reuse_v1' },
      generationCoverage: { trimDeferred: true } }
  };
}

test('reviewed static route preserves raw eight seconds and exact seven-second editorial target', () => {
  const f = rawEditorialFixture();
  const before = structuredClone(f);
  const result = reconcileCapabilityManifestSegmentIds(f.manifest, [f.segment]);
  assert.equal(result.manifest, f.manifest);
  assert.equal(result.segmentIdentityMap, null);
  assert.deepEqual(f, before);
});

for (const [name, mutate, pattern] of [
  ['wrong generation duration', f => { f.manifest.executability.generationGuidance[0].generationDurationSec = 9; }, /disagree/],
  ['wrong editorial duration', f => { f.manifest.executability.generationGuidance[0].finalEditDurationSec = 8; }, /disagree/],
  ['rounded generation mismatch', f => { f.manifest.executability.generationGuidance[0].generationDurationSec = 8.0001; }, /disagree/],
  ['rounded editorial mismatch', f => { f.manifest.executability.generationGuidance[0].finalEditDurationSec = 7.0001; }, /disagree/],
  ['wrong profile', f => { f.segment.firstFrameProvenance.profileId = 'first_frame_state_v1'; }, /disagree/],
  ['absent profile', f => { delete f.segment.firstFrameProvenance; }, /disagree/],
  ['missing editorial selection', f => { delete f.segment.editorialDuration; }, /disagree/],
  ['editorial exceeds raw', f => { f.segment.editorialDuration = 9; }, /no longer than raw/],
  ['nonpositive editorial', f => { f.segment.editorialDuration = 0; }, /positive editorial/],
  ['string editorial', f => { f.segment.editorialDuration = '7'; }, /positive editorial/],
  ['nonpositive raw', f => { f.segment.duration = 0; }, /positive editorial/]
]) test(`raw/editorial route distinction rejects ${name}`, () => {
  const f = rawEditorialFixture(); mutate(f);
  assert.throws(() => reconcileCapabilityManifestSegmentIds(f.manifest, [f.segment]), pattern);
});

test('legacy routes retain duration comparison even if an unrecognized editorial field is present', () => {
  const f = rawEditorialFixture(); delete f.segment.firstFrameProvenance;
  f.manifest.executability.generationGuidance[0].finalEditDurationSec = 8;
  f.manifest.executability.generationGuidance[0].generationDurationSec = 9;
  assert.equal(reconcileCapabilityManifestSegmentIds(f.manifest, [f.segment]).manifest, f.manifest);
});
