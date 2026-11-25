import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve('projects/guofeng-tummy-seamless-original-91s-20260924');
const input = JSON.parse(await readFile(resolve(root, 'inputs/segment-001-contract-v3.json'), 'utf8'));
input.id = 'segment-001-contract-v4';
input.revision = 4;
input.supersedesArtifactId = 'segment-001-contract-v3';
input.immutableConstraints = [
  '本段是91秒一镜到底的0—13.9秒开场技术分块，只生成一个连续视频节点；不得把4.5秒、8.5秒构图节拍拆成独立节点或硬切。',
  '开场儿媳已在床边，红裙婆婆由卧室门口进入并因离婚控诉停步；摄影机从门外纵深全景连续靠近婆婆胸上中景，再由婆婆的视线与说话动作平滑回到婆媳双人半身。',
  '三组非产品对白保持锁定文本与顺序：儿媳“我要和你儿子离婚”；婆婆“闹啥呢又”“不是这孩子，俩孩子都这么大了，干啥呢”“你看看你媳妇又生气了”；儿媳“来你来评评理，这是咱俩结婚还是你跟你妈结婚呢”。',
  '本段不得出现内裤、包装、产品文案、腰腹功效展示或原遮瑕产品；国风收腹无痕内裤首次出现仍锁在40.75秒。',
  '婆婆保持红色无袖略贴合裙、黑腰带、盘发、项链和耳饰；儿媳保持浅蓝泡泡袖与米色镂空背心。',
  '卧室门口、床边、床头柜和婆媳180度对话轴固定；床沿与床头柜持续作为同一空间锚点，摄影机不跳轴、不瞬移、不重置机位。',
  '节点时长设置14秒，成片确定性裁去末尾0.1秒得到13.9秒；尾部保留自然呼吸、人物动作和摄影机运动趋势，供segment-002尾窗接力。',
  '节点启用模型原生中文对白和同一卧室环境声；当前节点验收原生音频为本段权威，原片视频、原片帧、原片音频均不上传、不绑定。',
  '默认480p、9:16；助手只准备画布，未获当前节点完整提示词、媒体、模型、时长、画幅、分辨率读回后的明确单节点授权，不得提交付费生成。'
];
input.assetResponsibilities['segment-001-storyboard-v2'] = '历史Gate3构图证据，仅用于人工核对源节拍；当前一镜到底节点不得将其作为多镜切换、首帧或媒体绑定控制源。';
input.assetResponsibilities['segment-001-initial-blocking-v2'] = '开场人物位置、朝向、视线、距离和摄影机起点；必须与儿媳床边、红裙婆婆门口进入一致。';
input.assetResponsibilities['segment-001-dialogue-axis-v2'] = '婆媳180度轴线、左右位置、互相视线和门口至床边的连续摄影机地理。';
input.audioExecutionPlan.syncAuthority = '锁定0—13.9秒中文对白、两位人物声线职责与同一卧室声场；Seedance单节点原生生成连续对白，当前节点验收原生音频为本段权威，原片音频只作本地事实核对且不进入节点。';
input.audioExecutionPlan.rationale = '用户要求前半段非产品台词保持原片文本并要求全片一镜到底；因此一个14秒节点连续生成新人物对白与卧室声场，尾部保留音频句柄供下一段接力。';
input.executionControl = {
  version: 1,
  plannedShotCount: 1,
  generatedUnitShotCount: 1,
  executionUnitStrategy: 'single_take',
  requiresIndependentShotControl: false,
  platformCapability: {
    surface: 'LibTV Seedance 2.0 VIP current read-only model schema',
    profileId: 'star-video2',
    parameter: 'multi_shots',
    exposed: false,
    enabled: false,
    evidence: '2026-09-29 live schema: lens.maxCount=1, duration 4—15 seconds, no multi_shots. The segment therefore uses one uninterrupted 14-second generated shot; the three source rows are in-shot coverage beats only.'
  }
};
delete input.executionUnits;
input.completionEvidence = [
  '合同、story-plan-v14、capability-story-plan-v14-v10、source-facts-v4、rubric-v3、Gate3 canonical人物/服装/卧室/开场站位/轴线与现实权威ID/SHA校验。',
  '一个14秒一镜到底提示词通过叙事表演验证、媒体绑定编译、零上下文提示词审计和三路独立复核。',
  'LibTV一个节点写后读回完整提示词、绑定媒体、Seedance 2.0 VIP、14秒、9:16、480p、enableSound on。',
  '用户在画布自行点击生成后，对单条结果裁去末尾0.1秒并完成Gate5；通过后提取至少8帧/0.25秒尾窗，未生成前不得称成片完成。'
];

await writeFile(resolve(root, 'inputs/segment-001-contract-v4.json'), `${JSON.stringify(input, null, 2)}\n`);
console.log('inputs/segment-001-contract-v4.json');
