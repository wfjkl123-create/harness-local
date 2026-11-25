import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const projectRoot = resolve('projects/guofeng-tummy-seamless-original-91s-20260924');
const inputPath = resolve(projectRoot, 'planning/story-plans/story-plan-v7.json');
const sourceFactsPath = resolve(projectRoot, 'planning/source-facts/source-facts-v4-40ad2b004aab.json');
const outputPath = resolve(projectRoot, 'planning/story-plan-v11-input.json');
const plan = JSON.parse(await readFile(inputPath, 'utf8'));
const sourceFacts = JSON.parse(await readFile(sourceFactsPath, 'utf8'));

delete plan.kind;
delete plan.status;
delete plan.creativeBriefSha256;
plan.id = 'story-plan-v11';
plan.supersedesArtifactId = 'story-plan-v10';

plan.finalExecutionDecision.segmentationRationale = '按完整对白、产品首露和连续动作边界保留7段：0—13.9、13.9—28.9、28.9—40.75、40.75—55.4、55.4—66、66—78.2、78.2—91秒。每段只对应一个付费生成节点，时长尽量接近15秒；21个原片镜头保留为段内构图与表演节拍，不再拆成独立生成任务。';
plan.finalExecutionDecision.parallelPlan = [
  '两名可见成年女性身份、卧室场景、红裙服装与产品权威资产继续复用，不因节点合并重复制作。',
  '全片共7个视频生成节点，每个剧情段只生成一次；段内摄影机用一条连续路径依次完成原片对应的宽景、中景、双人景或局部证明构图。',
  '29—55秒松腰带、床头柜取产品和展示仍按上一段末态串行衔接；其余段可在资产锁定后准备，付费提交仍由用户在画布逐节点执行。'
];
plan.finalExecutionDecision.assetScopeBasis = '从21个原片镜头反推两名可见女性、卧室空间、略贴合红裙和产品状态资产；镜头只作为7个段内覆盖节拍，不再一镜一节点。儿子仅画外提及，不额外制人物图。';

plan.directorPlan.visualStrategy = '卧室门口、床边与床头柜的轴线和原片构图次序保留；每个不超过15秒的剧情段只用一个连续生成节点，摄影机在段内平滑完成原片对应的宽景、中景、双人景或局部证明构图，不使用未受平台控制的硬切。';
plan.directorPlan.rhythmStrategy = '沿原片控诉、追问、反证、产品入画、讲解、继续较真的节拍；段落只在完整对白、产品首露或连续动作边界切分，不把短镜头单独升级为生成段。';

const groupSpec = {
  'segment-001': { generationDurationSec: 14, trimTailSec: 0.1 },
  'segment-002': { generationDurationSec: 15, trimTailSec: 0 },
  'segment-003': { generationDurationSec: 12, trimTailSec: 0.15 },
  'segment-004': { generationDurationSec: 15, trimTailSec: 0.35 },
  'segment-005': { generationDurationSec: 11, trimTailSec: 0.4 },
  'segment-006': { generationDurationSec: 13, trimTailSec: 0.8 },
  'segment-007': { generationDurationSec: 13, trimTailSec: 0.2 }
};
for (const segment of plan.videoSegments) {
  const shots = plan.shotPlanning.shots.filter(shot => shot.segmentId === segment.segmentId);
  segment.executionGrouping = {
    generationUnitCount: 1,
    generationUnitId: `${segment.segmentId}-continuous`,
    generationDurationSec: groupSpec[segment.segmentId].generationDurationSec,
    editorialTrimTailSec: groupSpec[segment.segmentId].trimTailSec,
    coverageBeatIds: shots.map(shot => shot.shotId),
    coverageBeatCount: shots.length,
    cameraPolicy: 'single_continuous_camera_path',
    rationale: '短镜头保留为段内构图节拍，不单独建立视频生成节点；摄影机连续重构图以降低人物、站位和场景漂移。',
    executionControlContract: {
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
        evidence: '2026-09-29 live schema: lens.maxCount=1, duration 4–15 seconds, no multi_shots control. Each segment is therefore one uninterrupted generated shot; source shot rows are coverage beats only.'
      }
    },
    cameraPathPhases: shots.map(shot => ({
      coverageBeatId: shot.shotId,
      startOffsetSec: Number((shot.startSec - segment.startSec).toFixed(2)),
      endOffsetSec: Number((shot.endSec - segment.startSec).toFixed(2)),
      cameraAction: `连续摄影机在人物动作驱动下重构图至：${shot.shotContract}`
    }))
  };
}

for (const shot of plan.shotPlanning.shots) {
  shot.executionRole = 'coverage_beat_inside_single_segment_node';
  shot.shotContract = `${shot.shotContract} 本镜仅作为所属剧情段内的构图节拍，由同一条连续摄影机路径平滑到达；不是独立生成节点，不在此处硬切。`;
}

const shot12a = shotByIdForEdits('S01_SH12A');
shot12a.shotContract = '竖屏9:16，摄影机承接婆婆从床头柜举起样品的动作，平滑靠近手中产品正面；45—47秒保持产品腰头和版型清楚，人物与空间连续，不切换机位。 本镜仅作为所属剧情段内的构图节拍，不是独立生成节点。';
shot12a.directorIntent.whyThisShot = '摄影机承接婆婆举起样品的动作平滑靠近，在45—47秒稳定呈现产品正面腰头和版型；这是同一连续运镜中的近景停留，不是独立固定机位。';
shot12a.directorIntent.intentCarriers = shot12a.directorIntent.intentCarriers.map(carrier => carrier.channel === 'camera'
  ? { ...carrier, instruction: '随婆婆举起产品的动作平滑靠近到产品正面近景，45—47秒稳定停留，再准备沿她下落的手连续转向裙侧。' }
  : carrier);
const shot12b = shotByIdForEdits('S01_SH12B');
shot12b.subjectAction = '婆婆把手持样品略降到腰侧，另一手顺势指向红裙臀侧；摄影机跟随她下落的手从产品近景连续下移并侧移到裙侧，终点为裤边外观区域进入中近景。';
shot12b.shotContract = '竖屏9:16，47秒不切镜；摄影机沿婆婆下落的手连续下移并向画面侧方小幅弧移，从手中产品近景自然过渡到红裙臀侧中近景，保持同一人物、同一空间和同一对话轴。 本镜仅作为所属剧情段内的构图节拍，不是独立生成节点。';
shot12b.directorIntent.whyThisShot = '47秒不切镜；婆婆把样品降到腰侧并指向红裙臀侧，摄影机沿下落的手连续下移和小幅弧移，把产品腰头近景自然过渡为裙侧裤边证据。';
shot12b.directorIntent.intentCarriers = shot12b.directorIntent.intentCarriers.map(carrier => carrier.channel === 'camera'
  ? { ...carrier, instruction: '沿婆婆下落的手连续下移并小幅弧移到红裙臀侧中近景，保持同一空间、同一人物和同一对话轴，全程不切镜。' }
  : carrier);

const segment3 = plan.videoSegments.find(segment => segment.segmentId === 'segment-003');
segment3.executionGrouping.cameraPathPhases = [
  { coverageBeatId: 'S01_SH07', startOffsetSec: 0, endOffsetSec: 4.1, cameraAction: '中景跟随婆婆从床边走向床头柜；她边说“来，来，你看着啊”边解开黑腰带，摄影机只做同方向短跟移。' },
  { coverageBeatId: 'S01_SH08', startOffsetSec: 4.1, endOffsetSec: 6.1, cameraAction: '儿媳惊呼时，摄影机沿她的声音和视线快速但连续地小幅横移到儿媳反应近景，不切镜。' },
  { coverageBeatId: 'S01_SH09', startOffsetSec: 6.1, endOffsetSec: 10.1, cameraAction: '儿媳目光回到婆婆腰部，摄影机沿她视线连续回移并下压到婆婆腰腹中近景，停留让松腰带后的红裙轮廓可见。' },
  { coverageBeatId: 'S01_SH10', startOffsetSec: 10.1, endOffsetSec: 11.85, cameraAction: '婆婆伸手转向床头柜，摄影机跟随她的手向柜边小幅侧移；柜体和身体持续遮挡产品，直到本段结束仍不露产品。' }
];

const segment4 = plan.videoSegments.find(segment => segment.segmentId === 'segment-004');
segment4.executionGrouping.cameraPathPhases = [
  { coverageBeatId: 'S01_SH11', startOffsetSec: 0, endOffsetSec: 4.25, cameraAction: '中景承接婆婆从床头柜抬起第二条同款样品，摄影机随她起身和举手轻微上移，产品首次入画。' },
  { coverageBeatId: 'S01_SH12A', startOffsetSec: 4.25, endOffsetSec: 6.25, cameraAction: '婆婆双手撑开腰头，摄影机沿举起的产品平滑靠近到正面近景，版型和边缘清楚。' },
  { coverageBeatId: 'S01_SH12B', startOffsetSec: 6.25, endOffsetSec: 8.25, cameraAction: '婆婆把样品降至腰侧并用另一手指向裙侧，摄影机沿下落的手连续下移和小幅弧移到红裙臀侧中近景，不切镜。' },
  { coverageBeatId: 'S01_SH13', startOffsetSec: 8.25, endOffsetSec: 14.65, cameraAction: '婆婆转回面对儿媳解释，摄影机随她上身转回平滑抬升到胸上近景，保持样品仍在手中且儿媳位于同一对话轴。' }
];

function shotByIdForEdits(id) {
  const shot = plan.shotPlanning.shots.find(item => item.shotId === id);
  if (!shot) throw new Error(`Missing shot ${id}`);
  return shot;
}

// Rebind the Gate 2 source contract to the current locked source-facts v4.
// The first 13.9 seconds remain verbatim/preserved; later source product and
// face-demo facts are explicitly replaced by the already approved underwear
// adaptation while the source evidence itself stays intact.
const preserveRowIds = new Set(['S01_SH01', 'S01_SH02', 'S01_SH03']);
const visualEvidence = [];
const dialogueEvidence = [];
const preserveFacts = [];
const replaceFacts = [];
const uncertainties = [];
const actionLedger = [];
const executionSafeActionLedger = [];
const executionReplacementMap = [];
const shotById = new Map(plan.shotPlanning.shots.map(shot => [shot.shotId, shot]));
for (const row of sourceFacts.timeline) {
  const visual = row.observedFacts.find(fact => fact.modality === 'visual') ?? row.observedFacts[0];
  const audible = row.observedFacts.find(fact => fact.modality === 'audible');
  const shot = shotById.get(row.rowId);
  if (!shot) throw new Error(`Missing shot for source row ${row.rowId}`);
  for (const fact of row.observedFacts) {
    if (fact.modality === 'visual') visualEvidence.push(fact.statement);
    if (fact.modality === 'audible') dialogueEvidence.push(fact.statement);
    if (preserveRowIds.has(row.rowId)) preserveFacts.push(fact.statement);
    else {
      replaceFacts.push(fact.statement);
      executionReplacementMap.push({
        sourceFact: fact.statement,
        startSec: row.startSec,
        endSec: row.endSec,
        executionAction: shot.subjectAction,
        mustNotShow: ['原遮瑕产品、原脸部化妆演示或原促销信息', '未经证实的价格、活动、减重或量化功效']
      });
    }
  }
  uncertainties.push(...row.uncertainties);
  actionLedger.push({
    startSec: row.startSec,
    endSec: row.endSec,
    observedAction: visual.statement,
    emotionBeat: shot.purpose,
    spokenLine: audible?.statement ?? null
  });
  executionSafeActionLedger.push({
    startSec: row.startSec,
    endSec: row.endSec,
    sourceObservedAction: visual.statement,
    executionAction: shot.subjectAction,
    emotionBeat: shot.purpose,
    mustNotShow: ['原遮瑕产品、原脸部化妆演示或原促销信息', '未经证实的价格、活动、减重或量化功效']
  });
}
plan.sourceFactContract = {
  analysisMode: 'adaptive_source_analysis',
  sourceVideoIds: ['source-001'],
  sourceRange: { startSec: 0, endSec: 91 },
  dialoguePolicy: 'replace_locked_lines',
  visualEvidence,
  dialogueEvidence,
  preserveFacts,
  replaceFacts,
  uncertainties,
  actionLedger,
  executionSafeActionLedger,
  executionReplacementMap
};

await writeFile(outputPath, `${JSON.stringify(plan, null, 2)}\n`);
console.log(outputPath);
