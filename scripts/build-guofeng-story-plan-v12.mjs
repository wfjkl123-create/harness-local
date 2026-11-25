import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const projectRoot = resolve('projects/guofeng-tummy-seamless-original-91s-20260924');
const inputPath = resolve(projectRoot, 'planning/story-plans/story-plan-v11.json');
const outputPath = resolve(projectRoot, 'planning/story-plan-v12-input.json');
const plan = JSON.parse(await readFile(inputPath, 'utf8'));

delete plan.kind;
delete plan.status;
delete plan.creativeBriefSha256;
plan.id = 'story-plan-v12';
plan.supersedesArtifactId = 'story-plan-v11';

const coverageBeats = structuredClone(plan.shotPlanning.shots);
const beatsBySegment = new Map(plan.videoSegments.map(segment => [
  segment.segmentId,
  coverageBeats.filter(beat => beat.segmentId === segment.segmentId)
]));

plan.finalExecutionDecision.videoExecutionMode = 'sequential';
plan.finalExecutionDecision.segmentationRationale = '91秒成片按一条连续摄影机和连续表演呈现，不设置叙事剪辑点。受Seedance单次最长15秒限制，仅保留7个技术生成分块：0—13.9、13.9—28.9、28.9—40.75、40.75—55.4、55.4—66、66—78.2、78.2—91秒；分块边界不是镜头切点，第2—7块必须从上一块验收尾态重建的清晰首帧连续起拍。';
plan.finalExecutionDecision.parallelPlan = [
  '人物、产品、服装、卧室场景和全片摄影机调度资产可以并行准备并统一锁定。',
  '7个视频技术分块必须严格串行生成；只有上一块通过Gate 5、尾帧派生首帧通过污染审查后，下一块才可进入Gate 4。',
  '21条源片镜头记录只保留为一镜到底中的构图、表演和产品证明节拍，摄影机靠连续跟移、摇移、推近、回撤与人物遮挡完成构图变化，全片不使用硬切。'
];
plan.finalExecutionDecision.assetScopeBasis = '以全片一镜到底为权威，从两名成年女性、卧室空间轴线、红裙黑腰带、同款产品的已穿/手持状态、连续摄影机路径和6次跨块尾态交接反推最小资产。尾帧和法线仅传递空间几何，锁定人物、产品、服装和场景资产继续承担外观权威。';
plan.finalExecutionDecision.wholeTakeContinuityContract = {
  version: 1,
  presentationMode: 'single_continuous_take',
  technicalChunkCount: 7,
  generationOrder: 'strictly_sequential',
  narrativeCutCount: 0,
  handoffCount: 6,
  handoffMethod: 'accepted_tail_rgb_plus_commercial_normal_proxy_to_canonical_first_frame',
  normalEstimatorPolicy: {
    licenseRequirement: 'commercial_use_permitted_and_auditable',
    localDsineAllowed: false,
    reason: '本机DSINE运行环境的源码许可只允许非商业内部或学术研究，当前商品广告不得将其输入、输出或权重纳入制作链。'
  },
  transitionPipeline: [
    '上一技术分块先通过Gate 5，选取动作和曝光稳定的末尾帧作为观察证据。',
    '对尾帧做高清重建、曝光检查、发丝/面部/服装/产品细节检查，并清除字幕、水印和生成标记。',
    '使用可审计且允许商业使用的法线估计能力，派生与RGB同尺寸的表面朝向代理；法线只负责轮廓、遮挡、姿态和衣物褶皱方向。',
    '以尾帧RGB锁定构图、机位、透视、站位、姿态、表情瞬间、光线和物体关系；以法线锁定局部几何；以canonical人物、产品、服装和场景资产重建清晰真人首帧。',
    '派生首帧须拥有独立SHA和单一职责声明，完成脸、手、服装、产品结构、场景、噪点、模糊与伪影污染审查并锁定。',
    '下一技术分块从锁定首帧继续同一摄影机位置、朝向、运动速度、人物动作趋势、视线、手势、产品状态、光线和音频节奏。'
  ],
  appearanceAuthorities: ['locked_character_assets', 'locked_product_reference', 'locked_wardrobe_assets', 'locked_scene_assets'],
  spatialAuthorities: ['accepted_tail_rgb', 'commercially_licensed_normal_proxy', 'locked_camera_blocking'],
  prohibitions: [
    '禁止直接把低清生成尾帧作为下一块首帧。',
    '禁止让尾帧或法线覆盖人物身份、产品纹理结构、服装细节或场景世界。',
    '禁止在技术分块边界改变景别、轴线、人物站位、运动方向、光线或声音环境来伪装剪辑。'
  ]
};

plan.directorPlan.visualStrategy = '91秒全片为一条不间断的9:16手持生活化摄影机路径：从卧室门口随儿媳进入，围绕床边婆媳对话轴连续跟移；再随婆婆松腰带、转向床头柜、举起产品、指向红裙腰腹和裙侧，最后回到双人关系景。所有景别变化由同一摄影机连续推近、回撤、摇移和人物动作遮挡完成。';
plan.directorPlan.rhythmStrategy = '连续摄影机服从对白和动作因果：控诉推动靠近，追问引导横移，松腰带与取产品带动下压和侧移，产品证明带动推近与弧移，后半争辩再回到双人轴；7个技术分块不形成可感知停顿或新开场。';

for (const [index, segment] of plan.videoSegments.entries()) {
  segment.continuityStrategy = index === 0 ? 'canonical_open' : 'continuous_proxy_handoff';
  segment.splitReason = index === 0
    ? '全片一镜到底的规范开场；本块结束仅因单次生成时长上限，不能表现为剪辑点。'
    : '仅因单次生成时长上限形成技术分块；必须由上一块验收尾态经RGB+商用法线代理+canonical资产重建首帧后无缝续拍。';
  const beats = beatsBySegment.get(segment.segmentId) ?? [];
  segment.executionGrouping.rationale = '本段是91秒一镜到底中的一个技术分块；内部覆盖节拍由同一摄影机连续到达，开头和结尾均保留动作、运镜和音频趋势供相邻分块接力。';
  segment.executionGrouping.cameraPolicy = 'whole_film_single_continuous_camera_path';
  segment.executionGrouping.coverageBeatIds = beats.map(beat => beat.shotId);
  segment.executionGrouping.coverageBeatCount = beats.length;
  segment.executionGrouping.handoff = index === 0 ? {
    role: 'canonical_open',
    input: 'locked canonical character, wardrobe, scene and blocking assets',
    output: 'accepted tail state for segment-002 reconstruction'
  } : {
    role: 'continuous_proxy_handoff',
    input: `previous accepted tail RGB + commercially licensed normal proxy + locked canonical assets`,
    output: index === plan.videoSegments.length - 1 ? 'final accepted end state' : `accepted tail state for ${plan.videoSegments[index + 1].segmentId} reconstruction`,
    continuityAxes: ['camera position and orientation', 'camera velocity', 'actor blocking and motion trend', 'gaze and hand state', 'product and prop state', 'lighting', 'audio rhythm']
  };
}

plan.shotPlanning = {
  mode: 'single_take',
  shots: [],
  roughStoryboardPreview: null,
  continuousTakePlan: {
    phases: plan.videoSegments.map(segment => {
      const beats = beatsBySegment.get(segment.segmentId) ?? [];
      return `${segment.segmentId} ${segment.startSec}—${segment.endSec}秒：${segment.storyBeat}；摄影机连续完成${beats.map(beat => beat.shotId).join('、')}的构图与表演节拍，块首承接上一尾态，块尾保留动作和运镜趋势。`;
    }),
    blocking: '儿媳从卧室门口进入并靠近床边；婆婆主要位于床边，之后起身松开黑腰带并转向床头柜取出另一条同款产品。两人始终处在同一卧室地理和对话轴上，前后景、左右位置、视线和手中产品状态连续；儿子只在对白中被提及，不出镜。',
    cameraPath: '一条连续9:16生活化摄影机路径：门口中宽景随儿媳进入，沿床边对话轴小幅跟移和环绕；由说话者视线引导到反应近景，再随松腰带动作下压到腰腹，跟随手臂侧移至床头柜，随举起产品推近，沿下落的手弧移至红裙腰腹和裙侧证明区，再平滑抬升回双人关系景；全程不硬切、不瞬移、不重置机位。',
    geography: '同一卧室内固定门口、床、床边站位区和床头柜四个空间锚点；摄影机始终位于可维持婆媳180度轴线的一侧，移动时保留床沿和床头柜作为连续参照，产品在40.75秒前持续被柜体或身体遮挡。',
    endState: '91秒末摄影机仍在同一卧室和同一对话轴，婆婆持有产品或保持刚完成展示后的自然手势，儿媳仍面对婆婆反应；人物身份、红裙、场景、光线、产品结构和空间关系与开场世界一致。',
    reservedFutureActions: '40.75秒前不得露出产品；婆婆未完成松腰带前不得转向床头柜取产品；产品正面展示后才沿下落的手转向裙侧无痕证据；任何技术分块边界都不得形成停顿、黑场、跳轴、换景、重新入画或动作重置。',
    characterIds: ['mother_in_law', 'daughter'],
    coverageBeats,
    performanceBeat: {
      trigger: '儿媳带着冲突性消息进入卧室，引发婆婆追问、现场反证和产品说明。',
      observableReaction: '婆婆从坐姿质疑转为起身松腰带、转向床头柜取出产品并指向自身腰腹和裙侧；儿媳持续跟随她的视线和动作作出即时反应。',
      decision: '婆婆用可见的腰腹轮廓、产品实物和裙侧无痕证据完成反证，随后两人继续原剧情关系对话直到91秒。',
      partnerFeedback: '每句台词后的接话、目光和身体朝向均由上一人的说话或动作触发，不允许两人同时做无因表演。',
      cutPoint: '全片没有叙事切点；7个技术块只在动作和运镜仍可接力的稳定帧暂停，由法线代理重建后从同一状态继续。',
      soundRole: '人物同期普通话对白和同一卧室底噪构成全片统一时钟；技术块边界保持句尾、呼吸、环境声和下一动作的节奏连续。'
    },
    directorIntent: {
      narrativeFunction: '用一条连续摄影机把家庭冲突、现场反证、产品出现、收腹和无痕证明连成同一时空中的完整因果。',
      valueTurn: '观众从相信儿媳带来的大肚子焦虑，转向亲眼看到婆婆借产品让腰腹外轮廓更利落且裙侧不显痕的反证。',
      povCharacter: '儿媳进入后跟随婆婆完成反证的现场观察视角',
      powerShift: '儿媳以冲突消息掌握开场，婆婆通过松腰带、取出产品和可见穿着证据逐步接管解释权。',
      subtext: '婆婆不靠抽象宣称，而是边争辩边用自己身上的衣着轮廓和手中实物让儿媳服气。',
      feltIntent: '观众像站在卧室里亲眼跟随整场争辩和证明，没有跳出现场，也不会在技术分块处感觉到重拍。',
      whyThisShot: '全片采用连续跟拍、推近、横移、下压和弧移的单摄影机路径，让人物动作自然驱动景别变化，并用床沿和床头柜持续证明同一空间和同一轴线。',
      audienceAttention: '注意力从进门冲突和说话者表情，顺着视线与手势移向腰腹、床头柜、产品正面和红裙裙侧，再回到婆媳关系反应。',
      expressiveDetail: '保留真实呼吸、短暂停顿、目光接力、松腰带后的自然衣着轮廓、手持产品的柔软垂坠，以及裙侧近景中不显裤边的证据；禁止夸张缩腰和身体瞬变。',
      intentCarriers: [
        {
          channel: 'camera',
          instruction: '摄影机始终沿同一卧室地理连续移动，用人物视线、起身、转身、举产品和下落手势驱动推近、横移、下压、弧移与回撤；技术块边界保持机位、朝向和速度趋势。',
          visibleEvidence: '全片没有硬切、跳轴、换景或重新开场；床沿和床头柜持续作为空间锚点，景别变化都有前一动作触发。'
        },
        {
          channel: 'performance',
          instruction: '婆媳表演遵循说话触发反应、反应触发动作、动作引导摄影机的顺序；块尾动作不完成到静止，块首从同一姿态、视线、手势和运动趋势继续。',
          visibleEvidence: '两人的接话、目光、身体朝向和手部动作有明确先后；段间不存在姿态跳变、重复动作或无因手势。'
        },
        {
          channel: 'sound',
          instruction: '保持同一卧室声场、普通话对白音色和呼吸节奏；技术块边界按连续对白和动作节拍接续，不添加转场音效。',
          visibleEvidence: '环境底噪、对白响度、空间混响和呼吸连续，拼接点没有声音重启、突变或遮挡台词。'
        }
      ],
      signals: {
        hasDialogue: true,
        emotionalTurn: true,
        relationshipBeat: true,
        closePerformance: true,
        requiresMutualEyeLine: true,
        complexBlocking: true,
        complexPhysicalAction: false,
        viralRemake: true,
        productInteraction: 'wearing',
        requiredAssetTypes: ['character_board', 'scene_multiview', 'product_reference', 'wardrobe_board', 'character_product_state', 'camera_blocking', 'handoff_blocking', 'director_view_proxy']
      }
    }
  }
};

function upsertAsset(assetType, decision, reason) {
  const existing = plan.assetPlan.find(item => item.assetType === assetType);
  if (existing) Object.assign(existing, { decision, reason });
  else plan.assetPlan.push({ assetType, decision, reason });
}

upsertAsset('camera_blocking', 'required', '91秒一镜到底必须锁定人物路径、摄影机连续路径、门口/床/床头柜地理、对话轴和6个技术分块交接点。');
upsertAsset('handoff_blocking', 'required', '第2—7技术分块均依赖上一块验收尾态；每次交接须锁定人物姿态、视线、手势、产品状态、摄影机状态和动作趋势。');
upsertAsset('director_view_proxy', 'required', '每次交接须把验收尾帧RGB与允许商用的法线代理结合canonical资产重建清晰真人首帧；代理只有空间几何职责。');
upsertAsset('storyboard', 'skipped', '全片已改为一镜到底连续调度，21条旧镜头记录仅作为continuousTakePlan.coverageBeats保留，不再用分镜板表达剪辑。');
upsertAsset('mannequin_grid', 'skipped', '段间采用真人尾态RGB+商用法线代理+canonical资产重建首帧；假模会改变首帧形态，不作为相邻真人视频的直接首帧。');
upsertAsset('dialogue_axis_board', 'required', '婆媳全片对话、走位、反应和产品展示必须维持同一180度轴线与互相视线。');

await writeFile(outputPath, `${JSON.stringify(plan, null, 2)}\n`);
console.log(outputPath);
