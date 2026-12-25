import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { compileProjectAssetManifest, verifySourceTimedGraphicOverlayMaps } from '../../src/commands/assets.js';
import { assertRequiredAnonymousBrollControllers } from '../../src/commands/compile-seedance.js';
import { initializeProject } from '../../src/services/project-service.js';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';
import { sha256File } from '../../src/storage/checksum.js';

test('project asset compilation refuses an invalidated locked story plan', async () => {
  const root = await mkdtemp(join(tmpdir(), 'assets-invalidated-story-'));
  await initializeProject(root, { projectId: 'ASSETS-INVALIDATED-STORY', workflowVersion: 2 });
  const state = await readJson(join(root, 'project-state.json'));
  state.artifacts.push({
    id: 'story-old', type: 'story_plan', revision: 1, status: 'locked', path: 'planning/story-old.json',
    sha256: 'a'.repeat(64), lockedByReviewId: 'review-story-old',
    invalidatedByScopeRevisionId: 'direction-revision-2', invalidationReason: 'scope changed'
  });
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  await assert.rejects(
    compileProjectAssetManifest(root, 'segment-001'),
    /requires a locked human-reviewed story_plan/
  );
});

test('source-timed B-roll map rejects a current-binding or frame-window drift', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'assets-broll-overlay-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const path = 'planning/overlay-map.json';
  const map = {
    schemaVersion: 1,
    id: 'source-timed-graphic-overlay-map-v1',
    kind: 'source_timed_post_graphics_responsibility_map',
    sourceVideo: { artifactId: 'source-video', artifactRevision: 1, artifactSha256: 'a'.repeat(64) },
    sourceFacts: { artifactId: 'source-facts', artifactRevision: 2, artifactSha256: 'b'.repeat(64) },
    storyPlan: { artifactId: 'story-plan', artifactRevision: 6, artifactSha256: 'c'.repeat(64) },
    segmentation: { artifactId: 'segmentation', artifactRevision: 5, artifactSha256: 'd'.repeat(64) },
    modelExclusionRule: 'No generated B-roll prompt may ask Seedance to render readable text, subtitles, labels, arrows, red guide lines, logos, watermarks, disclaimers, or marketing claims.',
    postProductionRule: 'After a B-roll candidate passes Gate 5 and is trimmed to the locked source window, rebuild approved graphics as deterministic post-production layers. Do not copy source pixels. Generated B-roll is not a claim-approval surface.',
    finalAudioRule: 'All outputs keep generated audio from the generation node; no audio is added or replaced after generation.',
    entries: [{
      segmentId: 'segment-003', sourceRowId: 'BR001', sourceWindowSec: [4.566667, 6.466667], sourceFramesInclusive: [137, 193],
      graphicsToRebuildAfterGeneration: ['labels'], geometryAuthority: 'two stable vertical columns only',
      mustNotCarryFromController: ['any source text pixels', 'logo or brand pixels', 'marketing-claim wording']
    }]
  };
  const writeMap = async () => {
    await writeJsonAtomic(join(root, path), map);
    return sha256File(join(root, path));
  };
  const controller = async () => ({
    id: 'anonymous-broll-control-br001-r1-frame137-193', type: 'director_view_proxy', mediaKind: 'video', sha256: 'e'.repeat(64),
    responsibility: 'source-relative composition, camera scale, pacing, action clock, non-head blocking, occlusion, and trim boundary only',
    mustNotControl: ['readable text', 'gray face masks', 'source audio', 'final audio'],
    sourceTimedGraphicOverlayMap: { id: map.id, path, sha256: await writeMap(), entrySegmentId: 'segment-003' }
  });
  const expected = {
    sourceVideo: structuredClone(map.sourceVideo), sourceFacts: structuredClone(map.sourceFacts), storyPlan: structuredClone(map.storyPlan), segmentation: structuredClone(map.segmentation),
    sourceFactTimeline: [{ rowId: 'BR001', startSec: 4.566667, endSec: 6.466667 }], sourceWindow: [4.566667, 6.466667], sourceFrameRate: 30
  };
  const item = await controller();
  assert.equal((await verifySourceTimedGraphicOverlayMaps(root, { items: [item] }, 'segment-003', expected)).length, 1);

  map.sourceVideo.artifactSha256 = 'f'.repeat(64);
  item.sourceTimedGraphicOverlayMap.sha256 = await writeMap();
  await assert.rejects(
    verifySourceTimedGraphicOverlayMaps(root, { items: [item] }, 'segment-003', expected),
    /sourceVideo does not match the current locked artifact/
  );

  map.sourceVideo.artifactSha256 = 'a'.repeat(64);
  map.entries[0].sourceFramesInclusive = [137, 192];
  item.sourceTimedGraphicOverlayMap.sha256 = await writeMap();
  await assert.rejects(
    verifySourceTimedGraphicOverlayMaps(root, { items: [item] }, 'segment-003', expected),
    /frame range does not match/
  );

  // An old map that discards generated audio and remuxes the original track is forbidden.
  map.entries[0].sourceFramesInclusive = [137, 193];
  map.finalAudioRule = 'All outputs discard generated audio. The final edit remuxes the complete original AAC packet stream.';
  item.sourceTimedGraphicOverlayMap.sha256 = await writeMap();
  await assert.rejects(
    verifySourceTimedGraphicOverlayMaps(root, { items: [item] }, 'segment-003', expected),
    /该策略已被用户禁止/
  );
});

test('a B-roll segment cannot compile around an omitted map-bound controller', () => {
  const segment = { id: 'segment-003', segmentAssetRequirements: ['anonymous-broll-control-br001', 'source-timed-graphic-overlay-map'] };
  assert.throws(
    () => assertRequiredAnonymousBrollControllers(segment, [], { videoInputs: [] }),
    /requires exactly 1 map-bound anonymous controller video input/
  );
});
