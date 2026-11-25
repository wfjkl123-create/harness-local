
export function validPlan(overrides = {}) {
  const shot = (value, closePerformance = false) => ({
    ...value,
    segmentId: 'segment-001',
    sceneId: 'scene-001',
    characterIds: ['character-a'],
    directorIntent: {
      narrativeFunction: value.purpose,
      valueTurn: `${value.startState} -> ${value.endState}`,
      povCharacter: 'character-a',
      powerShift: '质疑者只能在看见演示结果后改变判断',
      subtext: '设计师停止争辩，把判断权交给可见证据',
      feltIntent: '观众从不确定转为看见可以复核的产品证据',
      whyThisShot: `${value.shotContract}持续看清主体动作和终点，不用切镜掩盖过程`,
      audienceAttention: value.subjectAction,
      expressiveDetail: value.blocking,
      intentCarriers: [
        { channel: 'camera', instruction: value.shotContract, visibleEvidence: value.endState },
        { channel: 'blocking', instruction: value.blocking, visibleEvidence: value.subjectAction }
      ],
      signals: {
        hasDialogue: false, emotionalTurn: false, relationshipBeat: false, closePerformance,
        requiresMutualEyeLine: false, complexBlocking: false, complexPhysicalAction: false,
        viralRemake: false, productInteraction: 'display'
      }
    }
  });
  return {
    schemaVersion: 2, id: 'story-plan-v1', projectId: 'STORY-1', creativeBriefId: 'creative-brief-v1',
    finalExecutionDecision: {
      segmentationStrategy: 'story_beat',
      segmentationRationale: '完整 Shotlist 证明按情节闭环比 Gate 1 暂定单段更准确',
      assetExecutionMode: 'mixed', videoExecutionMode: 'sequential',
      parallelPlan: ['独立身份与场景资产可并行，视频按连续性串行'],
      assetScopeBasis: '从三镜 Shotlist 的人物、场景和产品交互风险反推'
    },
    directorPlan: {
      projectType: 'product_demo', directorialVoice: '克制写实，以可见产品证据推动判断变化',
      audienceFeltIntent: '观众从怀疑转为看见可复核的现场结果', visualStrategy: '每镜只保留一个动作重点',
      rhythmStrategy: '动作完成后保留反应时间', realismStrategy: '保留自然停顿和细微重心变化'
    },
    story: {
      logline: '谨慎的设计师面对质疑，用一次真实演示证明自己的产品', storyPromise: '观众看到怀疑被可见证据改变',
      initialCondition: '设计师拿着产品站在工作台后，被同事质疑', objective: '让同事相信产品确实有效',
      centralConflict: '口头解释无效，只有现场结果能改变对方', turn: '同事亲手确认材料变化',
      climax: '设计师停止解释并完成一次清楚的产品演示', finalOutcome: '同事放下质疑并主动拿起产品查看', tone: '克制写实'
    },
    characters: [{
      characterId: 'character-a', tag: 'Character A', role: '设计师', background: '长期做产品研发，对夸张宣传保持警惕',
      personality: '谨慎克制，压力下反而更少说话', stance: '只接受能被看见的证据', objective: '证明产品价值', obstacle: '同事不相信口头说明',
      appearance: '三十岁原创女性，黑色齐肩发，米白上衣', wardrobeLock: '米白上衣和深灰长裤全片不变',
      relationshipMap: '与同事平等，但专业判断受到挑战', arc: '从解释转为用行动证明'
    }],
    script: { scenes: [{ sceneId: 'scene-001', location: '工作室', timeOfDay: '白天', sceneFunction: '完成怀疑到相信的转折', pov: '设计师', powerShift: '从质疑者转向设计师', subtext: '她不再争辩', beats: ['质疑出现', '演示完成', '对方确认'], dialogue: [] }] },
    videoSegments: [{ segmentId: 'segment-001', startSec: 0, endSec: 15, sceneIds: ['scene-001'], storyBeat: '完成一次演示并让质疑者改变行为', splitReason: '故事在可见结果出现时完成', continuityStrategy: 'canonical_open' }],
    shotPlanning: {
      mode: 'shotlist', roughStoryboardPreview: null, continuousTakePlan: null,
      shots: [
        shot({ shotId: 'S01_SH01', durationSec: 5, purpose: '建立质疑', subjectAction: '同事把产品推回桌面', shotContract: '中景固定机位', blocking: '两人隔桌相对', startState: '产品在同事手中', endState: '产品停在设计师面前', continuityAnchors: ['人物', '产品', '桌面方向'], audio: '桌面摩擦声', risks: ['手与产品接触'] }),
        shot({ shotId: 'S01_SH02', durationSec: 5, purpose: '完成演示', subjectAction: '设计师拿起产品并完成一次清楚操作', shotContract: '近景缓慢推进', blocking: '设计师居中，同事保持背景微动作', startState: '产品在桌面', endState: '演示结果朝向同事', continuityAnchors: ['人物', '产品结构', '光线'], audio: '材料摩擦声', risks: ['产品结构'] }, true),
        shot({ shotId: 'S01_SH03', durationSec: 5, purpose: '兑现转折', subjectAction: '同事主动拿起产品仔细查看', shotContract: '反应近景固定', blocking: '同事前景，设计师背景静止', startState: '结果朝向同事', endState: '同事低头查看产品', continuityAnchors: ['人物', '产品', '屏幕方向'], audio: '环境声减弱', risks: ['手与视线'] }, true)
      ]
    },
    assetPlan: [
      { assetType: 'character_board', decision: 'required', reason: '两个人物跨镜头出现' },
      { assetType: 'scene_multiview', decision: 'required', reason: '正反机位需要固定工作室空间' },
      { assetType: 'camera_blocking', decision: 'conditional', reason: '只有两人站位不清时启用' },
      { assetType: 'mannequin_grid', decision: 'skipped', reason: '不是爆款复刻且动作简单' }
    ],
    ...overrides
  };
}

