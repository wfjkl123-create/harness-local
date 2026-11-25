import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const projectRoot = resolve('projects/guofeng-tummy-seamless-original-91s-20260924');
const inputPath = resolve(projectRoot, 'planning/story-plans/story-plan-v12.json');
const outputPath = resolve(projectRoot, 'planning/story-plan-v13-input.json');
const plan = JSON.parse(await readFile(inputPath, 'utf8'));

delete plan.kind;
delete plan.status;
delete plan.creativeBriefSha256;
plan.id = 'story-plan-v13';
plan.supersedesArtifactId = 'story-plan-v12';

const take = plan.shotPlanning.continuousTakePlan;
take.blocking = '儿媳开场已在床边，红裙婆婆由卧室门口进入并在离婚控诉后停步；随后婆婆靠近床边与儿媳保持同一对话轴，再起身松开黑腰带并转向床头柜取出另一条同款产品。两人始终处在同一卧室地理中，前后景、左右位置、视线和手中产品状态连续；儿子只在对白中被提及，不出镜。';
take.cameraPath = '一条连续9:16生活化摄影机路径：开场从门外纵深看向床边，儿媳已在床边，摄影机随由门口进入的红裙婆婆靠近；随后沿床边对话轴小幅跟移和环绕，由说话者视线引导到反应近景，再随松腰带动作下压到腰腹，跟随手臂侧移至床头柜，随举起产品推近，沿下落的手弧移至红裙腰腹和裙侧证明区，再平滑抬升回双人关系景；全程不硬切、不瞬移、不重置机位。';

function rewriteCoverageLanguage(value) {
  if (typeof value === 'string') {
    return value
      .replaceAll('镜头切出', '摄影机不停机地继续')
      .replaceAll('下一镜开始', '下一构图节拍开始')
      .replaceAll('下一镜', '下一构图节拍')
      .replaceAll('本镜', '本构图节拍')
      .replaceAll('切点前', '时点前')
      .replaceAll('首露切点', '首次清晰入画时点');
  }
  if (Array.isArray(value)) return value.map(rewriteCoverageLanguage);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, rewriteCoverageLanguage(item)]));
  }
  return value;
}
take.coverageBeats = rewriteCoverageLanguage(take.coverageBeats);

const sh10 = take.coverageBeats.find(beat => beat.shotId === 'S01_SH10');
sh10.endState = '婆婆的手仍在柜边遮挡位置；摄影机不停机地承接她抬起第二条同款展示样品，产品到40.75秒才首次清晰入画。';
sh10.continuityAnchors = sh10.continuityAnchors.map(item => item
  .replace('下一构图节拍40.75秒才首次入画', '同一连续运镜到40.75秒才首次入画'));
sh10.directorIntent.audienceAttention = '先看婆婆伸手到柜边遮挡处，再看她不停顿地抬起样品；产品到40.75秒才首次清晰入画。';
sh10.directorIntent.intentCarriers = sh10.directorIntent.intentCarriers.map(carrier => carrier.channel === 'performance'
  ? { ...carrier, instruction: '婆婆伸手经过柜边遮挡区后不停顿地抬起样品，40.75秒前产品外观始终不可辨识。' }
  : carrier);

const depth = plan.assetPlan.find(item => item.assetType === 'depth_video_reference');
depth.reason = '原视频不上传；全片以锁定连续调度、camera_blocking、dialogue_axis_board和逐交接的RGB+商用法线代理首帧控制。';

plan.assetScope.requiredBeforeGate3 = [
  '两名可见人物的当前项目身份图，以及婆婆红裙黑腰带和儿媳服装权威。',
  '卧室门口、床边、床头柜场景锚点与全片camera_blocking，明确婆婆由门口进入、儿媳开场在床边。',
  '婆媳dialogue_axis_board，锁定180度轴线、左右位置和互相视线。',
  '用户产品图及两条同款的物件连续性：身穿一条、手持第二条，40.75秒前不露产品。',
  '第1技术分块的canonical开场站位；不提前生产尚无上一段成片来源的6个动态交接首帧。'
];
plan.assetScope.dynamicHandoffPolicy = {
  timing: 'after_previous_segment_gate5_before_next_segment_gate4',
  description: '六个交接实例是运行时派生资产，不属于初始Gate3静态批次。每个实例必须从其唯一上一段验收结果派生，不得预造或复用其他段尾。',
  requiredFieldsPerInstance: [
    'previousAcceptedVideoArtifactIdAndSha256',
    'selectedStableTailRgbPathAndSha256',
    'commercialNormalEstimatorIdVersionLicenseEvidence',
    'normalProxyPathAndSha256',
    'canonicalCharacterProductWardrobeSceneBindingsAndSha256',
    'reconstructedFirstFramePathAndSha256',
    'exposureDetailAndMarkChecks',
    'identityProductScenePollutionAudit',
    'lockedReviewId',
    'nextSegmentId'
  ],
  gateRule: '任一字段缺失、许可不可审计、污染审查FAIL或派生首帧未锁定，下一段不得进入Gate4。',
  instances: plan.videoSegments.slice(1).map((segment, index) => ({
    handoffId: `handoff-${String(index + 1).padStart(3, '0')}`,
    fromSegmentId: plan.videoSegments[index].segmentId,
    toSegmentId: segment.segmentId,
    status: 'deferred_until_previous_segment_gate5',
    assetTypes: ['handoff_blocking', 'director_view_proxy']
  }))
};

await writeFile(outputPath, `${JSON.stringify(plan, null, 2)}\n`);
console.log(outputPath);
