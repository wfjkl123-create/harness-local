#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const projectRoot = resolve('projects/68718556-复刻丰美斯开头');
const outputRoot = resolve(projectRoot, 'planning/source-storyboard-r11');
const sourceRoot = 'planning/source-storyboard-r10/source-panels';

function sha256(path) {
  return createHash('sha256').update(readFileSync(resolve(projectRoot, path))).digest('hex');
}

function binding(tag, artifactId, path, primaryRole, subjectSelector, transfer, ignore) {
  return { tag, artifactId, path, sha256: sha256(path), primaryRole, subjectSelector, transfer, ignore };
}

const faceBinding = () => binding(
  'Image1',
  'segment-001-face-reference-r3',
  'assets/segment-001/uploads/segment-001-face-reference-r3.png',
  '新主角的脸部轮廓、发型与成年女性身份依据',
  '单一年轻成年女性主角的头部与发型',
  ['脸部轮廓', '黑色长发', '成年女性身份'],
  ['九宫格排版', '表情差异', '服装', '背景', '文字', '水印']
);

const productBinding = () => binding(
  'Image2',
  'product-reference',
  'assets/project/uploads/product-reference.png',
  '内衣肩带、罩杯与下围边缘的黑白轮廓依据',
  '主角正常穿着的裸色内衣可见边缘',
  ['肩带轮廓', '下围轮廓', '罩杯比例', '正常穿着状态'],
  ['产品图片背景', '产品图文字', '产品图水印', '额外道具', '夸张身体比例']
);

function sourceBinding(tag, panel, role) {
  const path = `${sourceRoot}/${panel}`;
  return binding(
    tag,
    `source-${panel.slice(0, -4)}`,
    path,
    role,
    '主角、画笔标线、内衣交界线、羽毛球拍或座椅所在的动作区域',
    ['机位', '景别', '人物站位', '手部接触点', '画笔标线位置', '动作阶段', '硬切前后构图'],
    ['原片人物脸部', '原片服装', '原片产品外观', '原片背景纹理', '原片文字', '原片标识', '压缩噪声']
  );
}

const character = {
  characterId: 'lead-woman',
  tag: '主角',
  identityDefinition: '年轻成年中国女性，黑色自然长发，脸部轮廓来自已绑定的人脸参考；只出现一人。',
  wardrobe: '浅雾蓝运动拉链上衣与白色运动短裙，内衣仅作为正常穿着状态的交界线与下围验证对象。'
};

const standingScene = {
  sceneId: 'sunset-sports-court',
  geography: '晴朗傍晚户外运动场，主角面向镜头或斜向镜头站立；肩部和下围近景均保留右侧身体交界线。',
  lighting: '略微泛黄的傍晚阳光从人物右上方约二十七度照射，在发丝、头顶和右肩形成克制暖色轮廓光。',
  screenDirection: '主角的动作以画面左至右为主；回查镜必须回到与建立基准镜相同的身体侧与交界线。'
};

const seatedScene = {
  sceneId: 'sunset-court-bench',
  geography: '同一运动场场边座椅，主角坐在座椅上；下围短竖标、皮肤和座椅接触关系保持可读。',
  lighting: '略微泛黄的傍晚阳光从人物右上方约二十七度照射，发丝、头顶和右肩的暖色轮廓光保持一致。',
  screenDirection: '主角先在画面中部坐稳，再双臂前伸并后靠椅背，回坐后从同一侧开始回查。'
};

function panel(panelIndex, timeSec, shotId, purpose, subjectAction, shotContract, blocking, startState, endState, risks) {
  return {
    panelIndex, timeSec, shotId, purpose, subjectAction, shotContract, blocking, startState, endState,
    continuityAnchors: ['主角身份与黑色长发', '浅雾蓝上衣与白色短裙', '裸色内衣肩带与下围边缘', '右上方暖色轮廓光', '画笔标线与对应交界线'],
    risks
  };
}

const sheets = [
  {
    projectId: '复刻丰美斯开头', segmentId: 'source-cycle-01', assetId: 'source-cycle-01-storyboard-r11',
    purpose: '第一轮肩带偏移测试的完整黑白线稿故事板；先建立短黑标线，再完成站姿牵拉，最后回到同一肩带与皮肤交界线复查。',
    segmentDurationSec: 9.75, layout: { rows: 2, columns: 3 },
    inputBindings: [faceBinding(), productBinding(), sourceBinding('Image3', 'P01-2_25.jpg', '肩带基准线与近景构图依据'), sourceBinding('Image4', 'P02-5_2.jpg', '站姿牵拉动作与全身比例依据'), sourceBinding('Image5', 'P03-8_45.jpg', '肩带同位回查构图依据')],
    characters: [character], sceneContract: standingScene,
    actionScope: '只呈现肩带短黑标线、站姿摆臂与抬臂牵拉、同位回查；不进入下围贴片、羽毛球拍或坐姿测试。',
    prohibitedAdvance: '不得出现下围竖线、羽毛球拍、座椅、结论文字或第三轮动作。',
    panels: [
      panel(1, 0, 'S01', '建立第一轮肩带测试的可比较交界线', '主角掀开右侧领口，露出肩带上缘与皮肤交界。', '右肩近景，固定机位，交界线占画面中央。', '画笔从画外右侧靠近，肩带与皮肤完整可见。', '尚无画笔标线。', '画笔尖停在交界线上方。', ['肩带与皮肤交界不可缺失']),
      panel(2, 2.25, 'S01', '画出第一条可复查基准线', '画笔在肩带上缘与皮肤交界处落下一小段短黑标线。', '同一右肩近景，固定机位。', '画笔从右侧进入，短黑线贴近肩带上缘。', '画笔尖停在交界线上方。', '短黑标线、肩带上缘和皮肤同框。', ['画笔不得遮住标线']),
      panel(3, 3.2, 'S01', '固定基准状态', '画笔离开，主角保持肩部不动，让短黑标线清楚可见。', '同一近景，镜头不移动。', '画笔已离画，短黑标线位于交界线上。', '画笔仍在画面边缘。', '基准线可被之后的回查直接比较。', ['不得提前切到受力镜']),
      panel(4, 5.2, 'S02', '完成肩带牵拉压力', '主角站姿摆臂并抬臂，完成肩带的完整牵拉动作。', '中全景，固定机位，保留肩部与双臂。', '主角站在画面中央，双臂从身体两侧向上抬起。', '基准已建立。', '双臂抬起后身体回稳。', ['动作未完成前不得回查']),
      panel(5, 7.55, 'S02', '结束第一轮受力', '主角放下双臂并站稳，牵拉动作已经结束。', '中景，固定机位。', '主角仍在同一站位，双臂回落。', '双臂处于抬起或摆动中。', '动作停止，准备硬切回右肩。', ['不得把结论写在受力镜中']),
      panel(6, 9.75, 'S03', '回到同位检查肩带短线', '硬切回右肩近景，短黑标线与肩带上缘、皮肤交界仍清楚可比较。', '右肩近景，机位、景别与第一格一致。', '短黑标线居中，肩带与皮肤交界清晰。', '第一轮受力已经完整结束。', '第一轮只以同位可比较状态收束。', ['不得出现下围贴片或羽毛球拍'])
    ]
  },
  {
    projectId: '复刻丰美斯开头', segmentId: 'source-cycle-02', assetId: 'source-cycle-02-storyboard-r11',
    purpose: '第二轮下围上跑测试的完整黑白线稿故事板；先建立贴片旁竖线，再以挥拍、抬臂和转体完成压力，硬切回下围复查。',
    segmentDurationSec: 12.82, layout: { rows: 3, columns: 3 },
    inputBindings: [faceBinding(), productBinding(), sourceBinding('Image3', 'P04-11_25.jpg', '下围贴片竖线与近景构图依据'), sourceBinding('Image4', 'P06-16_45.jpg', '挥拍硬切后的站姿与镜头方向依据'), sourceBinding('Image5', 'P09-21_4.jpg', '下围同位回查构图依据')],
    characters: [character], sceneContract: standingScene,
    actionScope: '只呈现下围贴片与竖线、挥拍起势、挥拍抬臂转体的三次硬切续压，以及下围同位回查；不重复第一轮肩带测试，不进入坐姿测试。',
    prohibitedAdvance: '不得出现坐椅、第三轮下围短竖标、结论文字或未发生的最终回查。',
    panels: [
      panel(1, 0, 'S04', '进入第二轮下围测试', '主角掀起上衣，露出内衣下围边缘与皮肤。', '下围近景，固定机位。', '下围边缘水平横向可读，手从衣摆进入。', '没有贴片和竖线。', '下围与皮肤交界完整可见。', ['不得把肩带短线误移到下围']),
      panel(2, 1.5, 'S04', '放置白色贴片', '白色小贴片贴在下围下方皮肤上，成为竖线旁的参照。', '同一近景，固定机位。', '贴片靠近下围下缘，画笔从右侧进入。', '下围与皮肤交界完整可见。', '贴片、下围边缘与皮肤同框。', ['贴片位置必须贴近下围']),
      panel(3, 3.45, 'S04', '画出下围竖向基准线', '画笔沿白色贴片旁画出短竖黑线，黑线与下围边缘一起可读。', '同一近景，固定机位。', '贴片和竖线位于画面中部，下围边缘在其上方。', '贴片已放置，尚无竖线。', '贴片、竖线、下围和皮肤形成可比较关系。', ['画笔不得遮住竖线']),
      panel(4, 4.45, 'S05', '持拍起势', '主角放下衣摆，手持羽毛球拍进入挥拍起势。', '中全景，固定机位。', '主角站在画面中部，球拍位于画面右侧。', '下围基准已经建立。', '球拍完成起势。', ['不得提前回查下围']),
      panel(5, 6.45, 'S06', '第一次硬切继续挥拍压力', '硬切到新的挥拍构图，主角继续挥拍并抬臂。', '中全景，硬切后固定机位。', '人物朝向与球拍运动方向连贯。', '挥拍刚起势。', '挥拍动作仍在进行。', ['硬切不得改变人物与球拍方向']),
      panel(6, 7.42, 'S07', '第二次硬切继续转体压力', '再次硬切，主角持拍完成抬臂和转体。', '中景，硬切后固定机位。', '球拍保持在手中，躯干与肩部继续受力。', '挥拍动作尚未结束。', '转体进入压力峰值。', ['不得在动作未完成时显示结论']),
      panel(7, 8.33, 'S07', '完成第二轮压力峰值', '挥拍、抬臂和转体完成，主角回稳。', '中景，固定机位。', '球拍仍可见，双臂逐渐回落。', '转体进入压力峰值。', '身体回稳，允许硬切回下围。', ['球拍不得消失']),
      panel(8, 10.2, 'S08', '硬切回下围复查位置', '硬切回下围近景，白色贴片和竖线回到画面中央。', '下围近景，机位与建立竖线的近景一致。', '贴片、竖线、下围边缘和皮肤同框。', '第二轮压力已经完整结束。', '竖线与下围边缘可直接比较。', ['不得显示新的画笔动作']),
      panel(9, 12.82, 'S08', '第二轮以同位比较收束', '主角保持下围近景不动，贴片旁竖线未离开比较位置。', '下围近景，固定机位。', '竖线与下围边缘保持清楚。', '竖线与下围边缘可直接比较。', '第二轮结束，为坐姿测试留出切点。', ['不得出现座椅或第三轮动作'])
    ]
  },
  {
    projectId: '复刻丰美斯开头', segmentId: 'source-cycle-03', assetId: 'source-cycle-03-storyboard-r11',
    purpose: '第三轮坐姿卷边测试的完整黑白线稿故事板；呈现坐姿基准、前伸后靠压力和开始回查，严格止于三十一秒。',
    segmentDurationSec: 8.43, layout: { rows: 2, columns: 3 },
    inputBindings: [faceBinding(), productBinding(), sourceBinding('Image3', 'P10-23_45.jpg', '坐姿测试起点与下围位置依据'), sourceBinding('Image4', 'P11-27_15.jpg', '前伸后靠坐姿压力依据'), sourceBinding('Image5', 'P12-30_65.jpg', '三十一秒内回查开始构图依据')],
    characters: [character], sceneContract: seatedScene,
    actionScope: '只呈现主角在座椅上的下围短竖标、前伸后靠并回坐的压力动作，以及三十一秒内开始的同位回查。',
    prohibitedAdvance: '不得伪造三十一秒之后的第三轮完整复查结论，不得出现文字、箭头或额外人物。',
    panels: [
      panel(1, 0, 'S09', '建立坐姿下围检查起点', '主角坐在场边座椅上，露出下围与皮肤交界，准备第三轮测试。', '中近景，固定机位。', '座椅、躯干和下围关系同框。', '主角刚坐稳。', '下围边缘与坐姿关系清楚。', ['不得提前后靠']),
      panel(2, 1.1, 'S09', '固定第三轮基准位置', '下围附近的短竖标与皮肤、内衣下缘保持可读。', '下围中近景，固定机位。', '短竖标位于下围下方皮肤，座椅仍可辨认。', '主角刚坐稳。', '短竖标形成后续回查依据。', ['短竖标不得变成文字']),
      panel(3, 2.08, 'S10', '双臂前伸开始坐姿压力', '主角双臂向前伸出，躯干开始离开直立坐姿。', '中景，固定机位。', '人物在座椅中央，双臂向画面前方伸出。', '短竖标已建立。', '身体进入后靠前的受力阶段。', ['不得提前回查下围']),
      panel(4, 4.2, 'S10', '后靠椅背完成压力', '主角向后靠到椅背，完成坐姿卷边压力动作。', '中景，固定机位。', '座椅靠背承接躯干，双臂仍在前方或自然回收。', '身体进入后靠前的受力阶段。', '后靠动作结束。', ['座椅接触必须可见']),
      panel(5, 6.28, 'S10', '回坐并结束压力', '主角回到坐姿，身体稳定后停止动作。', '中景，固定机位。', '主角回到座椅中央，双臂放松。', '后靠动作结束。', '压力动作完整结束，允许进入回查。', ['不得在回坐前出现结论']),
      panel(6, 8.43, 'S11', '第三轮回查刚刚开始', '主角再次掀起上衣，开始观察下围下缘与短竖标的位置。', '下围近景，固定机位。', '下围、皮肤和短竖标进入可比较构图。', '坐姿压力已经结束。', '仅呈现回查开始，完整结论留在三十一秒裁切之外。', ['不得伪造完整回查结论'])
    ]
  }
];

const input = {
  id: 'fengmeisi-source-storyboard-template-r11',
  projectId: '复刻丰美斯开头',
  capabilityManifestId: 'capability-story-plan-action-proof-r8-v6',
  planScope: 'project_only',
  executionMode: 'parallel',
  maxConcurrency: 3,
  visualStyleContract: {
    id: 'fengmeisi-action-proof-line-storyboard-r11',
    version: 1,
    description: '干净的黑白线稿制作用故事板：人物、画笔、内衣交界线、贴片、球拍和座椅使用克制而清晰的墨线；不描边照片噪点，不复制原片外观。',
    locks: ['白色纸面与清晰黑色线条', '每一整板统一人物、服装、空间与右上方光向', '交界线、短黑标线、贴片、球拍和座椅只承担动作与物理证据', '画面不出现文字、编号、水印、标识或箭头']
  },
  characterBoards: [],
  storyboardSheets: sheets,
  storyboardRepairs: [],
  storyboardExecutionPanels: [],
  sceneMultiviews: [],
  storyProps: [],
  directorViewProxies: [],
  mannequinSequences: [],
  promptIrs: []
};

mkdirSync(outputRoot, { recursive: true });
const output = resolve(outputRoot, 'image-prompt-plan-input.json');
writeFileSync(output, `${JSON.stringify(input, null, 2)}\n`);
console.log(JSON.stringify({ output, sheetCount: sheets.length, panelCounts: sheets.map(sheet => sheet.panels.length), generatedImages: 0 }, null, 2));
