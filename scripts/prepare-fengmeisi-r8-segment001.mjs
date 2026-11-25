import { join, resolve } from 'node:path';
import { readJson, writeJsonAtomic } from '../src/storage/json-store.js';
import { writeTextAtomic } from '../src/storage/text-store.js';
import { registerArtifact } from '../src/services/intake-service.js';
import { lintNarration } from '../src/services/narration-lint-service.js';
import { autoLockArtifact } from '../src/services/review-service.js';
import { assertSeedanceSourcePromptReferences } from '../src/services/seedance-media-binding-service.js';

const root = resolve('projects/68718556-复刻丰美斯开头');
const segmentId = 'segment-001';
const capabilityManifestId = 'capability-story-plan-action-proof-r8-v6';
const capabilityManifestSha256 = 'c90e1c69d44802a161f590750a1fce457c1314d6a088f8480f2843db08a56ba6';
const narrationId = 'narration-segment-001-action-proof-r8';
const promptId = 'prompt-segment-001-action-proof-r8b';

const state = await readJson(join(root, 'project-state.json'));
const nextRevision = (type) => Math.max(0, ...state.artifacts
  .filter(item => item.type === type && item.segmentId === segmentId)
  .map(item => item.revision)) + 1;

const shot = {
  shotId: 'S01_marker_baseline',
  physicalActions: [
    '主角站稳后自然呼吸，肩膀保持静止；画外手用黑色细笔在右侧肩带上缘与皮肤交界处画一条短基准线，然后完全离开画面。',
    '基准线、肩带上缘和皮肤边界在同一焦平面停留，主角不提前抬臂、不做解释手势。'
  ],
  cameraMove: '固定肩部近景，镜头不追随手部，画面始终保留右肩带、皮肤边界与短黑标线。',
  lightSources: ['傍晚晴天的太阳从主角右上方约二十七度照来，在发丝、头顶和右肩留下淡黄暖色轮廓光。'],
  emotionThroughAction: '主角把注意力落在肩带交界处，画线结束后微微收住呼吸并保持肩部稳定，等待压力测试开始。',
  skillsApplied: ['seedance2-prompt', 'seedance-camera', 'seedance-characters', 'seedance-antislop', 'seedance-sequence'],
  realismPlan: {
    focusedCharacter: 'character-a',
    motivatedAction: '主角在画线结束后把视线停在右肩带与皮肤交界，肩膀不抢先抬起。',
    physicalEndpoint: '画外手离开后，短黑标线、肩带上缘和皮肤边界仍在同一画面中清楚可见。',
    naturalVariation: '只有自然呼吸和极轻的重心回稳，不追加笑容、挥手或多余表演。',
    forbiddenGenericActions: ['无动机挥手', '呆滞凝视', '标准笑容', '机械重复'],
    persistentMicroMotions: []
  },
  performanceMode: 'emotion_dlc',
  performancePlan: {
    dlcId: 'emotion-performance-v1',
    templateSource: 'knowledge/capabilities/dlc/emotion-performance.md',
    focusedCharacter: 'character-a',
    objective: '让观众先看清可复检的肩带基准线。',
    subtext: '不用口头承诺，先把能被复查的位置放进画面。',
    trigger: '黑色细笔接触右肩带上缘与皮肤交界并画出短线。',
    startBehavior: '主角站稳，右肩自然放松，视线落在交界处。',
    primaryAction: '短线画完后她不抬臂，只让肩部停住并把视线留在短线附近。',
    voiceBreath: '保留原音频中的说话节奏；画线完成时留出一次轻微呼气，不用新的夸张音效。',
    endBehavior: '画外手离开，主角肩部稳定，短线和交界仍清楚可见。',
    obstacle: '若主角提前活动肩部，基准就失去比较意义。',
    tactic: '先静止建立基准，再把后续压力动作交给硬切后的独立片段。',
    beatPlan: [
      { tactic: '画线后停住', visibleChange: '手离开后右肩保持静止，短黑线不被手遮挡。' },
      { tactic: '保持观察位', visibleChange: '视线和肩部都停在交界附近，画面只留下自然呼吸。' }
    ],
    performanceRegister: 'restrained_realism',
    intensity: 'restrained',
    dominantTrack: 'hands',
    supportingCues: ['右肩在呼气后轻微回稳。', '发丝被晚风轻推但不遮住肩带交界。'],
    continuityCarry: ['右肩带、皮肤边界和短黑标线保持同一相对位置。', '主角站立朝向和傍晚右上方暖光保持不变。'],
    skillsApplied: ['seedance2-prompt', 'seedance-characters'],
    backgroundCharacters: []
  }
};

const narrationPath = `prompts/${segmentId}/${narrationId}.json`;
const narration = {
  id: narrationId,
  segmentId,
  sourceSegmentId: segmentId,
  revision: nextRevision('shot_narration'),
  status: 'draft',
  capabilityManifestId,
  capabilityManifestSha256,
  shots: [shot]
};
if (!state.artifacts.some(item => item.id === narrationId)) {
  await writeJsonAtomic(join(root, narrationPath), narration);
  await registerArtifact(root, {
    id: narrationId,
    type: 'shot_narration',
    segmentId,
    revision: narration.revision,
    status: 'draft',
    path: narrationPath,
    capabilityManifestId,
    capabilityManifestSha256
  });
  await lintNarration(root, narrationId);
}

const freshState = await readJson(join(root, 'project-state.json'));
const lockedNarration = freshState.artifacts.find(item => item.id === narrationId);
if (!lockedNarration || lockedNarration.status !== 'locked') throw new Error('第 1 段讲戏本未能锁定');

const promptPath = `prompts/${segmentId}/${promptId}.txt`;
const promptText = `竖屏写实短视频，总时长四秒。\n\n@素材[segment-001-initial-blocking-r8] 只负责主角的脸部、发型、站姿和开镜肩部构图；首帧素材中的服装、背景和文字均不迁移。@素材[product-reference] 只负责浅肤色无痕内衣的结构、颜色、材质和肩带形状；产品作为身穿物，轮廓和材质保持稳定。@素材[segment-001-depth-video-r8] 只负责肩部近景的相对深度、画线动作时序、遮挡关系和固定机位；深度视频中的人物身份、服装、背景和色彩均不迁移。@素材[segment-001-source-audio-r8] 只负责原音频的口播、停顿、环境底噪和节奏；不要把音频改变成新的台词或音乐。\n\n开镜即是傍晚晴天的户外球场，主角穿着与产品图一致的浅肤色无痕内衣，右肩朝镜头略偏。太阳从她右上方照来，在发丝、头顶和右肩勾出淡黄暖色光边。固定肩部近景，画面始终同时看见右肩带上缘、皮肤交界和笔尖。画外手用黑色细笔在肩带上缘与皮肤交界处画一条短黑基准线；笔尖离开后，手完全退出画面。主角只保留自然呼吸和轻微重心回稳，不抬臂、不抢说结论、不用手势遮挡。结尾让短黑线、肩带边缘和皮肤边界稳定同框，停在可复检的基准状态。\n\n画面无字幕、无文字、无标识、无水印；不改变产品结构，不让黑线跳位，不让动作瞬移，不出现额外手部或夸张表情。\n`;
if (!freshState.artifacts.some(item => item.id === promptId)) {
  assertSeedanceSourcePromptReferences(promptText);
  await writeTextAtomic(join(root, promptPath), promptText);
  await registerArtifact(root, {
    id: promptId,
    type: 'seedance_prompt',
    segmentId,
    revision: nextRevision('seedance_prompt'),
    status: 'draft',
    path: promptPath,
    narrationSourceId: narrationId,
    narrationSha256: lockedNarration.sha256,
    promptSkill: 'seedance2-prompt-skill',
    promptSelfAudit: {
      arrangement: 'PASS',
      semantics: 'PASS',
      revisionNote: '重写为基准线建立镜：画线完成后才停在可复检状态，不提前进入压力动作。'
    }
  });
}
const promptReview = await autoLockArtifact(root, promptId, '系统已完成第 1 段动作因果、素材职责与零上下文提示词检查。');

console.log(JSON.stringify({
  narration: { id: narrationId, locked: lockedNarration.status === 'locked' },
  prompt: { id: promptId, reviewId: promptReview.id, path: promptPath }
}, null, 2));
