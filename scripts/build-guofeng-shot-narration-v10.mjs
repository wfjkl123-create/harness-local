import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const root = resolve('projects/guofeng-tummy-seamless-original-91s-20260924');
const readJson = async path => JSON.parse(await readFile(resolve(root, path), 'utf8'));
const writeJson = async (path, value) => {
  const absolute = resolve(root, path);
  await mkdir(dirname(absolute), { recursive: true });
  await writeFile(absolute, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
};
const state = await readJson('project-state.json');
const artifact = id => state.artifacts.find(item => item.id === id && item.status === 'locked');
const story = artifact('story-plan-v15');
const capability = artifact('capability-story-plan-v15-v10');
if (!story || !capability) throw new Error('locked v15 story plan and capability manifest are required');

const legacy = await readJson('narrations/shot-narration-segment-001-v3.json');
const shot = structuredClone(legacy.shots[0]);
shot.shotId = 'segment-001:continuous_take';
shot.physicalActions = [
  '0—4.5秒儿媳已站在画面左侧床边并看向画面右侧婆婆，短促指向婆婆说出离婚，句末收手坐到床沿；婆婆开场已站在床边右侧，听到离婚后看向儿媳并回应',
  '4.5—8.3秒婆婆保持画面右侧朝坐着的儿媳劝和，儿媳坐在床沿抬眼听；整句说完后婆婆才把头和视线转向镜头里的儿子',
  '8.3—10秒婆婆直视镜头说儿媳又生气，儿媳听见后从床沿前倾起身，约10秒站稳并把视线转向镜头里的丈夫',
  '10—14秒儿媳保持画面左侧直视镜头要求丈夫评理，提到婆婆时单手向右侧示意；婆婆保持画面右侧闭嘴看镜头等待儿子回应'
];
shot.cameraMove = '丈夫/儿子主观摄影机从卧室门口沿床边通道连续向前靠近，抵达婆媳面前后站定为双人腰上中景；全程同一侧、不硬切、不反打、不跨轴、不重置机位。';
shot.lightSources = [
  '画面左后方窗边日光作为柔和主光，照亮婆媳面部与服装',
  '画面右后方床头灯和室内环境光保留床、床头柜与木门层次'
];
shot.emotionThroughAction = '儿媳说完离婚后收手坐下，听见婆婆把原因归为生气后前倾起身并直视丈夫；婆婆先面向儿媳劝和，劝不动才转头看镜头里的儿子。';
shot.realismPlan = {
  focusedCharacter: 'daughter',
  motivatedAction: '儿媳先向婆婆说出离婚并坐下，听见婆婆转向儿子说她又生气后立即前倾起身，转而向镜头里的丈夫要求评理',
  physicalEndpoint: '儿媳在画面左侧站稳并看向镜头，婆婆在画面右侧看镜头等待儿子回应',
  naturalVariation: '儿媳起身先前倾再站直，提到婆婆时只做一次单手示意；婆婆转头晚于劝和整句结束，双方动作不同时完成',
  persistentMicroMotions: [
    { characterId: 'mother_in_law', action: '儿媳说话时婆婆保持呼吸、轻眨眼并把身体重心停在右脚，不抢先点头或同步手势' }
  ],
  forbiddenGenericActions: ['无动机挥手', '呆滞凝视', '标准笑容', '机械重复']
};
shot.interactionPlan = {
  participants: ['daughter', 'mother_in_law'],
  focusedCharacter: 'daughter',
  partnerCharacter: 'mother_in_law',
  trigger: '婆婆对儿媳劝和失败后转向镜头里的儿子，说儿媳又生气了',
  gazeTarget: '先看mother_in_law的脸，随后看镜头中心的丈夫',
  eyeLineAction: '儿媳说离婚时看婆婆；听到“又生气”后起身并把视线转到镜头中心，之后持续盯着丈夫',
  partnerReaction: '婆婆先看儿媳坐下并完整劝和，约8.3秒才转头看镜头；儿媳质问时婆婆闭嘴等儿子回应',
  axisConstraint: '儿媳始终画左、婆婆始终画右，摄影机沿门口到床边的同一侧路径靠近，不交换左右、不跨轴',
  endState: '儿媳画左站立、婆婆画右站立，两人都看镜头里的丈夫并等待回答'
};
shot.spatialContract = {
  firstFramePolicy: 'all_required_visible',
  requiredSubjects: ['daughter', 'mother_in_law'],
  cameraSide: '丈夫/儿子主观机位从卧室门外沿床边通道靠近，保持婆媳轴线同一侧',
  shotMode: 'single_continuous_take',
  subjects: [
    {
      subjectId: 'daughter', screenPosition: '画面左侧', worldPosition: '床沿旁，坐下与起身都不离开床边',
      depthLayer: 'midground', bodyFacing: '开场朝婆婆，起身后朝镜头里的丈夫',
      gazeTarget: '先看mother_in_law，约9至10秒转看镜头中心的丈夫', movementDirection: '站立说离婚后坐下，再从床沿前倾起身', landmarkAnchor: 'bed-edge-left'
    },
    {
      subjectId: 'mother_in_law', screenPosition: '画面右侧', worldPosition: '开场已在床边右侧，全段不从门口入场',
      depthLayer: 'midground', bodyFacing: '先朝儿媳，约8.3秒转向镜头里的儿子',
      gazeTarget: '先看daughter，劝和后看镜头中心的儿子', movementDirection: '保持右侧站位，只做转头与轻微重心调整', landmarkAnchor: 'bedside-right'
    }
  ]
};

for (const character of shot.authorityAdaptation.characters) {
  if (character.characterId === 'daughter') {
    character.selectedMasterCues[0].triggerInShot = '婆婆先对坐下的儿媳劝和，随后转向镜头里的儿子说她又生气';
    character.selectedMasterCues[0].cameraVisibleAction = '儿媳先向婆婆说离婚并坐下，听到“又生气”后前倾起身，转看镜头要求丈夫评理';
    character.activeStillness = '坐在床沿听婆婆劝和时保持呼吸，双手不机械重复挥动';
    character.gazeTarget = '先看婆婆脸，约9至10秒转看镜头中心的丈夫';
    character.breathVoice = '离婚句短促，起身评理时连贯说完长句';
    character.endCarry = '画面左侧站稳，持续看镜头等待丈夫回答';
  } else {
    character.selectedMasterCues[0].triggerInShot = '开场儿媳已在床边对她说出离婚';
    character.selectedMasterCues[0].cameraVisibleAction = '婆婆留在画面右侧先看儿媳回应和劝和，约8.3秒转头看镜头里的儿子';
    character.activeStillness = '听儿媳说话时保持呼吸和轻微重心调整，不做同步表情';
    character.gazeTarget = '先看儿媳脸，约8.3秒转看镜头中心的儿子';
    character.breathVoice = '短问句后完整说完劝和台词，再转头向儿子埋怨';
    character.endCarry = '画面右侧保持站立并看镜头等待儿子回应';
  }
}
shot.authorityAdaptation.sceneGeometry.visibleGeometry = '门框前景、床边中景、画面左侧儿媳和右侧婆婆同时可读；两人开场均已在床边，只有摄影机从门口沿床边通道靠近。';
shot.authorityAdaptation.audioStrategy = { strategy: 'native_generate', generateAudio: true };

shot.performancePlan = {
  ...shot.performancePlan,
  obstacle: '婆婆先把冲突理解成儿媳又在生气，并转向儿子找解释',
  tactic: '先对婆婆说出离婚并坐下，听到被归为生气后立即起身转向丈夫要求评理',
  beatPlan: [
    { tactic: '把冲突说具体', visibleChange: '儿媳看婆婆说出离婚，句末收手坐到床沿' },
    { tactic: '转向丈夫要求裁决', visibleChange: '儿媳听到“又生气”后前倾起身，站稳后直视镜头完成评理长句' }
  ],
  performanceArc: {
    protectiveStrategy: '先把不满直接说给婆婆听，并用坐下暂时压住继续争辩的冲动',
    fractureTrigger: '婆婆转向丈夫说“你看看你媳妇又生气了”',
    exposedState: '儿媳眉间收紧，身体从床沿前倾，视线从婆婆移向镜头',
    chosenAction: '儿媳起身直视丈夫要求评理，并用一次单手示意婆婆',
    externalFeedback: '婆婆闭嘴保持画面右侧并看镜头等待儿子回应',
    recoveryState: '儿媳说完后仍站在画面左侧盯着丈夫，呼吸未恢复平静'
  },
  trigger: '儿媳面对床边右侧婆婆说出要和她儿子离婚',
  dialoguePerformance: [
    {
      speaker: 'daughter', respondingCharacter: 'mother_in_law', lineText: '我要和你儿子离婚',
      triggerCue: '儿媳已站在床边左侧并看向婆婆', stressPhrase: '离婚',
      preSpeechState: '儿媳上身转向婆婆，单手抬起准备短促示意', visibleResponse: '婆婆看向儿媳并短促回应，儿媳句末收手坐下',
      voiceBreathPause: '一口气说完，重音落在离婚，句末留出婆婆回应空间', postSpeechState: '儿媳身体坐到床沿，视线保持看婆婆'
    },
    {
      speaker: 'mother_in_law', respondingCharacter: 'daughter', lineText: '你看看你媳妇又生气了',
      triggerCue: '婆婆对儿媳的劝和整句说完仍未得到接受', stressPhrase: '又生气了',
      preSpeechState: '婆婆身体站在画面右侧，头部转向坐着的儿媳', visibleResponse: '儿媳听到后从床沿前倾起身并把视线转向镜头',
      voiceBreathPause: '劝和句结束后换气再转头向儿子说，儿媳在她未说完时开始起身', postSpeechState: '婆婆看镜头，儿媳约10秒站稳'
    },
    {
      speaker: 'daughter', respondingCharacter: 'mother_in_law', lineText: '来你来评评理，这是咱俩结婚还是你跟你妈结婚呢',
      triggerCue: '儿媳听到婆婆把她的诉求归为又生气', stressPhrase: '咱俩结婚还是你跟你妈结婚',
      preSpeechState: '儿媳从床沿前倾起身，视线正移向镜头中心', visibleResponse: '婆婆闭嘴看镜头等待儿子回应，不与儿媳同步点头',
      voiceBreathPause: '起身时说来你来评评理，站稳后连续完成长句，句末留回答空间', postSpeechState: '儿媳画左站立、婆婆画右站立，两人看镜头'
    }
  ],
  prohibitedEarlyReactions: [
    { respondingCharacter: 'mother_in_law', reaction: '在儿媳说完离婚前不抢先说话或转看镜头', stressPhrase: '离婚', untilCue: 'daughter说完离婚' },
    { respondingCharacter: 'daughter', reaction: '在婆婆说到又生气前保持坐姿，不提前起身看镜头', stressPhrase: '又生气了', untilCue: 'mother_in_law说到又生气了' },
    { respondingCharacter: 'mother_in_law', reaction: '在儿媳说出对比重音前嘴唇保持闭合，双手保持垂下，不提前点头或同步抬手', stressPhrase: '咱俩结婚还是你跟你妈结婚', untilCue: 'daughter说出咱俩结婚还是你跟你妈结婚' }
  ],
  startBehavior: '儿媳画左站在床边看婆婆，婆婆画右已站在床边看儿媳',
  primaryAction: '儿媳说离婚后身体坐下，听到婆婆说又生气时身体前倾起身并把视线转向丈夫要求评理',
  supportingCues: ['婆婆整句劝和后才转镜头，并在儿媳质问时闭嘴等待', '儿媳起身先前倾再站直'],
  voiceBreath: '婆婆短问、完整劝和、转向儿子埋怨；儿媳离婚句短促，评理长句连续并在句末留停顿',
  endBehavior: '儿媳画左站立、婆婆画右站立，两人直视镜头里的丈夫等待回答',
  continuityCarry: ['人物身份、服装、床边左右站位和丈夫POV保持不变', '本段不出现任何产品'],
  backgroundCharacters: [{ characterTag: 'mother_in_law', persistentMicroMotion: '儿媳说话时保持呼吸和轻眨眼，身体重心留在画面右侧，不抢先做同步手势' }]
};

const narration = {
  id: 'shot-narration-segment-001-v10',
  segmentId: 'segment-001',
  sourceSegmentId: 'segment-001',
  revision: 10,
  status: 'draft',
  supersedesArtifactId: 'shot-narration-segment-001-v9',
  storyPlanId: story.id,
  storyPlanSha256: story.sha256,
  capabilityManifestId: capability.id,
  capabilityManifestSha256: capability.sha256,
  shots: [shot]
};
await writeJson('narrations/shot-narration-segment-001-v10.json', narration);
await writeJson('planning/registration/shot-narration-segment-001-v10.json', {
  id: narration.id, type: 'shot_narration', revision: narration.revision, status: 'draft',
  path: 'narrations/shot-narration-segment-001-v10.json', segmentId: narration.segmentId,
  supersedesArtifactId: narration.supersedesArtifactId
});
console.log(JSON.stringify({ narration: 'narrations/shot-narration-segment-001-v10.json' }, null, 2));
