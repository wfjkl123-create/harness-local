import test from 'node:test';
import assert from 'node:assert/strict';
import * as identityCoverageModule from '../../src/domain/director-capability.js';
import { assertCapabilityManifest, compileDirectorCapabilityManifest } from '../../src/domain/director-capability.js';
import { reconcileCapabilityManifestSegmentIds } from '../../src/services/director-route-service.js';

const sha = 'a'.repeat(64);

function singleCameraInterviewExecution() {
  const story=plan();story.characters[1]={characterId:'character-b',tag:'画外采访者',appearance:'只有画面右下伸入的手'};
  const base=story.shotPlanning.shots[0];story.shotPlanning.shots=[0,1,2].map(i=>({...structuredClone(base),shotId:`beat-${i}`,segmentId:`edit-${i}`,startSec:i*4,endSec:(i+1)*4,localStartSec:i*4,localEndSec:(i+1)*4,durationSec:4,generationUnitId:'MAIN',blocking:'采访者右侧只伸麦，女方不握麦',shotContract:'fixed interview camera'}));
  story.videoSegments=story.shotPlanning.shots.map(s=>({segmentId:s.segmentId,startSec:s.startSec,endSec:s.endSec}));
  story.generationUnits=[{id:'MAIN',shots:story.shotPlanning.shots.map(s=>s.shotId),durationSec:12,hook:1,dialogue:[{speaker:'woman',text:'approved text'}],model:'star-video2.5-draft',resolution:'480p',aspectRatio:'9:16',cameraCount:1,assistantMaySubmitPaidGeneration:false,executionControlContract:{mode:'single_shot',maximumCameraCount:1,multiShotsRequested:false,requiresActualNodeReadback:true,sourceRgbBindingAllowed:false}}];
  const execution={version:2,storyPlanId:story.id,storyPlanSha256:sha,surface:{modelKey:'star-video2.5-draft',resolution:'480p',lensMaxCount:1,multiShotsExposed:false},units:[{id:'MAIN',shotIds:story.generationUnits[0].shots,generationDuration:12,offscreenCharacterIds:['character-b'],edits:story.shotPlanning.shots.map(s=>({shotId:s.shotId,sourceInSec:s.startSec,sourceOutSec:s.endSec}))}]};
  return {story,execution};
}

test('v2 hand-only offscreen interview and same-camera beats do not invent axis/storyboard assets',()=>{
  const {story,execution}=singleCameraInterviewExecution();const result=compileDirectorCapabilityManifest(story,{storyPlanSha256:sha,executionClipPlan:execution});
  assert(!result.requiredAssetsBySegment.MAIN.includes('dialogue_axis_board'));assert(!result.requiredAssetsBySegment.MAIN.includes('storyboard'));
  assert(result.shots.every(s=>s.characterIds.length===1 && s.offscreenCharacterIds.includes('character-b')));
  delete execution.units[0].offscreenCharacterIds;const visible=compileDirectorCapabilityManifest(story,{storyPlanSha256:sha,executionClipPlan:execution});assert(visible.requiredAssetsBySegment.MAIN.includes('dialogue_axis_board'));
});
test('v2 cannot hide a visible role, and complex choreography still requires storyboard control',()=>{
  const {story,execution}=singleCameraInterviewExecution();story.characters[1].appearance='standing visible woman';assert.throws(()=>compileDirectorCapabilityManifest(story,{storyPlanSha256:sha,executionClipPlan:execution}),/hand-only/);
  const x=singleCameraInterviewExecution();x.story.shotPlanning.shots[0].directorIntent.signals.complexBlocking=true;const m=compileDirectorCapabilityManifest(x.story,{storyPlanSha256:sha,executionClipPlan:x.execution});assert(m.requiredAssetsBySegment.MAIN.includes('storyboard'));
});

test('v2 generation coverage still rejects missing or inconsistent edit end times', () => {
  for (const invalidEnd of [undefined, 3, 5, NaN]) {
    const { story, execution } = singleCameraInterviewExecution();
    story.shotPlanning.shots[0].localEndSec = invalidEnd;
    assert.throws(() => compileDirectorCapabilityManifest(story, {
      storyPlanSha256: sha, executionClipPlan: execution
    }), error => error.code === 'DIRECTOR_ROUTE_EXECUTABILITY_BLOCKED'
      && error.findings.some(finding => finding.id === 'GENERATION_UNIT_COVERAGE_INVALID'
        && finding.scope === 'beat-0' && finding.message === 'Edit clock and shot duration disagree.'));
  }
});

function intent(overrides = {}) {
  return {
    narrativeFunction: '让男主从逃避交流转为正面回应女主',
    valueTurn: '男主从回避女主视线转向主动看向她并停住',
    povCharacter: 'character-b',
    powerShift: '解释权从男主转向等待回应的女主',
    subtext: '男主嘴上轻描淡写，身体却终于承认这段关系重要',
    feltIntent: '观众从男主的回避中感到距离，再从迟来的对视中感到关系松动',
    whyThisShot: '固定双人中近景保留两人的距离，随后轻微推近到男主抬眼的终点，让对视成为唯一变化',
    audienceAttention: '先看女主等待的手，再注意到男主终于从桌面抬眼',
    expressiveDetail: '男主手指停止无意义摆动，女主没有马上微笑，只在对视后松开握紧的手',
    intentCarriers: [
      { channel: 'camera', instruction: '双人中近景固定到男主抬眼时轻微推近', visibleEvidence: '镜头终点同时保留两人的眼睛和视线方向' },
      { channel: 'performance', instruction: '男主先停手再抬眼，女主等对视建立后才松手', visibleEvidence: '两个人物反应有明确先后而非同时表演' }
    ],
    signals: {
      hasDialogue: true, emotionalTurn: true, relationshipBeat: true, closePerformance: true,
      requiresMutualEyeLine: true, complexBlocking: false, complexPhysicalAction: false,
      viralRemake: false, productInteraction: 'none'
    },
    ...overrides
  };
}

function plan(overrides = {}) {
  return {
    schemaVersion: 2,
    id: 'story-plan-v2', projectId: 'DIRECTOR-1',
    directorPlan: {
      projectType: 'narrative', transformMode: 'story_creation', directorialVoice: '克制写实', audienceFeltIntent: '看见关系变化',
      visualStrategy: '视线和手部细节承担关系表达', rhythmStrategy: '触发后先停顿再反应',
      realismStrategy: '保留呼吸、不对称和未完成动作'
    },
    story: { tone: '克制写实', storyPromise: '观众看见关系从回避转为回应' },
    characters: [{ characterId: 'character-a' }, { characterId: 'character-b' }],
    script: { scenes: [{ sceneId: 'scene-001', subtext: '两人都不愿先承认在意', powerShift: '从男主到女主', dialogue: ['你看着我。'] }] },
    videoSegments: [{ segmentId: 'segment-001', startSec: 0, endSec: 8, sceneIds: ['scene-001'] }],
    shotPlanning: {
      mode: 'shotlist', continuousTakePlan: null,
      shots: [{
        shotId: 'shot-001', segmentId: 'segment-001', sceneId: 'scene-001', characterIds: ['character-a', 'character-b'],
        durationSec: 8, purpose: '关系转折', subjectAction: '男主停止挥手并看向女主', shotContract: '双人中近景轻微推近',
        blocking: '男主画面左侧，女主右侧，互为视线方向', startState: '男主看桌面', endState: '两人对视',
        audio: '一句对白后留停顿', continuityAnchors: ['视线'], risks: ['僵硬表演'], directorIntent: intent(),
        performanceBeat: {
          trigger: '女主停止说话并等待', observableReaction: '男主手指先停住再抬眼', decision: '男主选择正面回应',
          partnerFeedback: '女主在对视建立后才松开手', cutPoint: '双方视线稳定且手部动作结束', soundRole: '对白结束后的停顿承载转折'
        }
      }]
    },
    assetPlan: [
      { assetType: 'character_board', decision: 'required', reason: '两位人物需要稳定身份' },
      { assetType: 'scene_multiview', decision: 'required', reason: '双人轴线需要固定空间' }
    ],
    ...overrides
  };
}

function approvedTwoScenePlan() {
  const value = plan();
  const baseShot = value.shotPlanning.shots[0];
  const makeShot = (number, segmentId, sceneId, characters, side) => ({
    ...structuredClone(baseShot),
    shotId: `shot-00${number}`, segmentId, sceneId, characterIds: characters,
    shotContract: '9:16 locked eye-level medium shot; fixed camera',
    blocking: `${side ? `Customer enters screen ${side}; ` : ''}adviser stays center without crossing camera axis`,
    directorIntent: intent({ signals: {
      ...baseShot.directorIntent.signals,
      requiredAssetTypes: ['initial_blocking', 'product_reference'],
      productInteraction: 'display'
    } })
  });
  value.videoSegments = [
    { segmentId: 'segment-001', sceneIds: ['scene-01'], startSec: 0, endSec: 8, continuityStrategy: 'canonical_open' },
    { segmentId: 'segment-002', sceneIds: ['scene-02'], startSec: 8, endSec: 16, continuityStrategy: 'editorial_cut' },
    { segmentId: 'segment-003', sceneIds: ['scene-02'], startSec: 16, endSec: 24, continuityStrategy: 'editorial_cut' }
  ];
  value.script.scenes = [
    { ...value.script.scenes[0], sceneId: 'scene-01' },
    { ...value.script.scenes[0], sceneId: 'scene-02' }
  ];
  value.shotPlanning.shots = [
    makeShot(1, 'segment-001', 'scene-01', ['character-a'], null),
    makeShot(2, 'segment-002', 'scene-02', ['character-a', 'character-b'], 'left'),
    makeShot(3, 'segment-003', 'scene-02', ['character-a', 'character-b'], 'right')
  ];
  value.assetPlan = [
    { assetType: 'initial_blocking', decision: 'required', reason: 'Reviewed scene first frames own shared adviser identity and opening camera' },
    { assetType: 'product_reference', decision: 'required', reason: 'Product image owns garment appearance' }
  ];
  value.firstFrameContracts = ['scene-01', 'scene-02'].map(sceneId => ({
    id: `${sceneId}-first-frame`, sceneId, aspectRatio: '9:16',
    acceptance: ['Same adviser identity and wardrobe', 'Fixed eye-level camera', 'Product and opening gesture visible']
  }));
  value.finalExecutionDecision = { assetScopeBasis: 'Only two first frames and existing product image are essential' };
  return value;
}

test('strong relationship scene automatically routes emotion, eyeline, character and anti-AI skills', () => {
  const manifest = compileDirectorCapabilityManifest(plan(), { storyPlanSha256: sha });
  const shot = manifest.shots[0];
  const capabilityIds = shot.capabilities.map(item => item.id);
  assert.ok(capabilityIds.includes('emotion-performance-v1'));
  assert.ok(capabilityIds.includes('relationship-eyeline-v1'));
  assert.ok(capabilityIds.includes('character-performance-v1'));
  assert.ok(shot.requiredSkillIds.includes('seedance-antislop'));
  assert.ok(shot.requiredSkillIds.includes('seedance-characters'));
  assert.ok(shot.requiredAssets.includes('dialogue_axis_board'));
  assert.deepEqual(manifest.requiredAssetsBySegment['segment-001'].includes('character_board'), true);
});

test('explicit visible roles prevent offscreen scene participants from entering the routed shot', () => {
  const value = plan({
    shotPlanning: {
      ...plan().shotPlanning,
      shots: [{
        ...plan().shotPlanning.shots[0],
        characterIds: ['character-a', 'character-b'],
        visibleCharacterIds: ['character-a'],
        offscreenCharacterIds: ['character-b'],
        visibleSpeakerIds: []
      }]
    }
  });
  const routed = compileDirectorCapabilityManifest(value, { storyPlanSha256: sha }).shots[0];
  assert.deepEqual(routed.characterIds, ['character-a']);
  assert.deepEqual(routed.sceneCharacterIds, ['character-a', 'character-b']);
  assert.deepEqual(routed.offscreenCharacterIds, ['character-b']);
  assert.deepEqual(routed.visibleSpeakerIds, []);
  assert.equal(routed.capabilities.some(item => item.id === 'relationship-eyeline-v1'), false);
});

test('an exact locked canonical timeline may deterministically bridge editorial unit IDs', () => {
  const value = plan({
    videoSegments: [{ segmentId: 'u01', startSec: 0, endSec: 8, sceneIds: ['scene-001'] }],
    shotPlanning: {
      ...plan().shotPlanning,
      shots: [{ ...plan().shotPlanning.shots[0], segmentId: 'u01' }]
    }
  });
  const manifest = compileDirectorCapabilityManifest(value, { storyPlanSha256: sha });
  const bridged = reconcileCapabilityManifestSegmentIds(manifest, [{ id: 'segment-001', duration: 8 }]);
  assert.equal(bridged.manifest.shots[0].segmentId, 'segment-001');
  assert.deepEqual(bridged.manifest.requiredAssetsBySegment['segment-001'].includes('character_board'), true);
  assert.deepEqual(bridged.segmentIdentityMap, { u01: 'segment-001' });
  assert.equal(manifest.shots[0].segmentId, 'u01');
});

test('matching segment IDs still reject a locked segmentation with different durations', () => {
  const manifest = compileDirectorCapabilityManifest(plan(), { storyPlanSha256: sha });
  assert.throws(
    () => reconcileCapabilityManifestSegmentIds(manifest, [{ id: 'segment-001', duration: 7 }]),
    /disagree for segment-001/
  );
});

test('segment identity bridging rejects an unequal duration instead of guessing', () => {
  const value = plan({
    videoSegments: [{ segmentId: 'u01', startSec: 0, endSec: 8, sceneIds: ['scene-001'] }],
    shotPlanning: {
      ...plan().shotPlanning,
      shots: [{ ...plan().shotPlanning.shots[0], segmentId: 'u01' }]
    }
  });
  const manifest = compileDirectorCapabilityManifest(value, { storyPlanSha256: sha });
  assert.throws(
    () => reconcileCapabilityManifestSegmentIds(manifest, [{ id: 'segment-001', duration: 7 }]),
    /differ in order or duration/
  );
});

test('coverage-only director wording is rejected instead of becoming a polished empty shotlist', () => {
  const bad = plan();
  bad.shotPlanning.shots[0].directorIntent.whyThisShot = '推进剧情';
  assert.throws(() => compileDirectorCapabilityManifest(bad, { storyPlanSha256: sha }), /coverage-only|vague/);
});

test('simple product proof does not load emotion or relationship capabilities', () => {
  const value = plan({
    characters: [],
    directorPlan: { ...plan().directorPlan, projectType: 'product_demo' },
    shotPlanning: {
      mode: 'shotlist', continuousTakePlan: null,
      shots: [{
        ...plan().shotPlanning.shots[0], characterIds: [],
        directorIntent: intent({
          narrativeFunction: '证明产品表面在受压后仍保持结构',
          valueTurn: '产品从未经验证变为受压后结构保持完整',
          feltIntent: '观众从怀疑转为看见可复核的结构证据',
          whyThisShot: '锁定微距侧机位持续看清受压点和回弹终点，避免切镜遮掉证明过程',
          audienceAttention: '先看手指压下的位置，再看材料回到原轮廓',
          expressiveDetail: '桌面刻度线提供同画面尺度参照',
          signals: { ...intent().signals, hasDialogue: false, emotionalTurn: false, relationshipBeat: false, closePerformance: false, requiresMutualEyeLine: false, productInteraction: 'scale_sensitive' }
        })
      }]
    },
    assetPlan: [
      { assetType: 'scene_multiview', decision: 'required', reason: '固定桌面空间' },
      { assetType: 'product_reference', decision: 'required', reason: '结构必须准确' }
    ]
  });
  const route = compileDirectorCapabilityManifest(value, { storyPlanSha256: sha }).shots[0];
  const ids = route.capabilities.map(item => item.id);
  assert.ok(ids.includes('product-proof-v1'));
  assert.deepEqual(route.capabilities.find(item => item.id === 'product-proof-v1').requiredAssets, ['product_reference']);
  assert.equal(ids.includes('emotion-performance-v1'), false);
  assert.equal(ids.includes('relationship-eyeline-v1'), false);
  assert.equal(route.requiredSkillIds.includes('seedance-antislop'), false);
});

test('project asset planning does not copy unrelated assets into every routed shot', () => {
  const value = plan({
    characters: [],
    directorPlan: { ...plan().directorPlan, projectType: 'product_demo' },
    assetPlan: [
      { assetType: 'character_board', decision: 'required', reason: 'used by other character shots in the project' },
      { assetType: 'story_prop', decision: 'required', reason: 'used by a different shot' },
      { assetType: 'product_reference', decision: 'required', reason: 'this shot proves the product' }
    ],
    shotPlanning: {
      mode: 'shotlist', continuousTakePlan: null,
      shots: [{
        ...plan().shotPlanning.shots[0], characterIds: [],
        directorIntent: intent({
          signals: {
            ...intent().signals, hasDialogue: false, emotionalTurn: false, relationshipBeat: false,
            closePerformance: false, requiresMutualEyeLine: false, productInteraction: 'display', localDeterministic: true
          }
        })
      }]
    }
  });
  const manifest = compileDirectorCapabilityManifest(value, { storyPlanSha256: sha });
  assert.deepEqual(manifest.shots[0].requiredAssets, ['product_reference']);
  assert.deepEqual(manifest.projectRequiredAssets, ['character_board', 'story_prop', 'product_reference']);
});

test('only the stored-route compatibility path may normalize a pre-field explicit-v2 manifest', () => {
  const manifest = compileDirectorCapabilityManifest(plan(), { storyPlanSha256: sha });
  manifest.routeVersion = 'director-route-v5';
  delete manifest.projectRequiredAssets;
  assert.throws(() => assertCapabilityManifest(manifest), /projectRequiredAssets/);
  const normalized = assertCapabilityManifest(manifest, { allowLegacyMissingProjectRequiredAssets: true });
  assert.deepEqual(normalized.projectRequiredAssets, []);
  assert.equal(normalized.routeVersion, 'director-route-v5');
  assert.equal(normalized.routePrecision, 'explicit_v2');
  assert.ok(normalized.shots.every(shot => shot.legacyInference === false));
});

test('a shot may explicitly request one canonical prop asset without inheriting the whole asset plan', () => {
  const value = plan();
  value.assetPlan.push({ assetType: 'story_prop', decision: 'required', reason: 'the current shot uses one locked prop' });
  value.shotPlanning.shots[0].directorIntent.signals.requiredAssetTypes = ['story_prop'];
  const route = compileDirectorCapabilityManifest(value, { storyPlanSha256: sha }).shots[0];
  assert.ok(route.requiredAssets.includes('story_prop'));
});

test('an explicit story-prop interaction does not leak the canonical target product into the shot or segment', () => {
  const value = plan();
  value.assetPlan.push(
    { assetType: 'story_prop', decision: 'required', reason: 'the current shot handles a negative-example garment' },
    { assetType: 'product_reference', decision: 'required', reason: 'the target product is reserved for a later proof shot' }
  );
  value.shotPlanning.shots[0].directorIntent.signals.productInteraction = 'display';
  value.shotPlanning.shots[0].directorIntent.signals.requiredAssetTypes = ['character_board', 'story_prop'];

  const manifest = compileDirectorCapabilityManifest(value, { storyPlanSha256: sha });
  const route = manifest.shots[0];
  const productProof = route.capabilities.find(item => item.id === 'product-proof-v1');

  assert.deepEqual(productProof.requiredAssets, ['story_prop']);
  assert.ok(route.requiredAssets.includes('story_prop'));
  assert.equal(route.requiredAssets.includes('product_reference'), false);
  assert.equal(manifest.requiredAssetsBySegment['segment-001'].includes('product_reference'), false);
  assert.ok(manifest.projectRequiredAssets.includes('product_reference'));
});

test('simple relationship performance keeps eyeline checks without forcing an extra axis-board asset', () => {
  const value = plan();
  value.shotPlanning.shots[0].directorIntent.signals.hasDialogue = false;
  value.shotPlanning.shots[0].directorIntent.signals.requiresMutualEyeLine = false;
  const route = compileDirectorCapabilityManifest(value, { storyPlanSha256: sha }).shots[0];
  assert.ok(route.capabilities.some(item => item.id === 'relationship-eyeline-v1'));
  assert.equal(route.requiredAssets.includes('dialogue_axis_board'), false);
});

test('silent mutual eyeline keeps the eyeline capability without inventing a dialogue axis board', () => {
  const value = plan();
  value.shotPlanning.shots[0].directorIntent.signals.hasDialogue = false;
  value.shotPlanning.shots[0].directorIntent.signals.requiresMutualEyeLine = true;
  value.script.scenes[0].dialogue = [];
  const route = compileDirectorCapabilityManifest(value, { storyPlanSha256: sha }).shots[0];
  assert.ok(route.capabilities.some(item => item.id === 'relationship-eyeline-v1'));
  assert.equal(route.requiredAssets.includes('dialogue_axis_board'), false);
});

test('viral one-take automatically routes frame-derived mannequin and sequence continuity', () => {
  const value = plan({
    directorPlan: { ...plan().directorPlan, projectType: 'viral_remake' },
    shotPlanning: {
      mode: 'single_take', shots: [], roughStoryboardPreview: null,
      continuousTakePlan: {
        phases: ['开始', '随后', '最后'], blocking: '两人沿桌边交换位置', cameraPath: '摄影机保持两人轴线连续跟拍',
        geography: '男主左、女主右', endState: '两人停在门口对视', reservedFutureActions: '开门留到下一段',
        characterIds: ['character-a', 'character-b'],
        directorIntent: intent({ signals: { ...intent().signals, viralRemake: true, complexBlocking: true } })
      }
    }
  });
  const manifest = compileDirectorCapabilityManifest(value, { storyPlanSha256: sha });
  const ids = manifest.shots[0].capabilities.map(item => item.id);
  assert.ok(ids.includes('mannequin-grid-v1'));
  assert.ok(ids.includes('sequence-continuity-v1'));
  assert.ok(ids.includes('overhead-blocking-v1'));
  assert.ok(manifest.requiredAssetsBySegment['segment-001'].includes('mannequin_grid'));
});

test('micro-segmenting relationship performance is blocked before asset routing', () => {
  const value = plan({
    videoSegments: [
      { segmentId: 'segment-001', startSec: 0, endSec: 2, sceneIds: ['scene-001'] },
      { segmentId: 'segment-002', startSec: 2, endSec: 4, sceneIds: ['scene-001'] },
      { segmentId: 'segment-003', startSec: 4, endSec: 8, sceneIds: ['scene-001'] }
    ],
    shotPlanning: {
      mode: 'shotlist', continuousTakePlan: null,
      shots: [
        { ...plan().shotPlanning.shots[0], shotId: 'shot-001', segmentId: 'segment-001', durationSec: 2 },
        { ...plan().shotPlanning.shots[0], shotId: 'shot-002', segmentId: 'segment-002', durationSec: 2 },
        { ...plan().shotPlanning.shots[0], shotId: 'shot-003', segmentId: 'segment-003', durationSec: 4 }
      ]
    },
    assetPlan: [{ assetType: 'character_board', decision: 'conditional', reason: 'visible characters route this per shot' }]
  });
  assert.throws(
    () => compileDirectorCapabilityManifest(value, { storyPlanSha256: sha }),
    /MICRO_SEGMENT_PERFORMANCE_RESET/
  );
});

test('legacy schema cannot be activated as a verified director route', () => {
  const value = plan({ schemaVersion: 1 });
  delete value.directorPlan;
  value.videoSegments = [{ segmentId: 'segment-001', startSec: 0, endSec: 8, sceneIds: ['scene-001'] }];
  value.shotPlanning.shots = [
    { ...value.shotPlanning.shots[0], shotId: 'legacy-001', durationSec: 2 },
    { ...value.shotPlanning.shots[0], shotId: 'legacy-002', durationSec: 2 },
    { ...value.shotPlanning.shots[0], shotId: 'legacy-003', durationSec: 4 }
  ].map(({ segmentId, sceneId, characterIds, directorIntent, ...shot }) => shot);
  assert.throws(
    () => compileDirectorCapabilityManifest(value, { storyPlanSha256: sha }),
    /schemaVersion 2.*explicit per-shot directorIntent/
  );
});

test('viral mannequin control replaces a duplicate generic storyboard', () => {
  const value = plan();
  value.shotPlanning.shots[0].directorIntent.signals.viralRemake = true;
  value.shotPlanning.shots[0].directorIntent.signals.complexPhysicalAction = true;
  value.assetPlan.push({ assetType: 'storyboard', decision: 'required', reason: 'legacy global requirement that the specialized mannequin control must replace' });
  const route = compileDirectorCapabilityManifest(value, { storyPlanSha256: sha }).shots[0];
  assert.ok(route.requiredAssets.includes('mannequin_grid'));
  assert.equal(route.requiredAssets.includes('storyboard'), false);
});

test('an explicitly skipped mannequin route never overrides the approved storyboard route', () => {
  const value = plan();
  value.directorPlan = { ...value.directorPlan, projectType: 'faithful_remake', transformMode: 'faithful_remake', fidelityTarget: 'faithful' };
  value.shotPlanning.shots[0].directorIntent.signals.complexPhysicalAction = true;
  value.assetPlan.push(
    { assetType: 'storyboard', decision: 'required', reason: 'approved visual control route' },
    { assetType: 'mannequin_grid', decision: 'skipped', reason: 'the approved project forbids mannequin control' }
  );
  const route = compileDirectorCapabilityManifest(value, { storyPlanSha256: sha }).shots[0];
  assert.equal(route.requiredAssets.includes('mannequin_grid'), false);
  assert.ok(route.requiredAssets.includes('storyboard'));
});

test('one-to-one modeling control replaces storyboard and mannequin with Blender-derived control assets', () => {
  const value = plan();
  value.directorPlan = {
    ...value.directorPlan,
    projectType: 'faithful_remake',
    transformMode: 'faithful_remake',
    fidelityTarget: 'one_to_one',
    controlMode: 'modeling_strong_control',
    modelingInputMode: 'keyframes_only'
  };
  value.shotPlanning.shots[0].directorIntent.signals.complexPhysicalAction = true;
  value.shotPlanning.shots[0].directorIntent.signals.viralRemake = true;
  value.assetPlan.push(
    { assetType: 'storyboard', decision: 'required', reason: 'legacy board replaced by modeling' },
    { assetType: 'mannequin_grid', decision: 'required', reason: 'legacy grid replaced by modeling' }
  );
  const manifest = compileDirectorCapabilityManifest(value, { storyPlanSha256: sha });
  const route = manifest.shots[0];
  assert.ok(route.capabilities.some(item => item.id === 'modeling-control-v1'));
  assert.equal(route.capabilities.some(item => item.id === 'mannequin-grid-v1'), false);
  assert.ok(route.requiredAssets.includes('director_view_proxy'));
  assert.equal(route.requiredAssets.includes('storyboard'), false);
  assert.equal(route.requiredAssets.includes('mannequin_grid'), false);
  assert.deepEqual(route.requiredArtifacts, ['spatial_control_model']);
  assert.deepEqual(manifest.requiredArtifactsBySegment['segment-001'], ['spatial_control_model']);
});

test('animatic video modeling mode requires the model-derived video asset', () => {
  const value = plan();
  value.directorPlan = {
    ...value.directorPlan,
    projectType: 'faithful_remake',
    transformMode: 'faithful_remake',
    fidelityTarget: 'one_to_one',
    controlMode: 'modeling_strong_control',
    modelingInputMode: 'animatic_video'
  };
  const route = compileDirectorCapabilityManifest(value, { storyPlanSha256: sha }).shots[0];
  assert.ok(route.requiredAssets.includes('director_view_proxy'));
  assert.ok(route.requiredAssets.includes('spatial_control_animatic'));
});

test('local deterministic product insert does not require a generated scene or storyboard', () => {
  const value = plan({
    characters: [],
    directorPlan: { ...plan().directorPlan, projectType: 'product_demo' },
    shotPlanning: {
      mode: 'shotlist', continuousTakePlan: null,
      shots: [{
        ...plan().shotPlanning.shots[0], characterIds: [],
        directorIntent: intent({
          narrativeFunction: '用锁定产品像素证明全白腰头和立体结构',
          valueTurn: '产品从结构未被看清到结构和颜色都可复核',
          feltIntent: '观众从疑问转为看清解决方案的结构证据',
          whyThisShot: '使用固定产品机位只做本地数字推近与柔光移动，禁止生成模型重画产品或背景',
          audienceAttention: '先看白色腰头，再看立体前囊和腿口缝线',
          expressiveDetail: '柔光扫过后产品像素、比例、颜色和缝线完全不变',
          signals: {
            ...intent().signals,
            hasDialogue: false, emotionalTurn: false, relationshipBeat: false, closePerformance: false,
            requiresMutualEyeLine: false, complexBlocking: false, complexPhysicalAction: false,
            viralRemake: false, productInteraction: 'display', localDeterministic: true
          }
        })
      }]
    },
    assetPlan: [
      { assetType: 'product_reference', decision: 'required', reason: 'this local product insert uses the locked product' },
      { assetType: 'scene_multiview', decision: 'required', reason: 'legacy global requirement that local deterministic routing must suppress' },
      { assetType: 'storyboard', decision: 'required', reason: 'legacy global requirement that local deterministic routing must suppress' },
      { assetType: 'mannequin_grid', decision: 'required', reason: 'legacy global requirement that local deterministic routing must suppress' }
    ]
  });
  const route = compileDirectorCapabilityManifest(value, { storyPlanSha256: sha }).shots[0];
  assert.deepEqual(route.requiredAssets, ['product_reference']);
  assert.ok(route.capabilities.some(item => item.id === 'product-proof-v1'));
});

test('a locked keyframe route that skips scene imagery does not force a scene board', () => {
  const value = plan({
    assetPlan: [
      { assetType: 'character_board', decision: 'required', reason: 'two visible people need canonical identity boards' },
      { assetType: 'product_reference', decision: 'required', reason: 'the folded product must retain its approved structure' },
      { assetType: 'scene_multiview', decision: 'skipped', reason: 'a single fixed dialogue shot uses locked start and end keyframes instead' }
    ],
    shotPlanning: {
      ...plan().shotPlanning,
      shots: [{
        ...plan().shotPlanning.shots[0],
        directorIntent: intent({
          signals: {
            ...intent().signals,
            requiresMutualEyeLine: false,
            productInteraction: 'display',
            requiredAssetTypes: ['character_board', 'product_reference']
          }
        })
      }]
    }
  });
  const route = compileDirectorCapabilityManifest(value, { storyPlanSha256: sha }).shots[0];
  assert.ok(route.requiredAssets.includes('character_board'));
  assert.ok(route.requiredAssets.includes('product_reference'));
  assert.equal(route.requiredAssets.includes('scene_multiview'), false);
  assert.equal(route.requiredAssets.includes('scene_overhead'), false);
});

test('a local deterministic retained-media edit may omit a product interaction contract', () => {
  const value = plan();
  value.shotPlanning.shots[0].characterIds = [];
  value.shotPlanning.shots[0].directorIntent.signals.localDeterministic = true;
  assert.doesNotThrow(() => compileDirectorCapabilityManifest(value, { storyPlanSha256: sha }));
});
test('reconciliation preserves reviewed story-plan segment IDs when no canonical segmentation exists yet', () => {
  const storyPlan = plan();
  const manifest = compileDirectorCapabilityManifest(storyPlan, {
    storyPlanId: 'story-plan-v2',
    storyPlanSha256: 'a'.repeat(64)
  });
  const reconciled = reconcileCapabilityManifestSegmentIds(manifest, []);
  assert.equal(reconciled.manifest, manifest);
  assert.equal(reconciled.segmentIdentityMap, null);
});

test('an explicitly required single identity image replaces a four-view board for a minimized character route', () => {
  const storyPlan = plan({
    assetPlan: [
      { assetType: 'character_identity_single_view', decision: 'required', reason: 'user explicitly minimized each character to one image' }
    ]
  });
  storyPlan.shotPlanning.shots[0].directorIntent.signals.requiredAssetTypes = ['character_identity_single_view'];
  const manifest = compileDirectorCapabilityManifest(storyPlan, { storyPlanSha256: sha });
  assert.deepEqual(manifest.projectRequiredAssets, ['character_identity_single_view']);
  assert.ok(manifest.requiredAssetsBySegment['segment-001'].includes('character_identity_single_view'));
  assert.ok(!manifest.requiredAssetsBySegment['segment-001'].includes('character_board'));
});

test('an approved character product state replaces a skipped character board as identity authority', () => {
  const storyPlan = plan({
    assetPlan: [
      { assetType: 'character_product_state', decision: 'required', reason: 'the approved state image owns identity wardrobe and body proportions' },
      { assetType: 'character_board', decision: 'skipped', reason: 'the state image is the sole bound identity source' }
    ]
  });
  storyPlan.shotPlanning.shots[0].directorIntent.signals.requiredAssetTypes = ['character_product_state'];
  const manifest = compileDirectorCapabilityManifest(storyPlan, { storyPlanSha256: sha });
  const required = manifest.requiredAssetsBySegment['segment-001'];
  assert.ok(required.includes('character_product_state'));
  assert.ok(!required.includes('character_board'));
});

test('a reviewed one-segment initial frame is the only identity asset in a keyframe-only route', () => {
  const storyPlan = plan({
    assetPlan: [
      { assetType: 'initial_blocking', decision: 'required', reason: 'user approved one opening frame as the complete visual identity and blocking control' },
      { assetType: 'product_reference', decision: 'required', reason: 'user supplied the only product authority' }
    ]
  });
  storyPlan.shotPlanning.shots[0].directorIntent.signals.requiredAssetTypes = ['initial_blocking', 'product_reference'];
  const manifest = compileDirectorCapabilityManifest(storyPlan, { storyPlanSha256: sha });
  const required = manifest.requiredAssetsBySegment['segment-001'];
  assert.ok(required.includes('initial_blocking'));
  assert.ok(required.includes('product_reference'));
  assert.ok(!required.includes('character_board'));
  const performance = manifest.shots[0].capabilities.find(item => item.id === 'character-performance-v1');
  assert.deepEqual(performance.requiredAssets, []);
});

test('approved two-scene first frames carry shared adviser identity without extra boards', () => {
  const manifest = compileDirectorCapabilityManifest(approvedTwoScenePlan(), { storyPlanSha256: sha });
  assert.match(manifest.id, /-v12$/);
  for (const required of Object.values(manifest.requiredAssetsBySegment)) {
    assert.deepEqual(required, ['initial_blocking', 'product_reference']);
  }
  for (const shot of manifest.shots) {
    assert.ok(shot.capabilities.some(item => item.id === 'character-performance-v1'));
    assert.ok(shot.requiredSkillIds.includes('seedance-characters'));
    assert.ok(shot.requiredSkillIds.includes('seedance-antislop'));
  }
});

test('missing scene opening contract or complex blocking cannot use two-scene frame exemption', () => {
  const withoutContract = approvedTwoScenePlan();
  withoutContract.firstFrameContracts.pop();
  const missing = compileDirectorCapabilityManifest(withoutContract, { storyPlanSha256: sha });
  assert.ok(missing.requiredAssetsBySegment['segment-002'].includes('character_board'));
  assert.ok(missing.requiredAssetsBySegment['segment-002'].includes('dialogue_axis_board'));

  const complex = approvedTwoScenePlan();
  complex.shotPlanning.shots[1].directorIntent.signals.complexBlocking = true;
  const routed = compileDirectorCapabilityManifest(complex, { storyPlanSha256: sha });
  assert.ok(routed.requiredAssetsBySegment['segment-002'].includes('character_board'));
  assert.ok(routed.requiredAssetsBySegment['segment-002'].includes('dialogue_axis_board'));
});

test('a reviewed asset plan may explicitly skip auto storyboard and dialogue-axis expansion', () => {
  const base = plan();
  const shot2 = structuredClone(base.shotPlanning.shots[0]);
  shot2.shotId = 'shot-002';
  shot2.durationSec = 2;
  const shot3 = structuredClone(base.shotPlanning.shots[0]);
  shot3.shotId = 'shot-003';
  shot3.durationSec = 2;
  const storyPlan = plan({
    shotPlanning: { ...base.shotPlanning, shots: [{ ...base.shotPlanning.shots[0], durationSec: 4 }, shot2, shot3] },
    assetPlan: [
      { assetType: 'character_identity_single_view', decision: 'required', reason: 'one approved image per character' },
      { assetType: 'storyboard', decision: 'skipped', reason: 'user explicitly requested no storyboard' },
      { assetType: 'dialogue_axis_board', decision: 'skipped', reason: 'shot contracts lock every camera to one side of the axis' }
    ]
  });
  storyPlan.shotPlanning.shots.forEach(shot => {
    shot.directorIntent.signals.requiresMutualEyeLine = true;
    shot.directorIntent.signals.requiredAssetTypes = ['character_identity_single_view'];
  });
  const manifest = compileDirectorCapabilityManifest(storyPlan, { storyPlanSha256: sha });
  assert.ok(!manifest.requiredAssetsBySegment['segment-001'].includes('storyboard'));
  assert.ok(!manifest.requiredAssetsBySegment['segment-001'].includes('dialogue_axis_board'));
});

test('approved endpoint frames and depth video replace duplicate identity and blocking boards', () => {
  const storyPlan = plan({
    assetPlan: [
      { assetType: 'initial_blocking', decision: 'required', reason: 'the reviewed opening frame carries identity and opening state' },
      { assetType: 'handoff_blocking', decision: 'required', reason: 'the reviewed ending frame carries the final identity and garment state' },
      { assetType: 'depth_video_reference', decision: 'required', reason: 'the approved depth route carries motion blocking and occlusion' },
      { assetType: 'product_reference', decision: 'required', reason: 'the approved product reference carries garment structure and color' },
      { assetType: 'timing_audio_reference', decision: 'required', reason: 'the source audio carries the exact timing clock' },
      { assetType: 'character_identity_single_view', decision: 'skipped', reason: 'identity is carried by the reviewed endpoint frames' },
      { assetType: 'camera_blocking', decision: 'skipped', reason: 'camera and people paths are carried by the depth video' },
      { assetType: 'dialogue_axis_board', decision: 'skipped', reason: 'the fixed source camera and depth route already lock the screen axis' }
    ]
  });
  storyPlan.shotPlanning.shots[0].directorIntent.signals.complexBlocking = true;
  storyPlan.shotPlanning.shots[0].directorIntent.signals.requiredAssetTypes = [
    'depth_video_reference', 'product_reference', 'timing_audio_reference'
  ];
  const manifest = compileDirectorCapabilityManifest(storyPlan, { storyPlanSha256: sha });
  const required = manifest.requiredAssetsBySegment['segment-001'];
  assert.ok(required.includes('initial_blocking'));
  assert.ok(required.includes('depth_video_reference'));
  assert.ok(required.includes('product_reference'));
  assert.ok(required.includes('timing_audio_reference'));
  assert.ok(!required.includes('character_board'));
  assert.ok(!required.includes('character_identity_single_view'));
  assert.ok(!required.includes('camera_blocking'));
  assert.ok(!required.includes('dialogue_axis_board'));
});

test('an approved camera-blocking skip is not reintroduced by complex-blocking inference', () => {
  const base = plan();
  const storyPlan = plan({
    assetPlan: [
      ...base.assetPlan.filter(item => item.assetType !== 'camera_blocking'),
      {
        assetType: 'camera_blocking',
        decision: 'skipped',
        reason: 'the approved storyboard and shot contract already carry the simple camera path'
      }
    ]
  });
  storyPlan.shotPlanning.shots[0].directorIntent.signals.complexBlocking = true;
  const manifest = compileDirectorCapabilityManifest(storyPlan, { storyPlanSha256: sha });
  assert.ok(!manifest.requiredAssetsBySegment['segment-001'].includes('camera_blocking'));
  assert.ok(!manifest.shots[0].capabilities.some(item => item.id === 'overhead-blocking-v1'));
});


// Exact legacy category / approved frontal coverage regression.
const narrowIdentityReason = '人物身份跨镜头必需；每张仅必要全身和面部身份信息，不做全量四视图。';
const narrowIdentityBasis = '仅8张生成资产，不额外生成四视图/九宫格/假模。';
function narrowCoveragePlan(reason = narrowIdentityReason, basis = narrowIdentityBasis) {
  return plan({ assetPlan: [{ assetType: 'character_board', decision: 'required', reason }],
    finalExecutionDecision: { assetScopeBasis: basis } });
}
test('approved double evidence normalizes identity at project and shot levels without changing source', () => {
  const source = narrowCoveragePlan();
  const before = JSON.stringify(source);
  const result = compileDirectorCapabilityManifest(source, { storyPlanSha256: sha });
  assert.ok(result.projectRequiredAssets.includes('character_identity_single_view'));
  assert.ok(!result.projectRequiredAssets.includes('character_board'));
  assert.ok(result.shots.every(shot => !shot.requiredAssets.includes('character_board')));
  assert.ok(result.requiredAssetsBySegment['segment-001'].includes('character_identity_single_view'));
  assert.equal(result.identityCoverageResolution.source.storyPlanSha256, sha);
  assert.equal(result.identityCoverageResolution.source.assetPlanReason, narrowIdentityReason);
  assert.equal(result.routeVersion, 'director-route-v12');
  assert.equal(JSON.stringify(source), before);
});
test('approved minimum coverage recognizes the no-duplicate four-view wording', () => {
  const basis = '完整19镜反推14张新图；身份、空间与关键构图复用，不另做重复四视图与姿态板';
  const source = narrowCoveragePlan(narrowIdentityReason, basis);
  const before = JSON.stringify(source);
  const result = compileDirectorCapabilityManifest(source, { storyPlanSha256: sha });
  assert.equal(result.identityCoverageResolution.resolvedAssetType, 'character_identity_single_view');
  assert.equal(result.identityCoverageResolution.source.assetScopeBasis, basis);
  assert.ok(result.projectRequiredAssets.includes('character_identity_single_view'));
  assert.equal(JSON.stringify(source), before);
  for (const reason of ['人物需要身份参考', narrowIdentityReason + '必须提供侧脸特写。']) {
    const rejected = compileDirectorCapabilityManifest(narrowCoveragePlan(reason, basis), { storyPlanSha256: sha });
    assert.equal(rejected.identityCoverageResolution, undefined);
    assert.ok(rejected.projectRequiredAssets.includes('character_board'));
  }
});
for (const [label, reason, basis] of [
  ['missing reason', '人物需要身份参考', narrowIdentityBasis],
  ['missing budget scope', narrowIdentityReason, '保留人物资产'],
  ['true four-view', '必须保留正脸、侧脸和背视四视图', '生成四视图'],
  ['contradictory mandatory profile', narrowIdentityReason + '必须提供侧脸特写。', narrowIdentityBasis]
]) test(`identity scope remains board with ${label}`, () => {
  const result = compileDirectorCapabilityManifest(narrowCoveragePlan(reason, basis), { storyPlanSha256: sha });
  assert.ok(result.projectRequiredAssets.includes('character_board'));
  assert.ok(result.requiredAssetsBySegment['segment-001'].includes('character_board'));
  assert.equal(result.identityCoverageResolution, undefined);
});
test('existing explicit single-view enum route remains supported', () => {
  const source = plan({ assetPlan: [{ assetType: 'character_identity_single_view', decision: 'required', reason: '正面身份即可' }] });
  const result = compileDirectorCapabilityManifest(source, { storyPlanSha256: sha });
  assert.ok(result.requiredAssetsBySegment['segment-001'].includes('character_identity_single_view'));
});

for (const [field, value] of [
  ['shotContract', { identityCoverage: '必须提供背视完整全身' }],
  ['identityCoverageRequirement', { face: '必须提供侧脸特写' }],
  ['assetRequirements', [{ type: 'identity', coverage: 'required profile face view' }]]
]) test(`object-valued ${field} mandatory extra identity coverage cannot downgrade board`, () => {
  const source = narrowCoveragePlan();
  source.shotPlanning.shots[0][field] = value;
  const { resolveApprovedIdentityCoverage } = identityCoverageModule;
  assert.equal(resolveApprovedIdentityCoverage(source, { storyPlanSha256: sha }), null);
  // Some Shotlist contracts require strings; test routing with the object proof
  // on the optional coverage field as well, so the route must retain board.
  source.shotPlanning.shots[0].shotContract = '双人中近景轻微推近';
  source.shotPlanning.shots[0].identityCoverageRequirement = { originalField: field, proof: value };
  const result = compileDirectorCapabilityManifest(source, { storyPlanSha256: sha });
  assert.ok(result.projectRequiredAssets.includes('character_board'));
  assert.ok(result.requiredAssetsBySegment['segment-001'].includes('character_board'));
  assert.equal(result.identityCoverageResolution, undefined);
});

test('explicit skipped storyboard omits automatic axis board only for simple blocking', () => {
  const simple=plan();simple.assetPlan.push({assetType:'storyboard',decision:'skipped',reason:'Approved minimal asset scope'});
  const routed=compileDirectorCapabilityManifest(simple,{storyPlanSha256:sha});
  assert(!routed.requiredAssetsBySegment['segment-001'].includes('dialogue_axis_board'));
  assert(compileDirectorCapabilityManifest(plan(),{storyPlanSha256:sha}).requiredAssetsBySegment['segment-001'].includes('dialogue_axis_board'));
  simple.shotPlanning.shots[0].directorIntent.signals.complexBlocking=true;
  assert(compileDirectorCapabilityManifest(simple,{storyPlanSha256:sha}).requiredAssetsBySegment['segment-001'].includes('dialogue_axis_board'));
});

test('explicit approved canonical reuse wording resolves only with all locked scope clauses', () => {
 const reason = '复用已人审孙女B、奶奶、女儿最小单视图身份资产；不再生成候选或全量四视图。';
 const basis = '只复用选定孙女B/奶奶/女儿身份及衣着。';
 const value = { id: 'story-reuse', assetPlan: [{ assetType: 'character_board', decision: 'required', reason }], finalExecutionDecision: { assetScopeBasis: basis } };
 const resolve = identityCoverageModule.resolveApprovedIdentityCoverage;
 assert.equal(resolve(value, { storyPlanSha256: sha }).resolvedAssetType, 'character_identity_single_view');
 for (const clause of ['复用已人审', '最小单视图身份资产', '不再生成候选或全量四视图']) {
   assert.equal(resolve({ ...value, assetPlan: [{ ...value.assetPlan[0], reason: reason.replace(clause, '') }] }), null);
 }
 assert.equal(resolve({ ...value, finalExecutionDecision: { assetScopeBasis: '复用身份' } }), null);
 for (const extra of ['必须侧脸身份', '必须背面身份', 'required back view']) {
   assert.equal(resolve({ ...value, assetPlan: [{ ...value.assetPlan[0], reason: `${reason}${extra}` }] }), null);
 }
});

test('approved simple scene openings and cuts reference avoid redundant generated storyboard', () => {
  const base = plan();
  base.videoSegments[0].endSec = 12;
  base.shotPlanning.shots = Array.from({ length: 6 }, (_, i) => ({ ...structuredClone(base.shotPlanning.shots[0]), shotId: `shot-${i+1}`, durationSec: 2 }));
  base.videoExecutionBoundary = { executionControlStrategy: 'user_authorized_reference_multi_shot', platformIndependentShotControl: false };
  base.assetScope = { requiredReferenceVideoIds: ['cuts'] };
  base.assetPlan.push({ assetType: 'character_product_state', decision: 'required', reason: 'six approved scene opening images', artifactIds: Array.from({ length: 6 }, (_, i) => `image-${i}`) });
  assert.ok(!compileDirectorCapabilityManifest(base, { storyPlanSha256: sha }).requiredAssetsBySegment['segment-001'].includes('storyboard'));
  base.shotPlanning.shots[0].directorIntent.signals.complexPhysicalAction = true;
  assert.ok(compileDirectorCapabilityManifest(base, { storyPlanSha256: sha }).requiredAssetsBySegment['segment-001'].includes('storyboard'));
});

test('explicit atomic frontal profile remains the real project and performance requirement', () => {
  const value = plan({assetPlan:[{assetType:'character_front_face_closeup_v1',decision:'required',reason:'approved frontal identity only'}]});
  value.shotPlanning.shots[0].directorIntent.signals.requiredAssetTypes = ['character_front_face_closeup_v1'];
  const manifest = compileDirectorCapabilityManifest(value,{storyPlanSha256:sha});
  assert.deepEqual(manifest.projectRequiredAssets,['character_front_face_closeup_v1']);
  assert.ok(manifest.requiredAssetsBySegment['segment-001'].includes('character_front_face_closeup_v1'));
  assert.ok(!manifest.requiredAssetsBySegment['segment-001'].includes('character_board'));
  assert.deepEqual(manifest.shots[0].capabilities.find(x=>x.id==='character-performance-v1').requiredAssets,['character_front_face_closeup_v1']);
});
test('a separately required legacy board is not downgraded by an atomic face declaration', () => {
  const value=plan(); value.assetPlan.push({assetType:'character_front_face_closeup_v1',decision:'required',reason:'additional frontal anchor'});
  const manifest=compileDirectorCapabilityManifest(value,{storyPlanSha256:sha});
  assert.ok(manifest.requiredAssetsBySegment['segment-001'].includes('character_board'));
});
test('explicit incidental identity waiver retains performance but adds no default face/board input', () => {
  const value=plan({characters:[{characterId:'character-a',identityAssetRequired:false},{characterId:'character-b',identityAssetRequired:false}],assetPlan:[{assetType:'character_front_face_closeup_v1',decision:'required',reason:'other shots need cast identities'}]});
  const manifest=compileDirectorCapabilityManifest(value,{storyPlanSha256:sha});
  assert.deepEqual(manifest.shots[0].capabilities.find(x=>x.id==='character-performance-v1').requiredAssets,[]);
  assert.ok(!manifest.requiredAssetsBySegment['segment-001'].includes('character_front_face_closeup_v1'));
  value.characters[1].identityAssetRequired=undefined;
  const unknown=compileDirectorCapabilityManifest(value,{storyPlanSha256:sha});
  assert.ok(unknown.requiredAssetsBySegment['segment-001'].includes('character_front_face_closeup_v1'));
});


test('explicit single-host first-frame route substitutes performance identity dependency only', () => {
  const value = plan({ assetPlan: [{ assetType: 'first_frame_state', decision: 'required', reason: 'approved clean single host opening owns visible identity and framing' }] });
  value.shotPlanning.shots[0].characterIds = ['character-a'];
  const manifest = compileDirectorCapabilityManifest(value, { storyPlanId: value.id, storyPlanSha256: sha });
  assert.deepEqual(manifest.projectRequiredAssets, ['first_frame_state']);
  assert.ok(manifest.requiredAssetsBySegment['segment-001'].includes('first_frame_state'));
  assert.ok(!manifest.requiredAssetsBySegment['segment-001'].includes('character_board'));
  assert.deepEqual(manifest.shots[0].capabilities.find(c => c.id === 'character-performance-v1').requiredAssets, ['first_frame_state']);
  value.assetPlan.push({ assetType: 'character_board', decision: 'required', reason: 'separate board explicitly needed' });
  assert.ok(compileDirectorCapabilityManifest(value, { storyPlanId: value.id, storyPlanSha256: sha }).requiredAssetsBySegment['segment-001'].includes('character_board'));
  value.assetPlan.pop(); value.shotPlanning.shots[0].characterIds = ['character-a', 'character-b'];
  assert.ok(compileDirectorCapabilityManifest(value, { storyPlanId: value.id, storyPlanSha256: sha }).requiredAssetsBySegment['segment-001'].includes('character_board'));
});

function sourceReuseSequencePlan() {
 const base=plan();base.directorPlan.transformMode='local_edit';base.creativeDecision={referenceWorkflow:{referenceIntent:'source_modification',sourceRole:'authority'}};
 const windows=[[0,.5],[.5,1.2],[1.2,2]];base.videoSegments[0].startSec=0;base.videoSegments[0].endSec=2;base.videoSegments[0].generationCoverage={durationSec:4,editInSec:0,editOutSec:2};
 base.shotPlanning.shots=windows.map(([startSec,endSec],i)=>({...structuredClone(base.shotPlanning.shots[0]),shotId:`shot-${i}`,startSec,endSec,durationSec:endSec-startSec}));
 base.videoSegments[0].executionControlContract={executionUnitStrategy:'user_authorized_reference_multi_shot',plannedShotCount:3,generatedUnitShotCount:3,requiresIndependentShotControl:false,platformCapability:{enabled:false,exposed:false},userAuthorization:{segmentId:'segment-001',artifactPath:'reviews/authorization.json',sha256:sha,controlRoute:'reference_video_cuts_plus_prompt_timecodes'}};
 base.assetPlan.push({assetType:'character_product_state',decision:'required',artifactIds:['image0','image1','image2']},{assetType:'depth_video_reference',decision:'required',artifactIds:['depth0','depth1','depth2']});
 base.sourceSegmentAssetReuse={version:1,sourceStoryPlanId:'old-story',sourceStoryPlanSha256:sha,entries:windows.flatMap(([sourceStartSec,sourceEndSec],i)=>['image','depth'].map(type=>({targetSegmentId:'segment-001',sourceSegmentId:`old-${i}`,artifactId:`${type}${i}`,artifactRevision:1,artifactSha256:sha,sourceGate3ReviewId:`gate3-${type}${i}`,sourceStartSec,sourceEndSec,shotIds:[`shot-${i}`],purpose:'unchanged_source_shot_reference'})))};
 return base;
}
test('complete approved-source frame/depth reuse avoids redundant storyboard without claiming native multi shots',()=>{
 const base=sourceReuseSequencePlan();const manifest=compileDirectorCapabilityManifest(base,{storyPlanSha256:sha});assert.equal(manifest.requiredAssetsBySegment['segment-001'].includes('storyboard'),false);assert.equal(base.videoSegments[0].executionControlContract.platformCapability.enabled,false);assert.equal(manifest.routeVersion,'director-route-v12');assert.match(manifest.id,/-source-reuse-v1$/);
});
for(const [label,mutate] of [
 ['missing depth',p=>p.sourceSegmentAssetReuse.entries.pop()],
 ['missing image declaration',p=>p.assetPlan.find(a=>a.assetType==='character_product_state').artifactIds.pop()],
 ['wrong window',p=>p.sourceSegmentAssetReuse.entries[0].sourceEndSec=.6],
 ['wrong shot',p=>p.sourceSegmentAssetReuse.entries[0].shotIds=['other']],
 ['missing Gate3 evidence',p=>delete p.sourceSegmentAssetReuse.entries[0].sourceGate3ReviewId],
 ['unbound asset SHA',p=>p.sourceSegmentAssetReuse.entries[0].artifactSha256='bad'],
 ['wrong source pair',p=>p.sourceSegmentAssetReuse.entries[0].sourceSegmentId='unrelated'],
 ['native-control falsehood',p=>p.videoSegments[0].executionControlContract.platformCapability.enabled=true],
 ['missing user authorization',p=>delete p.videoSegments[0].executionControlContract.userAuthorization],
 ['wrong scope',p=>p.creativeDecision.referenceWorkflow.referenceIntent='inspiration_only'],
 ['complex blocking',p=>p.shotPlanning.shots[0].directorIntent.signals.complexBlocking=true],
 ['complex physical action',p=>p.shotPlanning.shots[0].directorIntent.signals.complexPhysicalAction=true]
])test(`source reuse board exemption rejects ${label}`,()=>{const p=sourceReuseSequencePlan();mutate(p);assert.equal(compileDirectorCapabilityManifest(p,{storyPlanSha256:sha}).requiredAssetsBySegment['segment-001'].includes('storyboard'),true);});

function frontalAgePlan() {
  return { id: 'age-comparison',
    assetPlan: [{ assetType: 'character_board', decision: 'required',
      reason: '同一人老态与年轻态对照身份，锁定五官骨相、发型与皮肤' }],
    finalExecutionDecision: { assetScopeBasis: '年龄面部身份和穿着状态分开控制' },
    shotPlanning: { mode: 'single_take', shots: [], continuousTakePlan: {
      cameraPath: '全程正轴，同侧，无绕拍，轴向拉远再推进',
      phases: ['正面面部近特写，建立老态', '年轻面部特写，保持相同骨相'] } } };
}
test('face-defined age comparison resolves only with explicit frontal take evidence', () => {
  const p = frontalAgePlan(); const before = JSON.stringify(p);
  const proof = identityCoverageModule.resolveApprovedIdentityCoverage(p, { storyPlanSha256: sha });
  assert.equal(proof.resolvedAssetType, 'character_front_face_closeup_v1');
  assert.equal(proof.version, 2);
  assert.equal(proof.source.storyPlanSha256, sha);
  assert.deepEqual(proof.source.frontFaceAgeCoverage.phases, p.shotPlanning.continuousTakePlan.phases);
  assert.equal(JSON.stringify(p), before);
});
for (const [label, change] of [
  ['vague identity scope', p => { p.assetPlan[0].reason = '同人老态年轻态对照身份'; }],
  ['wardrobe identity coverage', p => { p.assetPlan[0].reason += '和服装'; }],
  ['mandatory profile', p => { p.assetPlan[0].reason += '；必须侧脸'; }],
  ['mandatory back in take', p => { p.shotPlanning.continuousTakePlan.phases.push('必须提供背面身份'); }],
  ['orbit camera', p => { p.shotPlanning.continuousTakePlan.cameraPath += '；环绕主角'; }],
  ['missing frontal axis', p => { p.shotPlanning.continuousTakePlan.cameraPath = '拉远推进'; }],
  ['missing face closeup', p => { p.shotPlanning.continuousTakePlan.phases[0] = '面部画面'; }],
  ['missing young face closeup', p => { p.shotPlanning.continuousTakePlan.phases[1] = '年轻身体画面'; }],
  ['profile phase', p => { p.shotPlanning.continuousTakePlan.phases.push('切到侧脸特写'); }]
]) test(`frontal age resolver refuses ${label}`, () => {
  const p = frontalAgePlan(); change(p);
  assert.equal(identityCoverageModule.resolveApprovedIdentityCoverage(p, { storyPlanSha256: sha }), null);
});

test('compiled frontal age route maps project, signals and capabilities while retaining exact proof', () => {
  const value = plan();
  const face = frontalAgePlan();
  value.assetPlan = face.assetPlan;
  value.finalExecutionDecision = face.finalExecutionDecision;
  value.shotPlanning = { ...face.shotPlanning, continuousTakePlan: {
    ...face.shotPlanning.continuousTakePlan, blocking: '正面站定', geography: '同一正面机位',
    endState: '年轻面部', reservedFutureActions: '无', characterIds: ['character-a'],
    directorIntent: intent({ signals: { ...intent().signals, hasDialogue: false,
      relationshipBeat: false, requiresMutualEyeLine: false, requiredAssetTypes: ['character_board'] } }) } };
  const manifest = compileDirectorCapabilityManifest(value, { storyPlanSha256: sha });
  assert.deepEqual(manifest.projectRequiredAssets, ['character_front_face_closeup_v1']);
  assert(manifest.requiredAssetsBySegment['segment-001'].includes('character_front_face_closeup_v1'));
  assert(!manifest.requiredAssetsBySegment['segment-001'].includes('character_board'));
  assertCapabilityManifest(manifest);
  const tampered = structuredClone(manifest);
  tampered.identityCoverageResolution.source.frontFaceAgeCoverage.cameraPath += '；环绕';
  assert.throws(() => assertCapabilityManifest(tampered), /identity coverage resolution/);
});
for (const [label, change] of [
  ['four-view board requirement', p => { p.assetPlan[0].reason += '；必须四视图'; }],
  ['character turns to profile', p => { p.characters = [{ appearance: '人物在动作中转头，展现侧脸轮廓' }]; }],
  ['character presents back of head', p => { p.characters = [{ appearance: '人物转身背对镜头展示后脑' }]; }],
  ['English profile performance', p => { p.characters = [{ appearance: 'Woman turns to profile during the reveal' }]; }],
  ['English compact backview', p => { p.characters = [{ appearance: 'backview' }]; }],
  ['positive shot profile closeup', p => { p.shotPlanning.shots = [{ shotContract: '侧脸特写' }]; }],
  ['full wardrobe identity basis', p => { p.finalExecutionDecision.assetScopeBasis = '必须提供全身服装身份资产'; }],
  ['postposed full wardrobe requirement', p => { p.finalExecutionDecision.assetScopeBasis = '全身衣装必须清晰可读'; }],
  ['postposed shot wardrobe requirement', p => { p.shotPlanning.shots = [{ identityCoverageRequirement: '全身衣装细节必须可读' }]; }],
  ['character full wardrobe identity', p => { p.characters = [{ appearance: '必须完整全身衣装可读' }]; }],
  ['take full wardrobe identity', p => { p.shotPlanning.continuousTakePlan.phases.push('必须提供全身衣装细节'); }]
]) test(`frontal age profile retains board with ${label}`, () => {
  const p = frontalAgePlan(); change(p);
  assert.equal(identityCoverageModule.resolveApprovedIdentityCoverage(p, { storyPlanSha256: sha }), null);
});
test('separate wearing-state asset and explicit angle prohibitions do not expand face identity', () => {
 const p=frontalAgePlan();p.characters=[{appearance:'不展现侧脸，不提供背面身份',wardrobe:'圆领厚实上衣'}];p.assetPlan.push({assetType:'character_product_state',decision:'required',reason:'膝上穿着状态，双层内裤与上衣遮胸'});
 assert.equal(identityCoverageModule.resolveApprovedIdentityCoverage(p,{storyPlanSha256:sha}).resolvedAssetType,'character_front_face_closeup_v1');
});

function textualAxisPlan() {
  const value = plan();
  value.finalExecutionDecision = { assetScopeBasis: '复用身份和场景，不另做重复四视图与姿态板' };
  value.assetPlan.push({ assetType: 'first_frame_state', decision: 'skipped', reason: '当前镜头姿态、站位和动作由逐镜提示词描述' });
  value.videoSegments[0].executionControlContract = { executionUnitStrategy: 'single_take', plannedShotCount: 1, generatedUnitShotCount: 1, requiresIndependentShotControl: false };
  value.shotPlanning.shots[0].shotContract = '平视固定双人中景';
  value.shotPlanning.shots[0].assetUse = { role: 'identity_scene_and_explicit_performance', notAnExactFirstFrame: true };
  return value;
}
test('approved simple fixed textual blocking avoids an unapproved extra axis board', () => {
  const source = textualAxisPlan();
  const before = JSON.stringify(source);
  const manifest = compileDirectorCapabilityManifest(source, { storyPlanSha256: sha });
  assert.equal(manifest.requiredAssetsBySegment['segment-001'].includes('dialogue_axis_board'), false);
  assert.equal(manifest.shots[0].capabilities.some(item => item.id === 'relationship-eyeline-v1'), true);
  assert.match(manifest.id, /-text-axis-v1$/);
  assert.equal(JSON.stringify(source), before);
});
for (const [label, mutate] of [
  ['complex blocking', p => { p.shotPlanning.shots[0].directorIntent.signals.complexBlocking = true; }],
  ['complex action', p => { p.shotPlanning.shots[0].directorIntent.signals.complexPhysicalAction = true; }],
  ['moving camera', p => { p.shotPlanning.shots[0].shotContract = '双人中景推进'; }],
  ['negated fixed camera', p => { p.shotPlanning.shots[0].shotContract = '平视不固定双人中景'; }],
  ['unlocked camera', p => { p.shotPlanning.shots[0].shotContract = 'unlocked eye-level camera'; }],
  ['handheld fixed wording', p => { p.shotPlanning.shots[0].shotContract = 'fixed framing handheld camera'; }],
  ['missing approved scope', p => { delete p.finalExecutionDecision; }],
  ['missing textual delegation', p => { p.assetPlan.pop(); }],
  ['missing right position', p => { p.shotPlanning.shots[0].blocking = '男主左侧'; }],
  ['missing single take contract', p => { delete p.videoSegments[0].executionControlContract; }],
  ['explicit axis requirement', p => { p.shotPlanning.shots[0].directorIntent.signals.requiredAssetTypes = ['dialogue_axis_board']; }]
]) test(`textual blocking preserves axis requirement for ${label}`, () => {
  const source = textualAxisPlan(); mutate(source);
  const manifest = compileDirectorCapabilityManifest(source, { storyPlanSha256: sha });
  assert.equal(manifest.requiredAssetsBySegment['segment-001'].includes('dialogue_axis_board'), true);
});

test('explicit identity-material asset plan routes only its narrow category without weakening board defaults', () => {
  const value = plan();
  value.assetPlan.find(a => a.assetType === 'character_board').assetType = 'character_identity_material_board_v1';
  const result = compileDirectorCapabilityManifest(value, { storyPlanSha256: sha });
  assert(result.projectRequiredAssets.includes('character_identity_material_board_v1'));
  assert(Object.values(result.requiredAssetsBySegment).some(types => types.includes('character_identity_material_board_v1')));
  assert(!Object.values(result.requiredAssetsBySegment).some(types => types.includes('character_board')));
  const ordinary = compileDirectorCapabilityManifest(plan(), { storyPlanSha256: sha });
  assert(ordinary.projectRequiredAssets.includes('character_board'));
});

function mixedIdentityScopePlan() {
  const value = plan();
  value.assetPlan.find(a => a.assetType === 'character_board').characterIds = ['character-b'];
  value.assetPlan.push({ assetType: 'character_identity_material_board_v1', decision: 'required', characterIds: ['character-a'], reason: 'appearance only' });
  return value;
}
test('scoped mixed identities route both owner types and omit offscreen owner types', () => {
  const value = mixedIdentityScopePlan();
  const mixed = compileDirectorCapabilityManifest(value, { storyPlanSha256: sha });
  assert(mixed.shots[0].requiredAssets.includes('character_board'));
  assert(mixed.shots[0].requiredAssets.includes('character_identity_material_board_v1'));
  value.shotPlanning.shots[0].characterIds = ['character-a'];
  const solo = compileDirectorCapabilityManifest(value, { storyPlanSha256: sha });
  assert(solo.shots[0].requiredAssets.includes('character_identity_material_board_v1'));
  assert(!solo.shots[0].requiredAssets.includes('character_board'));
});
for (const [label, change, error] of [
  ['missing type scope', p => { delete p.assetPlan[0].characterIds; }, /missing characterIds/],
  ['overlapping roles', p => { p.assetPlan.at(-1).characterIds.push('character-b'); }, /overlaps/],
  ['undeclared role', p => { p.assetPlan.at(-1).characterIds = ['unknown']; }, /undeclared/],
  ['missing role', p => { p.characters.push({ characterId: 'unowned' }); p.shotPlanning.shots[0].characterIds.push('unowned'); }, /missing visible character/],
  ['empty scope', p => { p.assetPlan.at(-1).characterIds = []; }, /missing characterIds/],
  ['nonidentity scope', p => { p.assetPlan.find(a => a.assetType === 'scene_multiview').characterIds = ['character-a']; }, /required identity/]
]) test(`scoped identities reject ${label}`, () => {
  const value = mixedIdentityScopePlan(); change(value);
  assert.throws(() => compileDirectorCapabilityManifest(value, { storyPlanSha256: sha }), error);
});

for (const otherType of ['character_board','character_identity_single_view','character_front_face_closeup_v1']) {
  test(`new material identity mixed with ${otherType} cannot lose all ownership scopes`, () => {
    const value=mixedIdentityScopePlan();
    value.assetPlan.find(a=>a.assetType==='character_board').assetType=otherType;
    for(const entry of value.assetPlan) delete entry.characterIds;
    assert.throws(()=>compileDirectorCapabilityManifest(value,{storyPlanSha256:sha}), /missing characterIds/);
  });
}
test('new identity category alone routes each visible role through narrow category without scope', () => {
  const value=plan();value.assetPlan.find(a=>a.assetType==='character_board').assetType='character_identity_material_board_v1';
  const result=compileDirectorCapabilityManifest(value,{storyPlanSha256:sha});
  assert.deepEqual(result.shots[0].characterIds,['character-a','character-b']);
  assert(result.shots.every(shot=>shot.requiredAssets.includes('character_identity_material_board_v1')
    && !shot.requiredAssets.includes('character_board')));
});
