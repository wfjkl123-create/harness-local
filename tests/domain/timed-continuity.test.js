import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runCompileSeedance } from '../../src/commands/compile-seedance.js';
import { assertShotNarration, lintShotNarration } from '../../src/domain/shot-narration.js';
import { renderDirectorCapabilityCapsules, renderDirectorScreenConstraints } from '../../src/domain/director-narration.js';
import { lintSeedanceExecutionPrompt } from '../../src/services/seedance-prompt-lint-service.js';

function spatial() {
  return {
    firstFramePolicy: 'all_required_visible', requiredSubjects: ['人物甲'], cameraSide: '桌前同一侧',
    shotMode: 'controlled_multi_shot', subjects: [{
      subjectId: '人物甲', screenPosition: '左侧', worldPosition: '窗前椅上', depthLayer: 'midground',
      bodyFacing: '朝向桌面', gazeTarget: '手机屏幕', movementDirection: '右手点击后停稳'
    }],
    backgroundAnchors: [{ viewId: '机位一', subjectId: '人物甲', anchor: '绿窗', screenRelation: '背后' }],
    cutPlan: [{ type: 'match_cut', afterBeat: '点击屏幕', reason: '点击触发场景切换', stateComparisons: [
      { element: '持机手', before: '右手', after: '右手', policy: 'preserve' },
      { element: '背景', before: '办公室', after: '海边', policy: 'change', trigger: '手指点击屏幕' }
    ] }],
    keyPropStates: [
      { propId: '手机', atBeat: '点击前', holderSubjectId: '人物甲', hand: 'right', location: '胸前', orientation: '屏幕朝向人物甲' },
      { propId: '手机', atBeat: '放下后', hand: 'none', location: '桌面中央支撑', orientation: '屏幕朝上', changeTrigger: '人物甲右手将手机放到桌面' }
    ]
  };
}
function narration(contract = spatial()) {
  return { id: '讲戏一', segmentId: 'segment-001', sourceSegmentId: 'segment-001', revision: 1, status: 'draft',
    capabilityManifestId: 'manifest-001', capabilityManifestSha256: 'b'.repeat(64),
    shots: [{ shotId: 'shot-001', physicalActions: ['人物甲右手点击手机后将手机放到桌面'], cameraMove: '固定机位',
      lightSources: ['左前窗光'], emotionThroughAction: '人物甲抬眼看向新场景', skillsApplied: ['seedance2-prompt'],
      ...(contract ? { spatialContract: contract } : {}) }] };
}
const manifest = {
  id: 'manifest-001', schemaVersion: 1, kind: 'capability_manifest', routeVersion: 'director-route-v1',
  routePrecision: 'explicit_v2', storyPlanSchemaVersion: 2, projectId: 'P1', storyPlanId: 'story-001',
  storyPlanSha256: 'a'.repeat(64), projectType: 'narrative', directorialVoice: '克制写实',
  projectRequiredAssets: [], requiredAssetsBySegment: { 'segment-001': [] }, createdAt: '2026-10-14T00:00:00Z',
  shots: [{ shotId: 'shot-001', segmentId: 'segment-001', sceneId: 'scene-001', legacyInference: false,
    requiredSkillIds: ['seedance2-prompt'], requiredAssets: [],
    capabilities: [{ id: 'director-intent-v1', reason: '切换场景' }], characterIds: ['人物甲'],
    resultContract: { intentCarriers: [], narrativeFunction: '切换场景', valueTurn: '场景变化', feltIntent: '惊讶',
      whyThisShot: '切点接力', audienceAttention: '手机与环境', expressiveDetail: '同一持机手' } }]
};

test('optional continuity facts pass public narration validation and render clean authoring prose', () => {
  const value = narration();
  const original = JSON.stringify(value);
  assert.equal(assertShotNarration(value), value);
  assert.equal(lintShotNarration(value).passed, true);
  const block = renderDirectorScreenConstraints(value, manifest, 'b'.repeat(64));
  assert.match(block, /背景锚点：机位一机位，人物甲 的背后是绿窗/);
  assert.match(block, /转场保持：点击屏幕后的切点两侧，持机手均为右手/);
  assert.match(block, /手指点击屏幕触发背景从办公室变为海边/);
  assert.match(block, /手机由人物甲用右手持握/);
  assert.match(block, /手机无人持握；位置=桌面中央支撑/);
  assert.doesNotMatch(block, /stateComparisons|holderSubjectId|policy|requiredSkillIds/);
  assert.equal(lintSeedanceExecutionPrompt(block).decision, 'PASS');
  const archive = renderDirectorCapabilityCapsules(value, manifest, 'b'.repeat(64));
  assert.match(archive, /背景锚点/);
  assert.match(archive, /转场变化/);
  assert.match(archive, /关键道具/);
  assert.equal(JSON.stringify(value), original);
});

test('legacy narration and spatial contracts remain valid without optional continuity fields', () => {
  assert.equal(lintShotNarration(narration(null)).passed, true);
  const contract = spatial();
  delete contract.backgroundAnchors;
  delete contract.keyPropStates;
  delete contract.cutPlan[0].stateComparisons;
  assert.equal(lintShotNarration(narration(contract)).passed, true);
  const block = renderDirectorScreenConstraints(narration(contract), manifest, 'b'.repeat(64));
  assert.doesNotMatch(block, /背景锚点|转场保持|转场变化|关键道具/);
});

const invalidCases = [
  ['blank anchor', c => { c.backgroundAnchors[0].anchor = ' '; }, /anchor/],
  ['unknown subject', c => { c.backgroundAnchors[0].subjectId = '人物乙'; }, /declared in subjects/],
  ['duplicate anchor', c => { c.backgroundAnchors.push({ ...c.backgroundAnchors[0], anchor: '门' }); }, /repeat viewId/],
  ['empty comparisons', c => { c.cutPlan[0].stateComparisons = []; }, /stateComparisons/],
  ['preserve contradiction', c => { c.cutPlan[0].stateComparisons[0].after = '左手'; }, /identical before/],
  ['change contradiction', c => { c.cutPlan[0].stateComparisons[1].after = '办公室'; }, /different before/],
  ['missing cut trigger', c => { delete c.cutPlan[0].stateComparisons[1].trigger; }, /trigger/],
  ['duplicate element', c => { c.cutPlan[0].stateComparisons.push(c.cutPlan[0].stateComparisons[0]); }, /repeat element/],
  ['unheld hand', c => { c.keyPropStates[1].hand = 'left'; }, /unheld prop/],
  ['held no hand', c => { c.keyPropStates[0].hand = 'none'; }, /held prop/],
  ['unknown holder', c => { c.keyPropStates[0].holderSubjectId = '人物乙'; }, /declared in subjects/],
  ['missing prop trigger', c => { delete c.keyPropStates[1].changeTrigger; }, /changeTrigger/],
  ['duplicate prop beat', c => { c.keyPropStates.push(c.keyPropStates[0]); }, /repeat propId/],
  ['blank support location', c => { c.keyPropStates[1].location = ''; }, /location/],
  ['unknown field', c => { c.backgroundAnchors[0].cameraControl = true; }, /not supported/],
  ['wrong optional type', c => { c.keyPropStates = {}; }, /keyPropStates/]
];
for (const [name, mutate, pattern] of invalidCases) {
  test(`public narration rejects ${name}; renderer cannot bypass it on a non-relationship shot`, () => {
    const contract = spatial(); mutate(contract);
    assert.throws(() => assertShotNarration(narration(contract)), pattern);
    assert.throws(() => renderDirectorScreenConstraints(narration(contract), manifest, 'b'.repeat(64)), pattern);
  });
}

test('anchors differ by view and unchanged prop state needs no change trigger', () => {
  const contract = spatial();
  contract.backgroundAnchors.push({ ...contract.backgroundAnchors[0], viewId: '机位二', anchor: '门', screenRelation: '右后方' });
  contract.keyPropStates[1] = { ...contract.keyPropStates[0], atBeat: '点击后' };
  assert.equal(lintShotNarration(narration(contract)).passed, true);
});

test('schema and runtime agree on optional shapes, enums, triggers and unknown fields', async () => {
  const schema = JSON.parse(await readFile(new URL('../../schemas/shot-narration.schema.json', import.meta.url), 'utf8'));
  const spatialSchema = schema.properties.shots.items.properties.spatialContract;
  assert.ok(!spatialSchema.required.includes('backgroundAnchors'));
  assert.ok(!spatialSchema.required.includes('keyPropStates'));
  const shapes = [
    [spatialSchema.properties.backgroundAnchors.items, spatial().backgroundAnchors[0]],
    [spatialSchema.properties.keyPropStates.items, spatial().keyPropStates[0]],
    [spatialSchema.properties.cutPlan.items.properties.stateComparisons.items, spatial().cutPlan[0].stateComparisons[1]]
  ];
  for (const [shape, example] of shapes) {
    assert.equal(shape.additionalProperties, false);
    for (const name of shape.required) assert.ok(Object.hasOwn(example, name));
    for (const [name, value] of Object.entries(example)) {
      assert.ok(Object.hasOwn(shape.properties, name));
      if (shape.properties[name].enum) assert.ok(shape.properties[name].enum.includes(value));
      if (shape.properties[name].pattern) assert.match(value, new RegExp(shape.properties[name].pattern));
    }
  }
  assert.deepEqual(spatialSchema.properties.keyPropStates.items.properties.hand.enum, ['left', 'right', 'both', 'none']);
  assert.deepEqual(spatialSchema.properties.cutPlan.items.properties.stateComparisons.items.properties.policy.enum, ['preserve', 'change']);
  assert.deepEqual(spatialSchema.properties.cutPlan.items.properties.stateComparisons.items.allOf[0].then.required, ['trigger']);
  // Runtime adds exact keyed fact comparisons that JSON Schema cannot infer.
  assert.equal(assertShotNarration(narration()).shots.length, 1);
});

for (const invalid of [false, true]) {
  test(`compile CLI validates supplied spatial evidence without directorRoute (${invalid ? 'invalid blocked' : 'valid archived'})`, async t => {
    const root = await mkdtemp(join(tmpdir(), 'timed-continuity-compile-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    await cp(new URL('../fixtures/project-ready/', import.meta.url), root, { recursive: true });
    const statePath = join(root, 'project-state.json');
    const state = JSON.parse(await readFile(statePath, 'utf8'));
    assert.equal(state.artifacts.some(item => item.type === 'capability_manifest'), false);
    const artifact = state.artifacts.find(item => item.type === 'shot_narration');
    const sourcePath = join(root, artifact.path);
    const payload = JSON.parse(await readFile(sourcePath, 'utf8'));
    payload.shots[0].spatialContract = spatial();
    if (invalid) payload.shots[0].spatialContract.cutPlan[0].stateComparisons[0].after = '左手';
    const bytes = JSON.stringify(payload, null, 2) + '\n';
    await writeFile(sourcePath, bytes);
    artifact.sha256 = createHash('sha256').update(bytes).digest('hex');
    state.artifacts.find(item => item.type === 'seedance_prompt').narrationSha256 = artifact.sha256;
    await writeFile(statePath, JSON.stringify(state, null, 2) + '\n');
    const reviewPath = join(root, 'reviews', `${artifact.lockedByReviewId}.json`);
    const review = JSON.parse(await readFile(reviewPath, 'utf8'));
    review.artifactSha256 = artifact.sha256;
    await writeFile(reviewPath, JSON.stringify(review, null, 2) + '\n');
    const args = ['--project', root, '--segment', 'segment-001'];
    if (invalid) {
      await assert.rejects(() => runCompileSeedance(args), /preserve requires identical before and after/);
    } else {
      const result = await runCompileSeedance(args);
      const packageJson = JSON.parse(await readFile(result.path, 'utf8'));
      const archive = await readFile(join(root, 'prompts/segment-001/capsule-archive.txt'), 'utf8');
      assert.match(archive, /背景锚点/);
      assert.match(archive, /转场保持/);
      assert.match(archive, /关键道具/);
      assert.equal(packageJson.governanceBindings.shotNarration.sha256, artifact.sha256);
    }
  });
}
