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

function adopted() {
  const value = narration();
  value.shots[0].scenePhotography = { sceneFacts: ['绿窗、木桌和窗光保持不变'], photography: ['人物甲脸部清楚，背景柔化'] };
  const c = value.shots[0].spatialContract;
  c.attentionPlan = { focalSubjectId: '人物甲', visualPriority: '先看右手点击，再看抬眼反应', supportingSubjects: [] };
  c.keyProps = [{ propId: '手机', immutableStructure: ['黑色外壳', '原有屏幕比例'] }];
  c.keyPropStates[0].usageState = '屏幕未亮';
  c.keyPropStates[1].usageState = '屏幕点亮';
  return value;
}

test('tutorial methods validate and share clean Chinese authoring/archive evidence', () => {
  const value = adopted(); const before = JSON.stringify(value);
  assert.equal(lintShotNarration(value).passed, true);
  const prose = renderDirectorScreenConstraints(value, manifest, 'b'.repeat(64));
  const archive = renderDirectorCapabilityCapsules(value, manifest, 'b'.repeat(64));
  for (const text of ['场景基准只负责布局、材质与基础光线', '当前镜头摄影', '观看重点：人物甲', '道具不变结构：手机保持黑色外壳', '使用状态=屏幕点亮']) {
    assert.ok(prose.includes(text)); assert.ok(archive.includes(text));
  }
  assert.doesNotMatch(prose, /scenePhotography|attentionPlan|usageState|immutableStructure/);
  assert.equal(lintSeedanceExecutionPrompt(prose).decision, 'PASS');
  assert.equal(JSON.stringify(value), before);
});

for (const [name, mutate, pattern] of [
  ['unknown focal subject', v => v.shots[0].spatialContract.attentionPlan.focalSubjectId = '人物乙', /declared in subjects/],
  ['duplicate focus', v => v.shots[0].spatialContract.attentionPlan.supportingSubjects.push({subjectId:'人物甲',visibility:'visible',treatment:'静静听'}), /repeat focus/],
  ['unknown prop', v => v.shots[0].spatialContract.keyProps[0].propId='火把', /keyPropStates/],
  ['state-only change missing trigger', v => { const c=v.shots[0].spatialContract; c.keyPropStates[1]={...c.keyPropStates[0],atBeat:'点击后',usageState:'屏幕点亮'}; }, /changeTrigger/],
  ['blank scene fact', v => v.shots[0].scenePhotography.sceneFacts=[' '], /sceneFacts/],
  ['unknown photography field', v => v.shots[0].scenePhotography.resolution='1080p', /not supported/]
]) test(`tutorial contracts block ${name}`, () => {
  const value=adopted(); mutate(value);
  assert.throws(() => assertShotNarration(value), pattern);
  assert.throws(() => renderDirectorScreenConstraints(value, manifest, 'b'.repeat(64)), pattern);
});

test('offscreen supporting person stays offscreen and required visibility contradictions fail', () => {
  const v=adopted(), c=v.shots[0].spatialContract;
  c.subjects.push({...c.subjects[0],subjectId:'人物乙',screenPosition:'画外'});
  c.attentionPlan.supportingSubjects=[{subjectId:'人物乙',visibility:'offscreen',treatment:'保留画外声，不把人物拉入画面'}];
  assert.match(renderDirectorScreenConstraints(v,manifest,'b'.repeat(64)), /人物乙留在画外/);
  c.requiredSubjects.push('人物乙');
  assert.throws(() => assertShotNarration(v), /offscreen contradicts/);
});

test('single useful prop state and scene-only product shot need no three-state or people contract', () => {
  const v=adopted(); v.shots[0].spatialContract.keyPropStates.length=1;
  assert.equal(lintShotNarration(v).passed,true);
  const legacy=narration(null);
  legacy.shots[0].scenePhotography={sceneFacts:['产品固定在桌面'],photography:['固定机位清楚拍摄接缝']};
  assert.equal(lintShotNarration(legacy).passed,true);
  assert.match(renderDirectorScreenConstraints(legacy,manifest,'b'.repeat(64)), /产品固定在桌面/);
  assert.doesNotMatch(renderDirectorScreenConstraints(legacy,manifest,'b'.repeat(64)), /观看重点|微动作|道具不变结构/);
});

for (const invalid of [false,true]) test(`actual compile fallback validates tutorial scene evidence (${invalid?'blocks invalid':'archives valid'})`, async t => {
  const root = await mkdtemp(join(tmpdir(), 'tutorial-methods-compile-'));
  t.after(() => rm(root, {recursive:true,force:true}));
  await cp(new URL('../fixtures/project-ready/', import.meta.url),root,{recursive:true});
  const statePath=join(root,'project-state.json'), state=JSON.parse(await readFile(statePath,'utf8'));
  const artifact=state.artifacts.find(item=>item.type==='shot_narration');
  const sourcePath=join(root,artifact.path), payload=JSON.parse(await readFile(sourcePath,'utf8'));
  payload.shots[0].scenePhotography=adopted().shots[0].scenePhotography;
  if(invalid) payload.shots[0].scenePhotography.sceneFacts=[' '];
  else payload.shots[0].spatialContract=adopted().shots[0].spatialContract;
  const bytes=JSON.stringify(payload,null,2)+'\n'; await writeFile(sourcePath,bytes);
  artifact.sha256=createHash('sha256').update(bytes).digest('hex');
  state.artifacts.find(item=>item.type==='seedance_prompt').narrationSha256=artifact.sha256;
  await writeFile(statePath,JSON.stringify(state,null,2)+'\n');
  const reviewPath=join(root,'reviews',`${artifact.lockedByReviewId}.json`), review=JSON.parse(await readFile(reviewPath,'utf8'));
  review.artifactSha256=artifact.sha256; await writeFile(reviewPath,JSON.stringify(review,null,2)+'\n');
  if(invalid) await assert.rejects(()=>runCompileSeedance(['--project',root,'--segment','segment-001']),/sceneFacts/);
  else {
    const result=await runCompileSeedance(['--project',root,'--segment','segment-001']);
    const archive=await readFile(join(root,'prompts/segment-001/capsule-archive.txt'),'utf8');
    assert.match(archive,/当前镜头摄影/); assert.match(archive,/使用状态=屏幕点亮/);
    const pkg=JSON.parse(await readFile(result.path,'utf8'));
    assert.equal(pkg.governanceBindings.shotNarration.sha256,artifact.sha256);
  }
});

test('optional tutorial schema shapes match runtime accepted fields and remain optional', async () => {
  const schema=JSON.parse(await readFile(new URL('../../schemas/shot-narration.schema.json',import.meta.url),'utf8'));
  const shot=schema.properties.shots.items, spatial=shot.properties.spatialContract;
  assert.ok(!shot.required.includes('scenePhotography'));
  for (const name of ['attentionPlan','keyProps']) assert.ok(!spatial.required.includes(name));
  assert.ok(!spatial.properties.keyPropStates.items.required.includes('usageState'));
  const v=adopted().shots[0];
  for (const [shape, example] of [
    [shot.properties.scenePhotography,v.scenePhotography],
    [spatial.properties.attentionPlan,v.spatialContract.attentionPlan],
    [spatial.properties.keyProps.items,v.spatialContract.keyProps[0]]
  ]) {
    assert.equal(shape.additionalProperties,false);
    assert.deepEqual(Object.keys(example).sort(),Object.keys(shape.properties).sort());
    for (const name of shape.required) assert.ok(Object.hasOwn(example,name));
  }
  assert.deepEqual(spatial.properties.attentionPlan.properties.supportingSubjects.items.properties.visibility.enum,['visible','offscreen']);
});
