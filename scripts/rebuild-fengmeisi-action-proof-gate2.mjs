import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { assertStoryPlan } from '../src/domain/story-plan.js';
import { storyPlanSegmentationFingerprint } from '../src/domain/story-plan.js';
import { compileDirectorCapabilityManifest } from '../src/domain/director-capability.js';
import { reconcileCapabilityManifestSegmentIds } from '../src/services/director-route-service.js';
import { assessStoryPlanExecutability } from '../src/domain/production-readiness.js';
import { createStoryPlan } from '../src/services/story-plan-service.js';
import { persistSegmentation } from '../src/services/segmentation-workflow-service.js';

const root = resolve('projects/68718556-复刻丰美斯开头');
const oldPlan = JSON.parse(await readFile(`${root}/planning/story-plans/story-plan-1787403029763.json`, 'utf8'));
const creativeBrief = JSON.parse(await readFile(`${root}/planning/creative-briefs/creative-brief-action-proof-1787538641803.json`, 'utf8'));

const anchors = [
  '首帧锁定新主角、浅雾蓝运动上衣、白色运动短裙和晴朗傍晚运动场。',
  '深度视频只锁定对应原片时间窗的动作、机位、尺度和遮挡，不迁移原人物、背景、文字或标识。',
  '产品图锁定裸色内衣的肩带、下围、罩杯、材质、颜色和比例。',
  '对应原片音频锁定口型、停顿和节奏；最终成片回贴原音频。',
  '暖黄色轮廓光始终从人物右上方约二十七度落在发丝、头顶和右肩。'
];

const rows = [
  ['S01_marker_baseline', 'segment-001', 'scene-standing', 0, 3.2, '建立肩带偏移的可复检基准。', '肩部近景：画外手只在肩带上缘与皮肤交界旁落下一条短黑标线后退出，主角静止。', '肩带与皮肤交界清楚可见，尚无压力动作。', '短黑标线、肩带上缘、皮肤仍同框，画外手已离开。', '短黑标线清楚；主角静止等待测试。', '把短标画成长虚线、箭头或装饰。', '固定肩部近景把肩带上缘、皮肤和短黑标线放进同一焦平面。', '主角只自然呼吸，不提前抬臂或解释手势。', true],
  ['S02_shoulder_stress', 'segment-002', 'scene-standing', 3.2, 7.55, '完成肩带牵拉与抬臂压力，而不是提前宣布结论。', '中全身景：侧身连续摆臂、大幅抬臂、回正面站稳，动作完整到回稳。', '主角侧身起势，肩带刚进入压力动作。', '主角回正面站稳，双臂落下，压力动作结束。', '摆臂和抬臂完整；回稳后才硬切。', '动作抢拍，未完成抬臂就切入结论。', '镜头用中全身景完整保留摆臂、抬臂、回正面和回稳的身体轨迹。', '主角依次完成摆臂、抬臂和回稳，不能挥手或缩成泛化动作。', false],
  ['S03_shoulder_recheck', 'segment-003', 'scene-standing', 7.55, 9.75, '在压力结束后同位比较肩带、皮肤与短标。', '硬切回肩部近景；主角回稳，短黑标线、肩带上缘和皮肤清楚同框。', '压力动作结束，肩部重新进入观察构图。', '短黑标线相对肩带与皮肤位置清楚，才允许结论口型。', '肩带、皮肤和同一短黑标线同框；结论不抢拍。', '复检角度改变，无法同位比较。', '镜头复用建立镜的固定肩部近景，使参照和边缘可直接比较。', '主角保持肩部稳定，只在参照同框后完成口型。', true],
  ['S04_underband_baseline', 'segment-004', 'scene-standing', 9.75, 13.2, '建立下围上跑的贴片和竖向参照。', '腰腹近景开镜时白色贴片与黑色竖向参照已经存在，主角未运动；禁止画线动作。', '下围边缘、皮肤、白色贴片和竖向参照同框。', '基准关系看清，尚未进入球拍运动。', '唯一白色贴片和黑色竖线在下围旁清楚；主角未施压。', '凭空增加画线，或把白色贴片带进其他测试。', '固定腰腹近景让白色贴片、竖向参照、下围边缘和皮肤同时可读。', '主角保持未运动站姿，不能提前掀衣或挥拍。', true],
  ['S05_underband_stress', 'segment-005', 'scene-standing', 13.2, 20.65, '用真实羽毛球拍挥拍、抬臂和转体对下围施压。', '中全身景：主角手持真实羽毛球拍，完成挥拍、抬臂、转体并回稳。', '主角持拍起势，下围尚未经历挥拍压力。', '挥拍、抬臂、转体均完成，主角回稳等待硬切复检。', '真实羽毛球拍在手；挥拍、抬臂、转体、回稳依次完成。', '把球拍换成空手手势，或在回稳前硬切。', '镜头用中全身景保留球拍、抬臂、转体和回稳的完整身体轨迹。', '主角先挥拍，再抬臂、转体、回稳，不作无动机摆拍。', false],
  ['S06_underband_recheck', 'segment-006', 'scene-standing', 20.65, 22.57, '在持拍动作结束后，同位复检下围、贴片与竖向参照。', '硬切腰腹近景；下围边缘、同一白色贴片和黑色竖向参照清楚同框。', '挥拍与转体已结束，腰腹重新进入观察构图。', '贴片、竖向参照与下围边缘可比较，才形成不上跑结论。', '贴片、黑色竖线和下围边缘同框；结论不早于对照。', '在压力动作完成前说出结论。', '镜头复用第二项建立镜的腰腹近景，让贴片、竖线与下围边缘直接比较。', '主角保持腰腹稳定，只在证据同框后完成结论口型。', true],
  ['S07_roll_baseline', 'segment-007', 'scene-seated', 22.57, 24.65, '建立下围卷边的短竖标基准。', '座椅近景开镜时下围下缘旁短竖标已存在，主角坐姿未施压；禁止画线、贴片和球拍。', '座椅、下围下缘、皮肤和短竖标同框。', '短竖标相对位置可读，准备坐姿压力。', '下围下缘、皮肤和短竖标同框；座椅和未施压坐姿可见。', '将白色贴片或球拍带入第三项。', '固定坐姿近景把下围下缘、皮肤、短竖标和座椅关系放入同一画面。', '主角保持未受压坐姿，不能提前前伸或后靠。', true],
  ['S08_roll_stress', 'segment-008', 'scene-seated', 24.65, 28.85, '用前伸和后靠椅背的真实身体压力测试下围卷边。', '坐姿中景：双臂前伸、躯干后仰压向椅背、回到坐姿，动作必须完整回坐。', '主角坐姿起点，双臂未前伸，躯干未后靠。', '主角已经回坐并停止，身体压力完整结束。', '前伸、后仰压椅背、回坐顺序完整；回坐后才复检。', '只做半个后仰或把卷边测试改成泛化坐姿。', '镜头用坐姿中景保留前伸、后仰压椅背和回坐的完整身体因果。', '主角依次前伸、后仰压椅背、回坐，不能提前做结论表情。', false],
  ['S09_roll_recheck', 'segment-009', 'scene-seated', 28.85, 31, '在回坐后开始同位复检下围下缘和短竖标。', '硬切回坐姿近景；主角回坐，短竖标、下围下缘和皮肤同框可比较。', '前伸和后靠已结束，主角回到同位坐姿。', '在三十一秒范围内，下围下缘、皮肤与短竖标开始形成可比较关系；完整源复检动作继续到三十一点七三秒仅供内部读取。', '下围下缘、皮肤和同一短竖标同框；不补造三十一秒后的口型。', '为延长时长伪造静帧或口型。', '镜头复用第三项建立镜的坐姿近景，让下围下缘和短竖标直接比较。', '主角回坐后稳定；成片只裁到三十一秒，不把后续源结论伪装成已出现。', true]
];

function makeShot(row) {
  const [shotId, segmentId, sceneId, startSec, endSec, purpose, subjectAction, startState, endState, attention, primaryRisk, camera, performance, closePerformance] = row;
  const mustSee = attention.split('；');
  const timeWindow = `${startSec.toFixed(2)}–${endSec.toFixed(2)}`;
  return {
    shotId, segmentId, sceneId,
    characterIds: ['character-a'], visibleCharacterIds: ['character-a'], offscreenCharacterIds: [], visibleSpeakerIds: ['character-a'],
    durationSec: +(endSec - startSec).toFixed(2), startSec, endSec,
    purpose, subjectAction,
    shotContract: `竖屏写实；按对应源深度时间窗的镜头机位、尺度、遮挡与硬切节奏执行。${shotId.includes('stress') ? '压力镜不要求微小参照清晰。' : '同位参照不得改角度。'}`,
    blocking: subjectAction,
    startState, endState, continuityAnchors: anchors,
    audio: `回贴原片 ${timeWindow} 秒音频，只作口型、停顿和节奏时钟，不生成新声音。`,
    risks: [primaryRisk, '产品边缘、参照物或身体接触关系漂移', '原声口型与动作落点不同步'],
    mustSee,
    performanceBeat: {
      trigger: `原声进入 ${timeWindow} 秒对应测试节拍。`,
      observableReaction: subjectAction,
      decision: '完整完成本镜唯一的建立、施压或复检职责，不提前跳到结论。',
      partnerFeedback: '无第二人物；产品边缘和物理参照在同一镜内给出可见反馈。',
      cutPoint: `在${endState}后才允许切到下一镜。`,
      soundRole: `原片 ${timeWindow} 秒音频提供唯一时间与口型锚。`
    },
    directorIntent: {
      narrativeFunction: purpose,
      valueTurn: `从${startState}到${endState}`,
      povCharacter: '观众跟随主角读取同一处物理参照的测试结果。',
      powerShift: '从尚未验证的疑问转向由完整压力和同位复检支撑的判断。',
      subtext: '不靠口头保证，参照与动作终点本身就是可信证据。',
      feltIntent: '观众先看到基准，再看到压力，最后看到同位对照。',
      whyThisShot: camera,
      audienceAttention: attention,
      expressiveDetail: '人物只做自然呼吸、重心回稳与必要检查，不能挥手、抢拍或把参照当装饰。',
      intentCarriers: [
        { channel: 'camera', instruction: camera, visibleEvidence: mustSee[0] },
        { channel: 'performance', instruction: performance, visibleEvidence: mustSee.at(-1) }
      ],
      signals: {
        hasDialogue: true, emotionalTurn: false, relationshipBeat: false, closePerformance,
        requiresMutualEyeLine: false, complexBlocking: false, complexPhysicalAction: false,
        viralRemake: false, productInteraction: 'wearing',
        requiredAssetTypes: ['depth_video_reference', 'initial_blocking', 'product_reference', 'source_audio_candidate']
      }
    }
  };
}

const plan = structuredClone(oldPlan);
plan.id = 'story-plan-action-proof-r8';
plan.projectId = creativeBrief.projectId;
plan.creativeBriefId = creativeBrief.id;
plan.targetDurationSec = creativeBrief.targetDurationSec;
plan.creativeDecision = creativeBrief.creativeDecision;
plan.sourceFactContract = undefined;
plan.sourceFactDelegation = { workflowProfileId: 'simple_remake', reason: '简单复刻路线由系统自动整理原片事实，无需人工填写原片事实合同。' };
plan.finalExecutionDecision = {
  segmentationStrategy: 'hybrid',
  segmentationRationale: '九个短节点逐镜硬切，均不超过十五秒；第三项复检为二十八点八五至三十一点七三秒的完整源动作参考，但成片严格裁到三十一点零零秒。',
  assetExecutionMode: 'parallel', videoExecutionMode: 'sequential',
  parallelPlan: ['九个深度和原声时间窗、三组首帧派生和产品结构校验并行准备；九个短视频节点按原声时钟顺序生成，逐镜硬切拼接。'],
  assetScopeBasis: '只保留深度视频、首帧、产品图和原视频音频。人物参考图仅用于首帧上游身份合成，不进入视频执行包；首帧和时间窗均为系统派生，不增加第五类付费资产。'
};
plan.directorPlan = {
  projectType: 'faithful_remake', transformMode: 'faithful_remake', controlMode: 'standard', fidelityTarget: 'faithful',
  directorialVoice: '写实、克制、以物理参照和完整压力动作取信；每项测试先建基准再施压，硬切同位复检。',
  audienceFeltIntent: '观众在原声节奏中看见三处参照都经受对应压力后仍保持相对位置。',
  visualStrategy: '建立与复检镜锁同位构图；压力镜只锁动作、机位和遮挡。首帧锁人物、服装、场景和参照，深度锁动作，产品图锁结构，原音频锁时间。',
  rhythmStrategy: '按九个源时间窗推进，所有硬切均在动作落点后执行；生成单元以测试完整性划分。',
  realismStrategy: '内衣为正常穿着状态；参照为短标、唯一贴片和竖向线，不出现文字、箭头、贴纸、额外人物或夸张身体变化。'
};
plan.sourceFidelityDecision = {
  decision: '三段验证重建',
  reason: '旧方案把参照弱化为装饰并压缩为两段，现按三段物理测试、压力和逐镜硬切复检重建。',
  preserved: '保留原片 0.00–31.00 秒的动作因果、硬切节奏和原声时间轴；替换人物身份、场景和产品。',
  deferred: '第三项的源复检动作会读取到三十一点七三秒作为动作完整性依据，但最终成片、原声回贴与验收严格裁至三十一点零零秒，不伪造尾部口型。'
};
plan.story = {
  logline: '一位年轻成年女性在晴朗傍晚运动场完成肩带偏移、下围上跑和下围卷边三项参照测试。',
  storyPromise: '每个疑问都以同一处参照、对应压力动作和硬切后的同位复检回答。',
  initialCondition: '肩带与皮肤交界进入肩部近景，短黑标线即将作为第一项基准。',
  objective: '在不改写原声节奏前提下，让三项稳定性判断均有可见物理证据。',
  centralConflict: '参照必须只出现在所属测试，复检不能抢在压力动作结束前。',
  turn: '每项压力动作完成后都硬切回同位参照，而非口头承诺。',
  climax: '第三项前伸、后靠椅背、回坐后，下围下缘与短竖标在同位近景中可比较。',
  progression: '肩带短标牵拉，推进到下围贴片竖线挥拍，再收束为坐姿下围短标卷边测试。',
  finalOutcome: '在锁定的 0.00–31.00 秒内完成前两项完整证据链，并呈现第三项已开始的同位复检；第三项完整源动作仅作为裁切前的内部动作依据。',
  tone: '自然、温暖、写实、精确。'
};
plan.characters = [{
  characterId: 'character-a', tag: '主角', role: 'lead', background: '年轻成年女性，在晴朗傍晚运动场完成三项内衣稳定性测试。',
  personality: '自然、专注、克制。', stance: '不用夸张解释，只让参照、压力动作和复检回答问题。', objective: '完成三项可重复物理验证。',
  obstacle: '严格按原声时钟完成动作，且产品、参照和口型不漂移。', appearance: '新主角身份来自用户提供的人脸参考合成的首帧；黑色长发，浅雾蓝运动上衣，白色运动短裙。',
  wardrobeLock: '全程浅雾蓝运动上衣和白色运动短裙；裸色内衣只在正常穿着和必要检查中可见。', relationshipMap: '画面只有主角、内衣、羽毛球拍和座椅；没有第二人物。',
  arc: '从建立肩带基准到完成三项压力验证，最后在回坐后的同位复检中收束。'
}];
plan.script = { scenes: [
  { sceneId: 'scene-standing', location: '晴朗傍晚户外运动场，暖黄色阳光从人物右上方约二十七度斜落。', timeOfDay: '晴朗傍晚。', sceneFunction: '完成肩带牵拉与下围上跑的站姿测试。', pov: '跟随主角的可见参照与动作压力。', powerShift: '从风险提问转向同位复检给出的视觉证据。', subtext: '每个结论必须由刚刚完成的压力支持。', beats: ['肩带短标建立、摆臂抬臂回稳、同位复检。', '下围贴片和竖线建立、持拍挥动抬臂转体回稳、同位复检。'], dialogue: [] },
  { sceneId: 'scene-seated', location: '同一运动场场边座椅，光向与人物服装一致。', timeOfDay: '晴朗傍晚。', sceneFunction: '完成下围卷边的坐姿测试。', pov: '跟随下围短标、座椅接触和回坐复检。', powerShift: '从未受压坐姿转向经过前伸和后靠后的可比较结果。', subtext: '坐姿压力才是卷边判断的必要条件。', beats: ['下围短竖标建立。', '双臂前伸、后仰压椅背、回坐。', '同位复检下围下缘和短竖标。'], dialogue: [] }
] };
const generationCoverageByShot = new Map([
  ['S01_marker_baseline', { durationSec: 4, editInSec: 0.4, editOutSec: 3.6 }],
  ['S02_shoulder_stress', { durationSec: 4.35, editInSec: 0, editOutSec: 4.35 }],
  ['S03_shoulder_recheck', { durationSec: 4, editInSec: 0.9, editOutSec: 3.1 }],
  ['S04_underband_baseline', { durationSec: 4, editInSec: 0.3, editOutSec: 3.75 }],
  ['S05_underband_stress', { durationSec: 7.45, editInSec: 0, editOutSec: 7.45 }],
  ['S06_underband_recheck', { durationSec: 4, editInSec: 1.04, editOutSec: 2.96 }],
  ['S07_roll_baseline', { durationSec: 4, editInSec: 0.96, editOutSec: 3.04 }],
  ['S08_roll_stress', { durationSec: 4.2, editInSec: 0, editOutSec: 4.2 }],
  ['S09_roll_recheck', { durationSec: 4, editInSec: 0.4, editOutSec: 2.55 }]
]);
plan.videoSegments = rows.map((row, index) => {
  const generationCoverage = generationCoverageByShot.get(row[0]);
  return {
    segmentId: row[1], startSec: row[3], endSec: row[4], sceneIds: [row[2]], storyBeat: row[5],
    splitReason: index === 0 ? '首镜建立第一项测试的可复检基准。' : '每一镜都是独立画面节点，最终时间线在此处硬切，避免模型抢拍或自作切镜。',
    continuityStrategy: index === 0 ? 'canonical_open' : 'editorial_cut',
    generationCoverage: {
      ...generationCoverage,
      purpose: '每个独立画面节点先生成足以保住动作因果和表演稳定性的覆盖长度，再只取精确的最终时间窗硬切。'
    }
  };
});
plan.shotPlanning = { mode: 'shotlist', shots: rows.map(makeShot), continuousTakePlan: null, roughStoryboardPreview: null };
plan.assetPlan = [
  { assetType: 'depth_video_reference', decision: 'required', reason: '九个源时间窗的深度片段锁定动作、机位、尺度与遮挡；系统自动派生，不计费。' },
  { assetType: 'initial_blocking', decision: 'required', reason: '每项测试派生带参照与无参照两类首帧，锁新人物、服装、场景和产品边缘。' },
  { assetType: 'product_reference', decision: 'required', reason: '用户已提供产品图锁定内衣肩带、下围、材质、颜色和比例。' },
  { assetType: 'source_audio_candidate', decision: 'required', reason: '九个原声片段锁口型、停顿和节奏，成片按原时间窗回贴原音频。' },
  { assetType: 'character_board', decision: 'skipped', reason: '人物身份合并在首帧上游，不增加第五类视频输入。' },
  { assetType: 'scene_multiview', decision: 'skipped', reason: '场景和暖色轮廓光合并在首帧，不制作场景图片。' },
  { assetType: 'storyboard', decision: 'skipped', reason: '九镜时间合同和源深度视频已覆盖动作、硬切和镜头，不额外付费制作分镜图。' }
];
plan.assetScope = { requiredBeforeGate3: ['depth_video_reference', 'initial_blocking', 'product_reference', 'source_audio_candidate'], excludedArtifactIds: [] };
delete plan.segmentationCandidate;
delete plan.kind;
delete plan.status;
delete plan.creativeBriefSha256;

const canonicalSegmentation = plan.videoSegments.map((segment, index) => ({
  id: segment.segmentId,
  duration: +(segment.endSec - segment.startSec).toFixed(2),
  narrativeTask: segment.storyBeat,
  startState: { description: plan.shotPlanning.shots[index].startState },
  actionNodes: [plan.shotPlanning.shots[index].shotId],
  endState: { description: plan.shotPlanning.shots[index].endState },
  projectAssetIds: [],
  segmentAssetRequirements: ['depth_video_reference', 'initial_blocking', 'product_reference', 'source_audio_candidate'],
  continuityStrategy: segment.continuityStrategy,
  previousSegmentId: index === 0 ? null : plan.videoSegments[index - 1].segmentId,
  nextSegmentId: index === plan.videoSegments.length - 1 ? null : plan.videoSegments[index + 1].segmentId,
  status: 'awaiting_review'
}));
plan.segmentationCandidate = {
  artifactId: 'segmentation-r4',
  expectedRevision: 4,
  expectedStoryPlanFingerprintSha256: storyPlanSegmentationFingerprint(plan)
};

assertStoryPlan(plan);
const executability = assessStoryPlanExecutability(plan);
const errors = executability.findings.filter(item => item.severity === 'error');
if (errors.length > 0) throw new Error(`故事计划不可执行：${errors.map(item => item.id).join('、')}`);
const candidateRoute = compileDirectorCapabilityManifest(plan, {
  storyPlanId: plan.id,
  storyPlanSha256: '0'.repeat(64)
});
reconcileCapabilityManifestSegmentIds(candidateRoute, canonicalSegmentation);
if (process.argv.includes('--publish')) {
  await persistSegmentation(root, {
    id: plan.segmentationCandidate.artifactId,
    revision: plan.segmentationCandidate.expectedRevision,
    path: `segments/${plan.segmentationCandidate.artifactId}.json`,
    segments: canonicalSegmentation,
    storyPlanBinding: {
      storyPlanId: plan.id,
      storyPlanSemanticSha256: plan.segmentationCandidate.expectedStoryPlanFingerprintSha256
    }
  });
  const artifact = await createStoryPlan(root, plan);
  console.log(JSON.stringify({ published: artifact.id, revision: artifact.revision, segmentation: plan.segmentationCandidate.artifactId, shots: plan.shotPlanning.shots.length, segments: plan.videoSegments.map(item => `${item.segmentId}:${item.startSec}-${item.endSec}`) }));
} else {
  console.log(JSON.stringify({ valid: true, executability: executability.status, warnings: executability.findings.filter(item => item.severity === 'warning').map(item => item.id), shots: plan.shotPlanning.shots.length, segments: plan.videoSegments.map(item => `${item.segmentId}:${item.startSec}-${item.endSec}`) }));
}
