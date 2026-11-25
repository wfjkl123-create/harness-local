import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const projectRoot = resolve('projects/guofeng-tummy-seamless-original-91s-20260924');
const inputPath = resolve(projectRoot, 'planning/story-plans/story-plan-v13.json');
const outputPath = resolve(projectRoot, 'planning/story-plan-v14-input.json');
const plan = JSON.parse(await readFile(inputPath, 'utf8'));

delete plan.kind;
delete plan.status;
delete plan.creativeBriefSha256;
plan.id = 'story-plan-v14';
plan.supersedesArtifactId = 'story-plan-v13';

const contract = plan.finalExecutionDecision.wholeTakeContinuityContract;
contract.handoffMethod = 'accepted_tail_window_plus_marigold_normal_proxy_to_canonical_shared_boundary';
contract.normalEstimatorPolicy.selectedCandidate = {
  modelId: 'prs-eth/marigold-normals-v1-1',
  modelVersion: 'v1-1',
  codeRepository: 'https://github.com/prs-eth/Marigold',
  codeLicense: 'Apache-2.0',
  weightsLicense: 'CreativeML Open RAIL++-M',
  officialModelCard: 'https://huggingface.co/prs-eth/marigold-normals-v1-1',
  output: 'screen-space camera surface normals, 3D unit vectors',
  executionStatus: 'selected_for_runtime_preflight_not_yet_installed_or_executed',
  useCondition: '下载或运行前归档代码commit、模型revision、LICENSE、LICENSE-MODEL、权重SHA和依赖锁；确认本项目用途遵守RAIL++-M使用限制。若任一证据无法读回，当前候选自动FAIL，不得回退到DSINE。'
};
contract.motionStateContract = {
  sourceWindow: '上一块验收视频末尾至少8帧且覆盖不少于0.25秒；剔除模糊、闪烁或动作异常帧后仍须保留连续4帧以上。',
  extractedState: ['camera translation and rotation trend', 'subject centroid velocity', 'head and gaze trend', 'hand and product trajectory', 'cloth motion direction', 'focus and exposure trend'],
  evidence: ['ordered RGB frame SHA list', 'timestamps', 'frame-to-frame optical-flow or tracked landmark vectors', 'human-readable motion-state summary'],
  nextChunkRule: '下一块首帧重建使用最后稳定帧的RGB+法线；提示词和首帧状态同时绑定尾窗运动向量，首0.25秒延续相同运动方向和速度，不允许从静止重新启动。'
};
contract.sharedBoundaryContract = {
  boundaryFrame: '高清重建首帧同时作为上一块交付尾态的规范共享边界和下一块输入首帧；禁止让低清尾帧与高清首帧直接相邻。',
  visualHandle: '每侧保留4—8帧句柄，做运动补偿对齐；仅在同一运动轨迹内使用最短必要的确定性融合，禁止产生双影或改变动作时序。',
  acceptanceThresholds: [
    '运动补偿后共享边界相邻帧SSIM >= 0.98',
    '平均亮度差 <= 3/255且无大面积RGB 0或255 clipping',
    '人物关键点、手和产品轮廓位移 <= 画面短边的1.5%',
    '200%放大检查无脸、手、产品、服装纹理或背景结构跳变',
    '正常速度回放和逐帧回放均无可见清晰度跳变、鬼影、停顿或反向运动'
  ],
  failRule: '任一阈值失败则退回重建共享边界或重做下一块，禁止用长交叉淡化掩盖身份、几何或动作错误。'
};
contract.audioContinuityContract = {
  masterReference: 'Gate3前锁定91秒对白时码、两位人物声线与同一卧室room-tone参考；每个视频节点仍启用生成音频，当前节点验收通过的原生音频是该节点权威。',
  boundaryHandles: '每个技术块两侧保留不少于160毫秒音频句柄；对白尽量不在音节中心分块，无法避开时保留完整音素和呼吸。',
  deterministicJoin: '按共同room tone与声场做短等功率拼接，只修正边界响度和底噪连续性，不重排台词、不变速、不替换已验收表演。',
  acceptance: ['同一人物音色、方言和距离感连续', '边界响度差 <= 1.5 dB', 'room tone与混响尾连续', '无重复音节、吞字、爆音、静音洞或转场音效'],
  authorityRule: '当前分块原生音频优先；全片参考只约束声线、台词时码和声场，不覆盖已验收的当前分块表演。'
};

contract.transitionPipeline = [
  '上一技术分块先通过Gate 5，提取末尾至少8帧/0.25秒的稳定RGB尾窗、时间戳和运动状态；单帧不能承担动态接力。',
  '对最后稳定帧做高清重建、曝光检查、发丝/面部/服装/产品细节检查，并清除字幕、水印和生成标记。',
  '使用锁定的Marigold Normals v1-1候选，经代码、权重、许可和SHA运行前读回后派生同尺寸表面法线；法线只负责轮廓、遮挡、姿态和衣物褶皱方向。',
  '以尾窗RGB锁定构图、机位、透视、站位、姿态、表情、光线和运动趋势；以最后稳定帧法线锁定局部几何；以canonical人物、产品、服装和场景资产重建清晰真人共享边界帧。',
  '共享边界帧须拥有独立SHA；完成脸、手、服装、产品结构、场景、噪点、模糊与伪影污染审查，并验证SSIM、亮度、关键点和200%局部阈值。',
  '下一技术分块从共享边界继续同一摄影机位置、朝向、速度、人物动作相位、视线、手势、产品状态、光线和音频；两侧保留视听句柄，确定性接缝通过后才能锁定。'
];

function upsertAsset(assetType, decision, reason) {
  const existing = plan.assetPlan.find(item => item.assetType === assetType);
  if (existing) Object.assign(existing, { decision, reason });
  else plan.assetPlan.push({ assetType, decision, reason });
}
upsertAsset('dialogue_audio_reference', 'required', '锁定两位人物声线、方言、91秒对白时码和跨技术块的接话关系；视频节点保持生成音频开启，参考不覆盖当前节点验收原声。');
upsertAsset('timing_audio_reference', 'required', '锁定同一卧室room tone、边界160毫秒音频句柄和对白音素/呼吸接续，供最终确定性声轨拼接验收。');

plan.assetScope.requiredBeforeGate3.push('91秒dialogue_audio_reference与timing_audio_reference，锁定两位人物声线、对白时码、同一卧室room tone和跨块音频句柄。');
plan.assetScope.dynamicHandoffPolicy.requiredFieldsPerInstance.push(
  'acceptedTailWindowFrameListTimestampsAndSha256',
  'cameraAndActorMotionStateEvidence',
  'sharedBoundaryVisualThresholdReport',
  'audioHandlesAndJoinAudit'
);
plan.assetScope.dynamicHandoffPolicy.gateRule = '任一字段缺失、Marigold代码/权重/许可/SHA不可读回、运动状态缺失、视听阈值FAIL、污染审查FAIL或共享边界未锁定，下一段不得进入Gate4。';
plan.assetScope.dynamicHandoffPolicy.instances = plan.assetScope.dynamicHandoffPolicy.instances.map(instance => ({
  ...instance,
  motionWindowStatus: 'deferred_until_previous_segment_gate5',
  sharedBoundaryStatus: 'deferred_until_previous_segment_gate5',
  audioHandleStatus: 'deferred_until_previous_segment_gate5'
}));

await writeFile(outputPath, `${JSON.stringify(plan, null, 2)}\n`);
console.log(outputPath);
