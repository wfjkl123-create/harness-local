import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { initializeProject } from '../../src/services/project-service.js';
import { readJson, writeJsonAtomic } from '../../src/storage/json-store.js';
import { routeLockedStoryPlan, activateLockedCapabilityManifest } from '../../src/services/director-route-service.js';
import { registerArtifact } from '../../src/services/intake-service.js';
import { autoLockArtifact } from '../../src/services/review-service.js';
import { creativeBrief } from '../helpers/creative-brief-fixture.js';

function validPlan(overrides = {}) {
  const shot = (value, closePerformance = false) => ({
    ...value,
    segmentId: 'segment-001',
    sceneId: 'scene-001',
    characterIds: ['character-a'],
    directorIntent: {
      narrativeFunction: value.purpose,
      valueTurn: `${value.startState} -> ${value.endState}`,
      povCharacter: 'character-a',
      powerShift: '质疑者只能在看见演示结果后改变判断',
      subtext: '设计师停止争辩，把判断权交给可见证据',
      feltIntent: '观众从不确定转为看见可以复核的产品证据',
      whyThisShot: `${value.shotContract}持续看清主体动作和终点，不用切镜掩盖过程`,
      audienceAttention: value.subjectAction,
      expressiveDetail: value.blocking,
      intentCarriers: [
        { channel: 'camera', instruction: value.shotContract, visibleEvidence: value.endState },
        { channel: 'blocking', instruction: value.blocking, visibleEvidence: value.subjectAction }
      ],
      signals: {
        hasDialogue: false, emotionalTurn: false, relationshipBeat: false, closePerformance,
        requiresMutualEyeLine: false, complexBlocking: false, complexPhysicalAction: false,
        viralRemake: false, productInteraction: 'display'
      }
    }
  });
  return {
    schemaVersion: 2, id: 'story-plan-v1', projectId: 'STORY-1', creativeBriefId: 'creative-brief-v1',
    finalExecutionDecision: {
      segmentationStrategy: 'story_beat',
      segmentationRationale: '完整 Shotlist 证明按情节闭环比 Gate 1 暂定单段更准确',
      assetExecutionMode: 'mixed', videoExecutionMode: 'sequential',
      parallelPlan: ['独立身份与场景资产可并行，视频按连续性串行'],
      assetScopeBasis: '从三镜 Shotlist 的人物、场景和产品交互风险反推'
    },
    directorPlan: {
      projectType: 'product_demo', directorialVoice: '克制写实，以可见产品证据推动判断变化',
      audienceFeltIntent: '观众从怀疑转为看见可复核的现场结果', visualStrategy: '每镜只保留一个动作重点',
      rhythmStrategy: '动作完成后保留反应时间', realismStrategy: '保留自然停顿和细微重心变化'
    },
    story: {
      logline: '谨慎的设计师面对质疑，用一次真实演示证明自己的产品', storyPromise: '观众看到怀疑被可见证据改变',
      initialCondition: '设计师拿着产品站在工作台后，被同事质疑', objective: '让同事相信产品确实有效',
      centralConflict: '口头解释无效，只有现场结果能改变对方', turn: '同事亲手确认材料变化',
      climax: '设计师停止解释并完成一次清楚的产品演示', finalOutcome: '同事放下质疑并主动拿起产品查看', tone: '克制写实'
    },
    characters: [{
      characterId: 'character-a', tag: 'Character A', role: '设计师', background: '长期做产品研发，对夸张宣传保持警惕',
      personality: '谨慎克制，压力下反而更少说话', stance: '只接受能被看见的证据', objective: '证明产品价值', obstacle: '同事不相信口头说明',
      appearance: '三十岁原创女性，黑色齐肩发，米白上衣', wardrobeLock: '米白上衣和深灰长裤全片不变',
      relationshipMap: '与同事平等，但专业判断受到挑战', arc: '从解释转为用行动证明'
    }],
    script: { scenes: [{ sceneId: 'scene-001', location: '工作室', timeOfDay: '白天', sceneFunction: '完成怀疑到相信的转折', pov: '设计师', powerShift: '从质疑者转向设计师', subtext: '她不再争辩', beats: ['质疑出现', '演示完成', '对方确认'], dialogue: [] }] },
    videoSegments: [{ segmentId: 'segment-001', startSec: 0, endSec: 15, sceneIds: ['scene-001'], storyBeat: '完成一次演示并让质疑者改变行为', splitReason: '故事在可见结果出现时完成', continuityStrategy: 'canonical_open' }],
    shotPlanning: {
      mode: 'shotlist', roughStoryboardPreview: null, continuousTakePlan: null,
      shots: [
        shot({ shotId: 'S01_SH01', durationSec: 5, purpose: '建立质疑', subjectAction: '同事把产品推回桌面', shotContract: '中景固定机位', blocking: '两人隔桌相对', startState: '产品在同事手中', endState: '产品停在设计师面前', continuityAnchors: ['人物', '产品', '桌面方向'], audio: '桌面摩擦声', risks: ['手与产品接触'] }),
        shot({ shotId: 'S01_SH02', durationSec: 5, purpose: '完成演示', subjectAction: '设计师拿起产品并完成一次清楚操作', shotContract: '近景缓慢推进', blocking: '设计师居中，同事保持背景微动作', startState: '产品在桌面', endState: '演示结果朝向同事', continuityAnchors: ['人物', '产品结构', '光线'], audio: '材料摩擦声', risks: ['产品结构'] }, true),
        shot({ shotId: 'S01_SH03', durationSec: 5, purpose: '兑现转折', subjectAction: '同事主动拿起产品仔细查看', shotContract: '反应近景固定', blocking: '同事前景，设计师背景静止', startState: '结果朝向同事', endState: '同事低头查看产品', continuityAnchors: ['人物', '产品', '屏幕方向'], audio: '环境声减弱', risks: ['手与视线'] }, true)
      ]
    },
    assetPlan: [
      { assetType: 'character_board', decision: 'required', reason: '两个人物跨镜头出现' },
      { assetType: 'scene_multiview', decision: 'required', reason: '正反机位需要固定工作室空间' },
      { assetType: 'camera_blocking', decision: 'conditional', reason: '只有两人站位不清时启用' },
      { assetType: 'mannequin_grid', decision: 'skipped', reason: '不是爆款复刻且动作简单' }
    ],
    ...overrides
  };
}


async function prepared(reuse = false) {
  const root = await mkdtemp(join(tmpdir(), 'capability-activation-'));
  await initializeProject(root, { projectId: 'STORY-1', workflowVersion: 2 });
  const brief = creativeBrief();
  const plan = validPlan({ targetDurationSec: 15, creativeDecision: brief.creativeDecision });
  if (reuse) {
    plan.assetPlan[0].reason = '复用已人审三人最小单视图身份资产，不再生成候选或全量四视图。';
    plan.finalExecutionDecision.assetScopeBasis = '只复用选定孙女B/奶奶/女儿身份及衣着。';
  }
  await writeJsonAtomic(join(root, 'planning/story.json'), plan);
  const sha256 = createHash('sha256').update(`${JSON.stringify(plan, null, 2)}\n`).digest('hex');
  const state = await readJson(join(root, 'project-state.json'));
  state.artifacts.push({ id: plan.id, type: 'story_plan', revision: 1, status: 'locked', path: 'planning/story.json', sha256, lockedByReviewId: 'fixture-story-review' });
  await writeJsonAtomic(join(root, 'reviews/fixture-story-review.json'), { artifactId: plan.id, artifactSha256: sha256, actor: 'human', decision: 'approved' });
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  const routed = await routeLockedStoryPlan(root);
  const base = routed.artifact;
  const payload = await readJson(join(root, base.path));
  const derived = { ...payload, id: `${base.id}-derived`, supersedesArtifactId: base.id };
  const path = 'planning/derived.json';
  await writeJsonAtomic(join(root, path), derived);
  await registerArtifact(root, { ...base, id: derived.id, path, status: 'draft', revision: base.revision + 1, supersedesArtifactId: base.id });
  await autoLockArtifact(root, derived.id, 'test verified derivative');
  return { root, base, derived };
}

test('explicit activation validates and activates a locked same-story compiled successor', async () => {
  const { root, derived } = await prepared();
  const result = await routeLockedStoryPlan(root, undefined, { capabilityManifestId: derived.id });
  assert.equal(result.activated, true);
  assert.equal((await readJson(join(root, 'project-state.json'))).verifiedCapabilityManifestId, derived.id);
});

for (const [name, patch, pattern] of [
  ['wrong story', { storyPlanId: 'other-story' }, /current locked story ID\/SHA/],
  ['unlocked target', { status: 'draft' }, /continuous locked/],
  ['broken predecessor chain', { supersedesArtifactId: 'missing-parent' }, /descriptor and file disagree|continuous locked/],
  ['invalidated target', { invalidatedByScopeRevisionId: 'scope-2', invalidationReason: 'test scope change' }, /invalidated/]
]) test(`activation rejects ${name} without changing the pointer`, async () => {
  const { root, base, derived } = await prepared();
  const state = await readJson(join(root, 'project-state.json'));
  Object.assign(state.artifacts.find(a => a.id === derived.id), patch);
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  await assert.rejects(activateLockedCapabilityManifest(root, derived.id), pattern);
  assert.equal((await readJson(join(root, 'project-state.json'))).verifiedCapabilityManifestId, base.id);
});

test('activation rejects a forged root even with valid file and review hashes', async () => {
  const { root, base, derived } = await prepared();
  const state = await readJson(join(root, 'project-state.json'));
  const artifact = state.artifacts.find(a => a.id === base.id);
  const payload = await readJson(join(root, artifact.path));
  payload.projectRequiredAssets = [];
  await writeJsonAtomic(join(root, artifact.path), payload);
  artifact.sha256 = createHash('sha256').update(`${JSON.stringify(payload, null, 2)}\n`).digest('hex');
  const review = await readJson(join(root, 'reviews', `${artifact.lockedByReviewId}.json`));
  review.artifactSha256 = artifact.sha256;
  await writeJsonAtomic(join(root, 'reviews', `${artifact.lockedByReviewId}.json`), review);
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  await assert.rejects(activateLockedCapabilityManifest(root, derived.id), /originate from the compiled story capability/);
});

for (const [name, patch, pattern] of [
  ['wrong story SHA', { storyPlanSha256: 'b'.repeat(64) }, /current locked story ID\/SHA/],
  ['missing reviewed predecessor', { supersedesArtifactId: 'missing-reviewed-parent' }, /continuous locked/],
  ['cycle', {}, /cycle|cannot supersede itself/]
]) test(`activation rejects a fully rehashed ${name}`, async () => {
  const { root, derived } = await prepared();
  const state = await readJson(join(root, 'project-state.json'));
  const artifact = state.artifacts.find(a => a.id === derived.id);
  const payload = await readJson(join(root, artifact.path));
  const mutation = name === 'cycle' ? { supersedesArtifactId: derived.id } : patch;
  Object.assign(artifact, mutation);
  Object.assign(payload, mutation);
  await writeJsonAtomic(join(root, artifact.path), payload);
  artifact.sha256 = createHash('sha256').update(`${JSON.stringify(payload, null, 2)}\n`).digest('hex');
  const reviewPath = join(root, 'reviews', `${artifact.lockedByReviewId}.json`);
  const review = await readJson(reviewPath);
  review.artifactSha256 = artifact.sha256;
  await writeJsonAtomic(reviewPath, review);
  await writeJsonAtomic(join(root, 'project-state.json'), state);
  await assert.rejects(activateLockedCapabilityManifest(root, derived.id), pattern);
});

async function rewriteFixtureArtifact(root, id, change) {
 const state = await readJson(join(root, 'project-state.json'));
 const a = state.artifacts.find(item => item.id === id);
 const payload = await readJson(join(root, a.path));
 change(payload);
 await writeJsonAtomic(join(root, a.path), payload);
 a.sha256 = createHash('sha256').update(`${JSON.stringify(payload, null, 2)}\n`).digest('hex');
 const reviewPath = join(root, 'reviews', `${a.lockedByReviewId}.json`);
 const review = await readJson(reviewPath);review.artifactSha256 = a.sha256;
 await writeJsonAtomic(reviewPath, review);await writeJsonAtomic(join(root, 'project-state.json'), state);
}

test('a correct successor repairs an immutable historical bad coverage source and old compiled identity scope', async () => {
 const { root, base, derived } = await prepared(true);
 const correct = await readJson(join(root, 'planning/derived.json'));
 await rewriteFixtureArtifact(root, base.id, payload => {
   delete payload.identityCoverageResolution;
   const board = assets => assets.map(a => a === 'character_identity_single_view' ? 'character_board' : a);
   payload.projectRequiredAssets = board(payload.projectRequiredAssets);
   payload.shots.forEach(s => { s.requiredAssets = board(s.requiredAssets); });
   for (const id in payload.requiredAssetsBySegment) payload.requiredAssetsBySegment[id] = board(payload.requiredAssetsBySegment[id]);
 });
 await rewriteFixtureArtifact(root, derived.id, payload => { payload.identityCoverageResolution.source.assetScopeBasis = 'summary only, invalid schema'; });
 correct.id += '-repaired';correct.supersedesArtifactId = derived.id;
 await writeJsonAtomic(join(root, 'planning/repaired.json'), correct);
 await registerArtifact(root, { id: correct.id, type: 'capability_manifest', revision: 3, status: 'draft', path: 'planning/repaired.json', storyPlanId: correct.storyPlanId, storyPlanSha256: correct.storyPlanSha256, routeVersion: correct.routeVersion, routePrecision: 'explicit_v2', storyPlanSchemaVersion: 2, supersedesArtifactId: derived.id });
 await autoLockArtifact(root, correct.id, 'test correct immutable successor');
 assert.equal((await activateLockedCapabilityManifest(root, correct.id)).artifact.id, correct.id);
});

test('final target summary source is rejected even when schema clauses and review hash pass', async () => {
 const { root, derived } = await prepared(true);
 await rewriteFixtureArtifact(root, derived.id, payload => { payload.identityCoverageResolution.source.assetScopeBasis += ' 摘要增补'; });
 await assert.rejects(activateLockedCapabilityManifest(root, derived.id), /actual locked story scope/);
});

test('final explicit activation cannot omit approved identity coverage provenance', async () => {
 const { root, derived } = await prepared(true);
 await rewriteFixtureArtifact(root, derived.id, payload => { delete payload.identityCoverageResolution; });
 await assert.rejects(activateLockedCapabilityManifest(root, derived.id), /actual locked story scope/);
});
