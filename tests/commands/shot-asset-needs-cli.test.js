import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { initializeProject } from '../../src/services/project-service.js';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';
import { sha256File } from '../../src/storage/checksum.js';
import { runImagePromptPlan } from '../../src/commands/image-prompt-plan.js';
import { visualStyleContract } from '../helpers/image-prompt-fixture.js';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'shot-asset-cli-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await initializeProject(root, { projectId: 'SHOT-ASSET-TEST', workflowVersion: 2 });
  const state = await readJson(join(root, 'project-state.json'));
  async function locked(id, type, content, extra = {}) {
    const path = `planning/${id}.json`;
    await writeJsonAtomic(join(root, path), content);
    const sha256 = await sha256File(join(root, path));
    const artifact = { id, type, revision: 1, status: 'locked', path, sha256, lockedByReviewId: `review-${id}`, ...extra };
    await writeJsonAtomic(join(root, 'reviews', `${artifact.lockedByReviewId}.json`), {
      id: artifact.lockedByReviewId, actor: 'human', decision: 'approved', artifactId: id, artifactSha256: sha256
    });
    state.artifacts.push(artifact);
    return artifact;
  }
  const story = await locked('story', 'story_plan', { schemaVersion: 2, syntheticTestOnly: true });
  const asset = await locked('face', 'project_asset', { syntheticTestOnly: true }, { characterId: 'lead', assetType: 'character_front_face_closeup_v1', profileId: 'character_front_face_closeup_v1', mediaKind: 'image' });
  const manifest = { id: 'cap', schemaVersion: 1, kind: 'capability_manifest', routeVersion: 'director-route-v7',
    routePrecision: 'explicit_v2', storyPlanSchemaVersion: 2, projectId: state.projectId,
    storyPlanId: story.id, storyPlanSha256: story.sha256, projectType: 'narrative', directorialVoice: 'minimal shot assets',
    projectRequiredAssets: [], requiredAssetsBySegment: { 'segment-001': [] }, requiredArtifactsBySegment: {},
    createdAt: '2026-10-14T00:00:00Z',
    executability: { status: 'PASS', findings: [], generationGuidance: [{ segmentId: 'segment-001', durationSec: 5 }] },
    shots: [{ shotId: 'S1', segmentId: 'segment-001', sceneId: 'scene-001', legacyInference: false,
      characterIds: ['lead'], capabilities: [{ id: 'character-performance-v1', reason: 'one face shot' }],
      requiredSkillIds: ['seedance2-prompt'], requiredAssets: [] }] };
  const cap = await locked('cap', 'capability_manifest', manifest, { storyPlanId: story.id, storyPlanSha256: story.sha256, routePrecision: 'explicit_v2', storyPlanSchemaVersion: 2, segmentIds: ['segment-001'] });
  state.verifiedCapabilityManifestId = cap.id;
  state.directorRoutingVersion = 1;
  await writeJsonAtomic(join(root, 'segments', 'segment-001.json'), { id: 'segment-001', duration: 5 });
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  const input = { id: 'reuse-face', projectId: state.projectId, capabilityManifestId: 'cap', planScope: 'project_only',
    characterBoards: [], promptIrs: [], visualStyleContract: visualStyleContract(),
    shotAssetNeeds: { kind: 'shot_asset_needs_v1', storyPlanId: story.id, storyPlanSha256: story.sha256,
      requirements: [{ id: 'face-need', shotIds: ['S1'], subjectId: 'lead', profileId: 'character_front_face_closeup_v1', viewOrState: 'front face', responsibility: 'identity', reason: 'S1 face closeup', disposition: 'reuse', assetId: asset.id, sha256: asset.sha256 }] } };
  await writeJsonAtomic(join(root, 'planning', 'input.json'), input);
  return { root, state, story, asset, input };
}

test('public CLI persists verified reuse-only shot planning without image generation', async t => {
  const f = await fixture(t);
  await promisify(execFile)(process.execPath, [fileURLToPath(new URL('../../src/cli.js', import.meta.url)), 'image-prompt-plan', '--project', f.root, '--input', 'planning/input.json']);
  const plan = await readJson(join(f.root, 'runs', 'image-prompt-plans', 'reuse-face.json'));
  assert.equal(plan.requests.length, 0);
  assert.equal(plan.shotAssetNeeds.requirements[0].sha256, f.asset.sha256);
  assert.equal(plan.dispatch.taskCount, 0);
});
for (const [name, change, pattern] of [
  ['swapped actor same SHA', async f => { f.state.artifacts.find(a => a.id === 'face').characterId = 'other-actor'; await writeJsonAtomic(join(f.root, 'project-state.json'), f.state); }, /subject ownership mismatch/],
  ['missing recorded owner', async f => { delete f.state.artifacts.find(a => a.id === 'face').characterId; await writeJsonAtomic(join(f.root, 'project-state.json'), f.state); }, /missing recorded subject ownership/],
  ['absent routed actor', async f => { f.input.shotAssetNeeds.requirements[0].subjectId = 'other-actor'; f.state.artifacts.find(a => a.id === 'face').characterId = 'other-actor'; await writeJsonAtomic(join(f.root, 'project-state.json'), f.state); await writeJsonAtomic(join(f.root, 'planning', 'input.json'), f.input); }, /absent from routed shot/],
  ['changed pixels', async f => writeFile(join(f.root, f.asset.path), 'different bytes'), /checksum changed/],
  ['invalidated reuse', async f => { f.state.artifacts.find(a => a.id === 'face').invalidatedByScopeRevisionId = 'revision'; await writeJsonAtomic(join(f.root, 'project-state.json'), f.state); }, /not current locked/],
  ['rejected review', async f => writeJsonAtomic(join(f.root, 'reviews', 'review-face.json'), { actor: 'human', decision: 'rejected', artifactId: 'face', artifactSha256: f.asset.sha256 }), /review checksum binding/],
  ['changed locked story', async f => writeFile(join(f.root, f.story.path), 'different story'), /checksum changed/],
  ['unknown shot ID', async f => { f.input.shotAssetNeeds.requirements[0].shotIds = ['invented']; await writeJsonAtomic(join(f.root, 'planning', 'input.json'), f.input); }, /actual unique routed shot/]
]) test(`shot asset CLI blocks ${name}`, async t => { const f = await fixture(t); await change(f); await assert.rejects(runImagePromptPlan(['--project', f.root, '--input', 'planning/input.json']), pattern); });
