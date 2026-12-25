import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initializeProject } from '../../src/services/project-service.js';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';
import { sha256File } from '../../src/storage/checksum.js';
import { storyPlanSegmentationFingerprint } from '../../src/domain/story-plan.js';
import { persistSegmentation } from '../../src/services/segmentation-workflow-service.js';
import { runSegments } from '../../src/commands/segments.js';

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'story-bound-segments-'));
  await initializeProject(root, { projectId: 'BOUND-SEGMENTS' });
  const units = [0.5, 0.7, 0.8].map((duration, i) => ({
    segmentId: `po-unit-0${i + 1}`, startSec: [0, 0.5, 1.2][i], endSec: [0.5, 1.2, 2][i],
    generationCoverage: { durationSec: 4, editInSec: 0, editOutSec: duration },
    depthTransport: { sourceFrameRange: [[0, 15], [15, 36], [36, 60]][i] }
  }));
  const story = { id: 'story-current', videoSegments: units };
  const path = 'planning/story-current.json';
  await writeJsonAtomic(join(root, path), story);
  const sha256 = await sha256File(join(root, path));
  const state = await readJson(join(root, 'project-state.json'));
  state.artifacts.push({ id: story.id, type: 'story_plan', revision: 1, path, sha256, status: 'locked', lockedByReviewId: 'review-story' });
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  await writeJsonAtomic(join(root, 'reviews/review-story.json'), { actor: 'human', decision: 'approved', artifactId: story.id, artifactSha256: sha256 });
  const input = { storyPlanBinding: { storyPlanId: story.id, storyPlanSemanticSha256: storyPlanSegmentationFingerprint(story) }, segments: units.map((unit, i) => ({
    id: unit.segmentId, duration: unit.endSec - unit.startSec, narrativeTask: 'source product-only shot',
    startState: { sourceStartSec: unit.startSec, sourceStartFrame: unit.depthTransport.sourceFrameRange[0] },
    endState: { sourceEndSec: unit.endSec, sourceEndFrameExclusive: unit.depthTransport.sourceFrameRange[1] },
    actionNodes: [], projectAssetIds: ['approved-product'], segmentAssetRequirements: [],
    previousSegmentId: i ? units[i - 1].segmentId : null, nextSegmentId: units[i + 1]?.segmentId ?? null,
    generationCoverage: unit.generationCoverage, status: 'awaiting_review'
  })) };
  return { root, input, state, path };
}

const persist = (root, input) => persistSegmentation(root, { ...input, id: 'segmentation-current', path: 'segments/current.json' });

test('official CLI retains all three exact locked story IDs and source intervals', async () => {
  const { root, input } = await fixture();
  await writeJsonAtomic(join(root, 'input.json'), input);
  await runSegments(['--project', root, '--input', 'input.json', '--artifact', 'segmentation-current', '--output', 'segments/current.json']);
  const result = await readJson(join(root, 'segments/current.json'));
  assert.deepEqual(result.segments, input.segments);
});

test('noncanonical IDs cannot be granted by unbound or fake bindings', async () => {
  const { root, input } = await fixture();
  await assert.rejects(persist(root, { segments: input.segments }), /current locked bound/);
  input.storyPlanBinding.storyPlanSemanticSha256 = 'a'.repeat(64);
  await assert.rejects(persist(root, input), /fingerprint mismatch/);
});

for (const [label, mutate] of [
  ['ID order', d => { d.segments[0].id = 'other-id'; }],
  ['duration', d => { d.segments[1].duration = 4; }],
  ['source seconds', d => { d.segments[1].startState.sourceStartSec = 0; }],
  ['source frames', d => { d.segments[2].endState.sourceEndFrameExclusive = 61; }],
  ['generation coverage', d => { d.segments[0].generationCoverage.durationSec = 5; }],
  ['neighbor chain', d => { d.segments[1].previousSegmentId = null; }],
  ['count', d => { d.segments.pop(); }],
  ['timeRange', d => { d.segments[0].timeRange = [0, 4]; }]
]) test(`bound recovery rejects changed ${label} without writes`, async () => {
  const { root, input } = await fixture();
  const before = await readJson(join(root, 'project-state.json'));
  mutate(input);
  await assert.rejects(persist(root, input));
  assert.deepEqual(await readJson(join(root, 'project-state.json')), before);
});

for (const condition of ['invalidated', 'unlocked', 'changed bytes']) test(`bound recovery rejects ${condition} story`, async () => {
  const { root, input, state, path } = await fixture();
  if (condition === 'changed bytes') await writeJsonAtomic(join(root, path), { id: 'changed' });
  else {
    if (condition === 'invalidated') {
      state.artifacts[0].invalidatedByScopeRevisionId = 'scope-2';
      state.artifacts[0].invalidationReason = 'superseded direction';
    }
    else state.artifacts[0].status = 'draft';
    await writeJsonAtomic(join(root, 'project-state.json'), state);
  }
  await assert.rejects(persist(root, input), /current locked bound|checksum changed/);
});


test('matching bytes without matching human approval cannot grant the ID exception', async () => {
  const { root, input } = await fixture();
  await writeJsonAtomic(join(root, 'reviews/review-story.json'), {
    actor: 'human', decision: 'approved', artifactId: 'story-current', artifactSha256: 'b'.repeat(64)
  });
  await assert.rejects(persist(root, input), /review checksum binding/);
});

async function lockedOrderFixture() {
  const { root, input } = await fixture();
  const artifact = await persist(root, input);
  const { autoLockArtifact } = await import('../../src/services/review-service.js');
  await autoLockArtifact(root, artifact.id, 'isolated story-bound ID recovery');
  return { root, state: await readJson(join(root, 'project-state.json')) };
}

test('asset compiler retains proven story order and rejects caller-created arrays', async () => {
  const { root, state } = await lockedOrderFixture();
  const { loadCanonicalSegments } = await import('../../src/commands/assets.js');
  const { compileAssetManifest } = await import('../../src/services/asset-service.js');
  const segments = await loadCanonicalSegments(root, state);
  const artifacts = ['script', 'shotlist'].map(type => ({ id: `${type}-1`, type, revision: 1, status: 'locked', path: `${type}.json`, lockedByReviewId: 'review-old' }));
  artifacts.push({ id: 'approved-product', type: 'project_asset', assetType: 'product_reference', revision: 1, status: 'locked', path: 'product.png', sha256: 'c'.repeat(64), lockedByReviewId: 'review-product' });
  const project = { ...state, workflowVersion: 1, artifacts: [...state.artifacts, ...artifacts], segments };
  const manifest = compileAssetManifest(project, segments[0]);
  assert.equal(manifest.segmentId, 'po-unit-01');
  assert.throws(() => compileAssetManifest({ ...project, segments: structuredClone(segments) }, segments[0]), /invalid segment ID/);
  const invalidArtifacts = structuredClone(project.artifacts);
  invalidArtifacts.find(a => a.type === 'story_plan').invalidatedByScopeRevisionId = 'new-scope';
  assert.throws(() => compileAssetManifest({ ...project, artifacts: invalidArtifacts }, segments[0]), /invalid segment ID/);
  segments[0].duration = 4;
  assert.throws(() => compileAssetManifest(project, segments[0]), /invalid segment ID/);
});

test('downstream proof is denied after current story binding becomes invalidated', async () => {
  const { root, state } = await lockedOrderFixture();
  const { loadCanonicalSegments } = await import('../../src/commands/assets.js');
  state.artifacts.find(a => a.type === 'story_plan').invalidatedByScopeRevisionId = 'later-scope';
  state.artifacts.find(a => a.type === 'story_plan').invalidationReason = 'later direction';
  await assert.rejects(loadCanonicalSegments(root, state), /current locked bound/);
});

async function historyFixture() {
  const f=await fixture();
  const current=f.state.artifacts.find(a=>a.type==='story_plan');current.revision=2;
  const oldStory={id:'story-historical',videoSegments:[{segmentId:'old-unit',startSec:0,endSec:2}]};
  const path='planning/story-historical.json';await writeJsonAtomic(join(f.root,path),oldStory);const sha256=await sha256File(join(f.root,path));
  f.state.artifacts.push({id:oldStory.id,type:'story_plan',revision:1,path,sha256,status:'locked',lockedByReviewId:'review-historical'});
  await writeJsonAtomic(join(f.root,'reviews/review-historical.json'),{actor:'human',decision:'approved',artifactId:oldStory.id,artifactSha256:sha256});
  await writeJsonAtomic(join(f.root,'project-state.json'),f.state);return {...f,oldStory};
}
test('retained locked historical Story does not prevent exact latest binding',async()=>{
 const {root,input,state}=await historyFixture();await persist(root,input);
 const after=await readJson(join(root,'project-state.json'));
 for (const story of state.artifacts.filter(a=>a.type==='story_plan')) assert.deepEqual(after.artifacts.find(a=>a.id===story.id),story);
});
test('retained history cannot grant old Story ID even with its correct semantic SHA',async()=>{
 const {root,input,oldStory}=await historyFixture();input.storyPlanBinding={storyPlanId:oldStory.id,storyPlanSemanticSha256:storyPlanSegmentationFingerprint(oldStory)};
 const before=await readJson(join(root,'project-state.json'));await assert.rejects(persist(root,input),/current locked bound/);assert.deepEqual(await readJson(join(root,'project-state.json')),before);
});
test('latest Story amid locked history still rejects incorrect semantic SHA',async()=>{
 const {root,input}=await historyFixture();input.storyPlanBinding.storyPlanSemanticSha256='0'.repeat(64);await assert.rejects(persist(root,input),/semantic fingerprint mismatch/);
});
