import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const path = resolve(root, 'projects/us-woman-qidang-depth-remake-001/planning/story-plan-input.json');
const p = JSON.parse(await readFile(path, 'utf8'));

p.id = 'story-plan-v3';
p.creativeBriefId = 'creative-brief-v5';
p.finalExecutionDecision = {
  segmentationStrategy: 'hybrid',
  segmentationRationale: '锁定0–20秒与20–39.985秒两个豆包工作台Seedance 2.5普通生成单元。19.9/20.0/20.1秒逐帧证据显示人物处于靠近镜头的侧前三分之二身位，手臂自然下垂、视线回到镜头，构图和产品轮廓几乎不变，是比旧15/30秒动作中切口更稳定的低运动交接窗口。',
  assetExecutionMode: 'parallel',
  videoExecutionMode: 'sequential',
  parallelPlan: [
    '人物角色图、干净场景图与6张实拍产品六视图在各自事实边界内并行复验或返工',
    '原片先清理促销贴片与角标，再按0–20秒、20–39.985秒派生动作参考；深度视频按同一边界重新制作和复验，但每段生成时只选一个视频控制源，避免超出输入时长与污染产品身份',
    '两段原音频按同一边界只做容器/编码兼容转换，不改内容、语速或时长；两个视频单元顺序生成，第二段以用户接受的第一段真实尾帧作为瞬时状态交接'
  ],
  assetScopeBasis: '从完整39.985秒的10个动作相位、20秒低运动稳定交接、人物身份、产品真实结构、场景几何、原片动作参考、深度交付和原音频时钟反推最小资产；不制作分镜宫格、假模、表情板、色板或无关道具。'
};

p.directorPlan.projectType = 'faithful_remake';
p.directorPlan.transformMode = 'faithful_remake';
p.directorPlan.controlMode = 'standard';
p.directorPlan.fidelityTarget = 'faithful';
p.directorPlan.directorialVoice = '克制、生活化、可核验；固定手机镜头像一位被信任的朋友。两段都以产品真实结构为最高画面权威，不用夸张表演掩盖结构错误。';
p.directorPlan.visualStrategy = '严格继承原片9:16固定手机机位、人物尺度、构图和粉橘卧室空间；当前段原片只控制动作、机位、构图和时序，人物角色图控制身份与服装，产品六视图控制全部产品结构。豆包工作台Seedance 2.5由用户自行上传和生成。';
p.directorPlan.rhythmStrategy = '完整原音频是绝对时钟；0–20秒与20–39.985秒连续覆盖原片。20秒落在低运动侧前三分之二身位，第二段从同一人物距离、身体朝向、视线和产品穿着轮廓继续。';

p.script.scenes[0].beats = [
  '0–3.75秒：举高产品并启动转身，建立实物演示承诺',
  '3.75–8.75秒：把原片背向穿戴节奏迁移到真实肩带与背部结构',
  '8.75–13秒：价格话术只提供时间窗，人物同步完成真实前扣以证明可穿戴性',
  '13–18.5秒：靠近镜头，连续展示杯面、下围和真实肩带',
  '18.5–20秒：转到靠近镜头的侧前三分之二身位，手臂自然下垂并看回镜头，在低运动姿态结束第一段',
  '20–25.5秒：从同一侧前三分之二身位继续转背，展示真实肩带、背部覆盖和后部结构',
  '25.5–30秒：从背部回转并靠近镜头，开始轻拉真实上杯',
  '30–33秒：延续上杯轻拉，保持产品结构与材料形变可信',
  '33–36秒：用侧面动作展示真实侧翼和下围',
  '36–39.985秒：回正、链接指引并完成自然收尾'
];

p.videoSegments = [
  {
    segmentId: 'segment-001', startSec: 0, endSec: 20, sceneIds: ['scene-bedroom-001'],
    storyBeat: '举高、背向穿戴、完成真实前扣、展示杯面与肩带，并落在靠近镜头的低运动侧前三分之二身位。',
    splitReason: '用户要求完整原片分两段；19.9/20.0/20.1秒源帧显示人物侧前三分之二身位、下垂手臂、镜头视线和产品轮廓几乎不变，适合作为稳定交接窗口。',
    continuityStrategy: 'canonical_open'
  },
  {
    segmentId: 'segment-002', startSec: 20, endSec: 39.985, sceneIds: ['scene-bedroom-001'],
    storyBeat: '从20秒同一侧前三分之二身位继续转背展示，再完成回转、上杯与侧翼轻拉、链接指引和原片结尾。',
    splitReason: '承接20秒低运动稳定姿态并覆盖剩余19.985秒；第二段只允许第一段真实尾帧控制瞬时姿态与摄影阶段，人物、产品和场景身份仍服从canonical资产。',
    continuityStrategy: 'continuous_proxy_handoff'
  }
];

const shots = p.shotPlanning.shots;
const oldBack = shots.find(x => x.shotId === 'SH05_REAL_BACK_SHOW');
const firstBack = structuredClone(oldBack);
firstBack.shotId = 'SH05A_SIDE_STABLE_20';
firstBack.segmentId = 'segment-001';
firstBack.startSec = 18.5;
firstBack.endSec = 20;
firstBack.durationSec = 1.5;
firstBack.purpose = '让第一段在20秒低运动侧前三分之二身位稳定结束';
firstBack.subjectAction = '人物从近景杯面与肩带展示转到靠近镜头的侧前三分之二身位，近侧手臂自然下垂，视线回到镜头；真实产品保持已穿着和闭合，20秒前不提前完成后续背部抬臂展示。';
firstBack.startState = '近景完成杯面与肩带指向，身体开始向侧面转动';
firstBack.endState = '靠近镜头的侧前三分之二身位；近侧手臂自然下垂；视线看向镜头；产品已穿着闭合且轮廓稳定';
firstBack.blocking = '固定机位不动；人物只完成到源片20秒的侧前三分之二身位，人物距离、肩线、视线和下垂手臂形成可继承的低运动末态。';

const secondBack = structuredClone(oldBack);
secondBack.shotId = 'SH05B_BACK_SHOW_FROM_20';
secondBack.segmentId = 'segment-002';
secondBack.startSec = 20;
secondBack.endSec = 25.5;
secondBack.durationSec = 5.5;
secondBack.purpose = '从20秒稳定姿态继续完成真实背部结构展示';
secondBack.subjectAction = '人物从20秒同一侧前三分之二身位、同一人物距离和同一下垂手臂继续转背，展示用户产品真实肩带、背部交叉/覆盖与后部结构；抬臂和指向节奏继承原片，手部只落在实拍存在的部位。';
secondBack.startState = firstBack.endState;
secondBack.endState = '背部真实结构展示完成，人物开始向侧前方回转';
secondBack.blocking = '开镜不得重置站姿；先保持20秒侧前三分之二身位与镜头视线，再顺着原片动作继续转背和抬臂。固定机位、轴线和人物近景尺度不变。';

const rebuilt = [];
for (const shot of shots) {
  if (shot.shotId === 'SH05_REAL_BACK_SHOW') {
    rebuilt.push(firstBack, secondBack);
    continue;
  }
  const next = structuredClone(shot);
  next.segmentId = next.startSec < 20 ? 'segment-001' : 'segment-002';
  next.purpose = next.purpose.replace('让15秒边界落在可精确继承的', '完成').replace('延续15秒手位并', '').replace('让30秒边界落在上杯拉扯中间态', '开始上杯轻拉').replace('延续30秒手位完成', '继续完成');
  next.subjectAction = next.subjectAction.replace('并在15秒边界保持连续抚触运动', '并连续抚触真实杯面和下围').replace('从15秒的同一近景手位继续', '继续').replace('；30秒边界保持抓握、肘部弯曲和连续拉扯相位', '').replace('从30秒同一近景、同一手位继续', '继续');
  rebuilt.push(next);
}
p.shotPlanning.shots = rebuilt;

p.assetPlan = [
  { assetType: 'character_board', decision: 'required', reason: '锁定图一身份、约38岁年龄、真实毛孔/轻微雀斑/面部绒毛、正常曝光和非冲突服饰；两段复用同一当前SHA。' },
  { assetType: 'scene_multiview', decision: 'required', reason: '锁定粉橘卧室相对位置、透视和光向，必须去除人物、产品、Y角标、贴片和文字。' },
  { assetType: 'product_reference', decision: 'required', reason: '6张实拍确定性合成产品六视图，是颜色、轮廓、杯面、肩带、侧翼、背部和真实扣合关系的最高权威。' },
  { assetType: 'depth_video_reference', decision: 'required', reason: '按原始交付要求制作0–20秒与20–39.985秒两段无音频深度视频；必须先清除促销贴片假深度并通过时序稳定审核。每段Seedance生成只选一个视频控制源，不把原片和深度同时上传造成时长超限。' },
  { assetType: 'timing_audio_reference', decision: 'required', reason: '按0–20秒与20–39.985秒切分原音频，只做WAV/MP3兼容转换，不改内容、语速和时长；最终原音频仍是唯一声音权威。' },
  { assetType: 'character_product_state', decision: 'conditional', reason: '第二段生成时使用用户接受的第一段真实尾帧，只控制20秒瞬时姿态、手位、视线、人物距离和摄影阶段；不得覆盖人物、产品、服装和场景canonical身份。' },
  { assetType: 'storyboard', decision: 'skipped', reason: '原片分段视频与深度视频直接控制动作和机位，不额外生产分镜宫格。' },
  { assetType: 'mannequin_grid', decision: 'skipped', reason: '用户未选择白模或建模控制，避免扩张无用资产。' },
  { assetType: 'expression_board', decision: 'skipped', reason: '表演克制且原片时序明确，人物角色图与原片动作参考足够。' },
  { assetType: 'color_board', decision: 'skipped', reason: '人物、产品和场景各有独立当前权威。' }
];
p.assetScope = {
  excludedArtifactIds: ['product-ai-nonauthoritative', 'character-board-v1', 'scene-bedroom-multiview-v1', 'timing-audio-segment-001-v1', 'timing-audio-segment-002-v1', 'timing-audio-segment-003-v1'],
  requiredBeforeGate3: [
    '一张在当前direction revision下复验并锁定的人物角色图',
    '一张无人物、产品、贴片、文字和Y角标的干净场景参考',
    '一张由6张实拍确定性合并且复验通过的产品六视图',
    '0–20秒与20–39.985秒两段清理贴片的原片动作参考',
    '0–20秒与20–39.985秒两段无假平面、时序稳定的深度视频交付资产',
    '0–20秒与20–39.985秒两段原音频WAV或MP3兼容文件及完整原音频权威'
  ]
};

p.sourceFactContract.visualEvidence = [
  ...p.sourceFactContract.visualEvidence.filter(x => !x.includes('15秒边界') && !x.includes('30秒边界')),
  '19.9–20.1秒人物处于靠近镜头的侧前三分之二身位，近侧手臂自然下垂，视线回到镜头，构图和产品轮廓几乎不变'
];
p.sourceFactContract.uncertainties = p.sourceFactContract.uncertainties.filter(x => !x.includes('15秒边界') && !x.includes('30秒边界'));
p.sourceFactContract.uncertainties.push('20秒虽是低运动稳定窗口，第二段仍需继承侧前三分之二身位、人物近景尺度、下垂手臂、镜头视线和已穿着产品轮廓，不能重置为正面站立');

await writeFile(path, `${JSON.stringify(p, null, 2)}\n`);
console.log(path);
