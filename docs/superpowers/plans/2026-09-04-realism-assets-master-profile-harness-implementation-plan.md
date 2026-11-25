# 真人感资产、Master Profile 与声画连续性：Harness 最终实施计划

日期：2026-09-04

状态：**Batch 0A–6 的首轮合同与路由已实施；仍需按方法账本完成剩余 PARTIAL / PLANNED 项，并在另行授权后执行 Batch 7 真实 A/B**

实施快照：以 `docs/research/2026-09-04-realism-harness-implementation-report.md` 为准；当前代码全仓回归 1031/1031 PASS，canonical Prompt Skill 结构校验及 21/21 fusion、14/14 narrative 用例通过。这只是合同/路由就绪证据，不替代真实成片效果；当前 Prompt provenance 也只证明 route/reference/byte integrity，不证明 caller 提交的正文由 Skill 首次创作。

依据：`docs/research/2026-09-03-realism-asset-sound-harness-audit.md`

决策：采用一条分阶段全量落地路线，不再保留互相竞争的实现方案

授权边界：本计划不授权图片或视频付费生成，不改变当前节点级付费授权规则

## 1. 最终目标

本轮不是继续给最终提示词堆更多“毛孔、红血丝、眨眼、呼吸”等词，而是把真人感变成一条可追溯、可执行、可验收的生产链：

```text
感觉与观众结果
  → 摄影机可见 / 麦克风可听的证据树
  → Shot 覆盖矩阵与最小资产包
  → 人物身份 / Master Profile / 剧情状态 / 声音身份 / 场景几何
  → 逐场适配与当前镜头增量
  → 当前段 expected end state
  → 已验收成片 observed handoff
  → 下一段 expected start state
  → Canonical Prompt Skill 编译当前可见、可听事实
  → Gate 3 / 4 / 5 验收与 rootCauseKey 回流
```

最终系统必须做到：

1. 接到“哭泣、克制、委屈、刚受伤、刚淋雨”等需求时，先分析感觉重心、保护策略、触发、主要泄露、主动选择、外界反馈和末态，再决定资产与镜头，不直接开始写提示词。
2. 人物“像同一个人”与“像一个活人”分开治理：身份图解决相貌与材质，Master Profile 解决长期行为身份，剧情状态解决临时外观/身体变化，逐镜表演解决当下目标与反应。
3. 每个下游生成单元都能证明自己使用的是当前 locked 资产及其 SHA；旧画像、旧状态、旧站位或污染尾帧不能静默进入下一段。
4. 最终模型正文只保留本镜真正能看见、听见的导演语言；内部画像、FACS/AU、审核字段、来源等级和自由 `@TAG` 不泄漏到正文。
5. 失败不再统一归罪于“提示词不好”，而是形成有证据、可反证的根因假设，分别回到身份资产、剧情状态、场景几何、表演因果、声音、handoff、控制面或编译层验证；复合或暂时未知的原因不得被伪装成单一确定因果。

## 2. 不变的系统边界

以下约束在全部阶段保持不变：

- 仍然只有 Gate 0–5，不新增第六道人工审核门。
- `/Users/wangfan/.codex/skills/seedance2-prompt-skill/` 仍是 Seedance / 即梦提示词正文的唯一作者；LIRA、ACTING、CINEDANCE 只贡献上游方法、合同和验证规则。
- `compile-seedance` 仍然只做机械编译，不新增剧情、表演、镜头或审美语义。
- accepted footage 只对实际观察到的短期末态有权威性，不能覆盖 canonical 人物身份、产品结构、场景世界和画质。
- Gate 4 仍在 LibTV 画布审核；任何 live 视频生成仍需当前节点、当前指纹的明确授权。
- 普通、简单、非连续镜头不因这次升级被强制增加 Master Profile 或其他无用资产、空间代理和重型审核；Master Profile 只对复现/复用角色必需，机械快路径、无人物、产品-only 等路线按适用条件显式豁免。
- 每个批次凡会改变最终导演语义，必须同批更新 canonical Prompt Skill 的对应规则与交叉 fixture；服务和 compiler 永远不得在 Skill 之外另写、删改或润色提示词语义。

关于“场景一律 1/4”：保留用户当前决定，但只把它实现为**符合 eligibility 条件的 canonical 主空间锚策略**，不把术语本身当成可执行相机参数。Schema 和验收统一记录可观察构图，例如同时可见哪些墙面、入口、通路、固定地标与纵深关系；来源材料使用的是 `3/4 angle`，方法账本同时保存来源术语与用户术语，运行时合同只消费画面事实，禁止把两者静默当成数学同义词。适用条件是场景会复用，且存在多人关系、反打、连续走位或明显空间迷失风险；单一近景、空背景、纯产品或一次性简单场景可以不建。该策略不约束所有正式成片镜头。

## 3. 实施顺序总览

| 阶段 | 目标 | 主要产物 | 进入下一阶段的硬条件 |
|---|---|---|---|
| Phase 0 | 先建立安全切换基础并止血，再完成方法分母 | feature flag/dual-read、Prompt publication/字节硬门、三项负向默认 containment、原子方法台账、全绿基线 | 已知坏默认不再污染新编译；现有定向测试全绿；扩展 Schema 前零未处置 method ID |
| Phase 1 | 把止血补丁升级为完整可路由合同 | 统一音频执行计划、资产覆盖路由、眨眼/静止新规则 | 无全局强制音频、固定四图、固定眨眼或每秒微动；旧项目可双读 |
| Phase 2 | 建立真人感权威资产层 | 五类一等资产及 SHA 血缘 | 资产可创建、审核、锁定、失效与兼容读取；Gate owner 明确 |
| Phase 3 | 让导演 IR 与 canonical Skill 同批消费资产并逐场适配 | Master Profile scene adaptation、关系调度、对白与生成单元合同 | 机器合同就绪；最终正文逐字节来自 Skill，compiler 只机械封装 |
| Phase 4 | 闭合跨段状态链 | planned/observed/next 对账、可选 spatial proxy、完整编译血缘 | 状态或 SHA 不一致时 Gate 4 fail closed |
| Phase 5 | 建立播放级验收与正确返工 | 条件 rubric、资产 veto、多因子 root-cause hypothesis | 每类失败有首选检查层、贡献层、反证与未知出口 |
| Phase 6 | 对 canonical Skill 做最终去重和一致性收口 | 统一路由、参考文档、lint/fixture | 无第二套提示词格式；Harness/Skill 交叉自测全绿 |
| Phase 7 | 影子回放、受控 A/B、逐步晋升 | replay 报告、A/B 记录、promotion/rollback 证据 | 未通过真实播放验收的方法不得升级为默认 |

## 4. Phase 0：先止血和建立兼容底座，再把“全部吸收”变成可计算台账

### 4.1 立即 containment，不等完整台账

已确认有害的三项默认不等待完整方法台账：先在**新编译**路径移除固定眨眼/每秒微动、无条件四视图和全局 generated audio；既有 locked Prompt 与历史 artifact 保持只读，不回写。此补丁必须同时加入 canonical Prompt Skill 作者硬门、机械快路径/图片链/付费授权回归测试。

先新增一个版本化 workflow profile，例如 `realismContractsVersion: 1 | 2`：

- 旧项目 `dual-read`，继续读取 v1，不自动重写；
- 新写入只允许 v2 Schema，回退时停止新写但仍能读取已经存在的 v2 artifact；
- 不承诺把持久化数据“降级回 v1”；真正的 rollback 是路由回旧执行路径、保留 v2 证据并禁止新的不兼容写入；
- `requiredBindings` 必须由路线、Shot coverage、前序状态和声音策略计算，不允许全量硬绑。

“最终提示词正文只能由 canonical Skill 产生”仍是目标，但当前首轮 provenance 只能证明 publication route、reference digest 和 byte integrity，不能证明调用者提交的 `sourceBody` 确由 Skill 首次创作，也不能识别复制旧正文后重新提交。已新增项目/segment 级不可变 `canonical_prompt_source_v1` artifact，绑定输入 IR ID/SHA、所用 locked 资产 ID/SHA、canonical Skill tree digest、实际加载的 reference ID/SHA、publication event、源正文和 `sourceBodySha256`，并显式标记 `sourceBodyOrigin: caller_supplied_unverified`。完整作者来源硬门还必须接入内部 trusted author runner 的不可伪造 run artifact/receipt。compiler 只能编号、排序、生成职责头、绑定媒体 ID/SHA 和封装执行包，不得选择、删除、改写或补写导演语义。

Batch 0A 同时新增 `schemas/canonical-prompt-source.schema.json`、domain validator、authoring/provenance service、artifact type 注册、current/auto-lock 规则和 Gate 4 package consumer。只有输入 IR 与资产均 current locked、Skill/reference digest 可复算、作者事件存在、源正文 SHA 匹配时才允许 auto-lock；任何输入或 Skill tree 变化都生成新 revision 并使旧 source artifact 非 current。

### 4.2 建立来源账本

新增 `docs/research/realism-method-ledger.json` 与对应 JSON Schema。每份来源必须记录：

- `sourceId`、路径或 URL、SHA、日期、模态；
- `evidenceStatus`: `DIRECT_TEXT_COMPLETE`、`DIRECT_VIDEO_TRANSCRIPT_AND_KEYFRAME_REVIEW` 或 `HISTORICAL_DERIVED`；
- 已审范围与不可见媒体；
- 每条方法的原始证据位置。

三篇文章、三个 Skill、Hellgrind 原视频登记为当前直接证据；另外三条原视频保留为历史衍生证据。在重新取得原片前，不把它们升级成“本轮逐字逐帧复核”，只允许进入 `UNVERIFIED` / `EXPERIMENT`，除非同一方法还得到直接来源或现有 Harness 验证独立支持。

### 4.3 方法原子化

把审计报告第 4、6、13、14 节的方法簇展开为稳定 `methodId`。每条必须有：

`sourceEvidence → currentCoverage → disposition → trigger → boundary → ownerLayer → implementationFiles → testIds → promotionStatus`

`disposition` 只允许：

- `ADOPT`
- `CONDITIONAL_ADOPT`
- `EXPERIMENT`
- `REJECT`
- `ALREADY_COVERED`
- `UNVERIFIED`

只有这样，“100%”才有一个诚实分母：**来源清单内已识别的方法 100% 有明确去向**，不是宣称人类语言里不存在任何隐藏经验，也不是宣称所有改动必然提升成片。

### 4.4 修复测试基线漂移

先对两项现有失败做语义裁决，再同步测试：

- `tests/services/mechanical-asset-prompt-service.test.js`：确认当前换脸表演语义后更新旧正则，不能为了绿灯删除有效行为要求。
- `tests/services/story-plan-service.test.js`：确认当前 capability 版本为 v7 后修正 v6 旧预期。

新增 `schemas/realism-method-ledger.schema.json`，注册到现有 Schema 发布/校验入口，并配套 ledger schema test。

验收分三层：

- `contract readiness`：三项坏默认已从新编译路径止血；作者硬门和兼容路由测试通过；审计涉及的现有定向测试全绿。
- `workflow replay`：旧 locked 项目仍可读取，v2 写入后可 dual-read，关闭新路由不损坏证据。
- `real generated-effect`：本阶段不声称真人感已提升。

方法台账不存在空 `disposition`、空证据位置或没有测试/明确免测理由的采用项，是进入 Phase 2 扩展资产模型的条件，但不阻塞上面的已知安全补丁。

## 5. Phase 1：先停止三个负向默认

### 5.1 音频从布尔值改为策略合同

新增 `audioStrategy`：

- `preserve_source_audio_exact`
- `native_generate`
- `reference_guided`
- `external_remux`
- `silent_visual_test`

新增唯一决策层 `resolveAudioExecutionPlan`。输入至少包括 route/operation、source role、是否存在 approved 原音、用户声音要求、模型/surface capability；输出必须同时规定：Prompt 中允许出现的可听事实、音频媒体绑定、节点 generate-sound 参数、remux 责任、同步基准与 Gate 4 readback。

优先级为：当前用户明确要求 → source authority / approved 原声合同 → operation 合同 → current surface 能力。`source_modification`、保留原声的复刻和机械换脸默认使用 `preserve_source_audio_exact`；它要求原音 ID/SHA、时间轴与最终 remux/复用结果一致，不能被 `reference_guided` 或模型原生生成偷换。禁止项目规则、编译器和适配器永久写死 generated audio。

`preserve_source_audio_exact` 的 “exact” 指 demux 后原音 elementary stream 的内容 SHA 保持一致，并按源 PTS/timebase 验证起点、时长和同步；输出容器 SHA 可以因 remux 改变。若平台不能 stream copy，则不得把重新编码后的近似音轨称为 exact，必须改走经明确选择的其他策略。Gate 4 只验证计划、绑定和节点参数，Gate 5/交付层必须重新 demux 输出并保存音轨 SHA、PTS/timebase、同步容差结果；失败写入 `GENERATED_AUDIO_OVERWROTE_SOURCE` 或对应同步根因。

新增 `surface_capability_snapshot_v1`（Schema + service），绑定 surface、model、operation、读取时间、有效期/新鲜度、支持项、原始 readback ID/SHA。`resolveAudioExecutionPlan`、多镜能力闸与 Gate 4 必须消费同一份 current snapshot，过期或没有原始读回时 fail closed。

修改范围：

- `AGENTS.md`
- `src/commands/compile-seedance.js`
- `src/services/seedance-package-service.js`
- `src/services/video-generation-service.js`
- `src/services/libtv-video-generation-service.js`
- `src/services/audio-execution-plan-service.js`（新增唯一解析层）
- `schemas/surface-capability-snapshot.schema.json` 与对应 snapshot service（新增）
- `src/services/mechanical-asset-prompt-service.js`
- Seedance 2.0 / 2.5 各 execution service
- 对应 package、segment contract、surface capability Schema 与测试

### 5.2 人物资产从固定模板改为 Shot 覆盖驱动

删除“每人默认四视图/必须无头正面身体图”的全局义务，保留它们作为可选模板。每位角色先建立 Shot coverage：脸部角度、景别、正背面、全身、服装、动作风险、剧情状态，再反推最小身份资产包。

`character_identity_pack_v2` 是一个版本化 JSON pack artifact：pack 有自身 SHA，成员媒体各有 ID/SHA、角色、职责、`mustNotControl`、coverage 条目和审核状态；任一必需成员变化会使 pack 失效并传播到引用它的执行包，可选成员变化不应无故使无关 Shot 失效。

修改范围：

- `AGENTS.md`
- `knowledge/asset-prompt-templates.md`
- `knowledge/image-profiles/character-board.md`
- `schemas/image-composite-plan.schema.json`
- `schemas/image-prompt-ir.schema.json`
- `src/domain/asset-visual-audit.js`
- `src/services/image-profile-router-service.js`
- `src/commands/image-prompt-plan.js`
- `src/commands/compose-character-board.js`
- `src/domain/workflow-profile.js`
- `src/services/workflow-profile-service.js`
- Gate 3 review renderer、旧四视图兼容 adapter、相关 fixtures 与 tests

所有新增或编辑的图片媒体仍必须走现行 `image-prompt-plan → gpt-image-2-style-library + 资产类型模板/补充 Skill → 输入 SHA 与零上下文 lint → Gate 3` 链。新 service 只做计划、路由和校验，不能绕过该链直接生成图片，也不能由本计划触发付费生成。

### 5.3 取消固定眨眼与“每秒必须微动”

删除：固定 2–5 秒眨眼、强眨眼次数、每秒至少一个眼神/面部/呼吸动作、背景人物永久微动等硬编码。

替换为：

- 眨眼只在景别可见、状态需要、cue 明确时描述其质量或变化；
- 背景人物必须有合理的注意力/任务状态，但可以选择不动；
- 短暂静止合法，前提是能读出主动压制、消化信息、拒绝或冻结反应；
- 死帧、循环闪烁、无因果抽动和所有人同步微动仍然 FAIL。

修改范围：

- `src/services/mechanical-asset-prompt-service.js`
- `src/domain/emotion-performance.js`
- `src/domain/director-narration.js`
- `src/domain/director-capability.js`
- `src/domain/shot-narration.js`
- shot narration 的 command/service/schema publisher
- `schemas/shot-narration.schema.json`
- 对应 narration/performance/lint tests

Phase 1 验收：

- `contract readiness`：仓库搜索不到被当作新编译现行规则的固定眨眼次数、最低微动作配额、无条件四视图或无条件 generated audio；五种 audio strategy 均有解析 fixture；图片链和例外用例通过。
- `workflow replay`：机械快路径、无人物、产品-only、无声测试、外接原声和旧四视图项目不被误阻塞。
- `real generated-effect`：本阶段不声称真实人物已更自然，只证明错误默认已被移除且路由可执行。

## 6. Phase 2：建立五类一等权威资产

### 6.1 `character_acting_master_v1`

每位复现角色只建立一份 Master Profile，包含：

- `bodyBiography`
- `psychologicalEngine`
- `canonicalCharacterDefinitionRef`（Gate 2 人物圣经 ID/SHA）
- `voiceIdentityCoreRef`（ID/SHA）
- `baselinePosture`
- `attentionPattern`
- `stressResponse`
- `triggeredHabits`
- `concealmentStrategy`
- `facialMaskAndCrack`
- `gaitAndSpatialRhythm`
- `emotionalTriggers`
- `softeningTarget`
- `lockedCoreFields`
- `allowedShotOverrides`

另含 `artifactId`、角色 ID、revision、SHA、lock、supersedes、适用范围和人物弧线版本。它定义稳定行为核与可能性边界，不规定每镜重复同一个 tic；人物圣经或声音身份核 SHA 变化必须显式触发过期/复核。未来 Gate 3 才产生的 visual identity pack 不反向改写已锁定 Master core，而由 Gate 4 binding manifest 同时证明 Master core、visual identity pack 与声音成员均为 current，避免 Gate 2/3 循环依赖。

### 6.2 `character_identity_pack_v2`

至少有一张高信息量、中性光、中性状态的人脸身份锚；其他 profile、全身、背面、服装和身体图只在 Shot coverage 命中时追加。每张参考继续使用 `responsibility + mustNotControl + SHA`，防止身份、衣服、场景光与剧情状态串权。

### 6.3 `character_story_state_v1`

管理会跨多个 Shot 复用的受伤、泪痕、淋雨、脏污、汗液、换装等状态。必须记录：

- canonical 身份来源；
- `CHANGE` 最小区域、完整 `PRESERVE` 清单与蒙版；
- edit 前后 SHA、触发段、有效区间、失效条件；
- 眼表、肤质、伤痕、湿度、衣物等可观察验收项。

一次性微变化只进入 shot delta，不滥建资产。

### 6.4 `voice_identity_v1`

拆成不可变的稳定声音身份核、可选媒体成员与逐镜状态增量。身份核记录音色、音域、共鸣、基础语速、咬字、停顿习惯、节奏倾向、口音/语言边界和允许/禁止迁移内容；参考音频/audition 成员各自记录 ID/SHA、录音清洁度与审核状态，新增媒体成员不改写 identity core SHA。逐镜只增加哭后鼻音、奔跑气短、刚醒、受伤、压力等状态。

声音消费优先级固定为：approved 原声/声音资产 → voice identity core → current shot state delta → 当前台词与空间声学。禁止把 Voice 写成永远不变，也禁止把临时状态污染进长期身份。声音资产还必须记录授权范围、保存期限、删除/撤销状态与跨项目复用许可；没有授权的可识别声音不能晋升为可跨项目 canonical。

### 6.5 `scene_geometry_v2`

记录主空间锚、可见墙面、入口、出口、通路、固定地标、人物可站区域、纵深层、轴线与反打映射。`sourceTerm: 3/4` 与 `userTerm: 1/4` 只保存在方法/决策证据里，运行时 Schema 保存可观察几何。只有符合第 2 节 eligibility 且 Shotlist 真需要时才建立主锚、反打、环绕或复杂空间控制资产；简单场景不因术语规则增加无用资产。

### 6.6 代码与生命周期

先用现有通用 artifact 框架的 typed payload 实现；只有现有字段无法表达 ID/SHA、成员传播或审核状态时才扩框架，避免为了概念名称制造类型爆炸。新增相应 Schema、domain validator 和 service，并在以下现有入口登记新 artifact type：

- `schemas/artifact.schema.json`
- `src/domain/artifact.js`
- `schemas/story-plan.schema.json`
- `schemas/asset-manifest.schema.json`
- `schemas/project-state.schema.json`
- `src/services/artifact-file-service.js`
- `src/domain/current-artifact.js`
- `src/services/asset-service.js`
- Schema publisher、auto-lock、next-action、review service 与 Gate renderer

生命周期沿用并版本化当前状态机：`draft → awaiting_review → locked` 或 `rejected`；`superseded` 与 `invalidated` 继续由 `supersedesArtifactId`、scope revision 和 current selection 等元数据/规则派生，不把它们误加成新的 artifact status。需要系统自动锁定的纯机器 artifact 继续使用现有 auto-lock 分支，但必须有明确类型白名单和输入 SHA。下游只能消费 current locked ID/SHA。旧项目通过 dual-read / legacy adapter 生成迁移报告，不静默篡改历史 artifact。

所有 core、媒体成员与 pack/binding manifest 都是独立不可变 artifact：Gate 2 锁定 core；Gate 3 锁定媒体成员；随后系统基于精确成员 ID/SHA 生成并 auto-lock `authority_binding_manifest_v1`。不得原地给 locked voice/scene core 追加成员；成员变化只能生成新 member 或新 manifest revision，并按依赖传播失效。

### 6.7 创建时机与现有 Gate owner

| Artifact | 产生时机 | 现有审核面 | 锁定/失效 |
|---|---|---|---|
| `character_acting_master_v1` | Gate 1 锁方向后起草 | 与人物圣经、Story Plan、Shot narration 同属 Gate 2 审核包 | Gate 2 批准时与引用它的故事/镜头 artifact 原子锁定；人物弧、character definition/voice core SHA 改变时失效；Gate 4 另绑定 visual pack |
| `character_identity_pack_v2` | Gate 2 Shot coverage 锁定后规划并按需制图 | Gate 3 | 必需成员全部 PASS 后锁 pack；成员替换按依赖传播失效 |
| `character_story_state_v1` | Gate 2 只锁定 `requiredStoryStateKey`；实际复用资产在 Gate 3 创建 | 有媒体编辑则 Gate 3；纯一次性 delta 留在 shot narration，不建 artifact | 有效区间结束、canonical identity 或 mask/edit lineage 变化时失效 |
| `voice_identity_v1` | Gate 2 建立并锁定不可变文字 core；需要声音媒体时，Gate 3 创建独立 media member；随后生成新 binding manifest | 文字 core 随 Gate 2；reference audio/audition member 随 Gate 3；manifest 机器锁定 | member、授权或 identity core 变化时产生新 manifest，并使旧引用失效；绝不回写 core |
| `scene_geometry_v2` | Gate 2 建立并锁定不可变 geometry core；需要媒体主锚时，Gate 3 创建独立 media member；随后生成新 binding manifest | 文字 core 随 Gate 2；媒体锚 member 随 Gate 3；manifest 机器锁定 | core 变更使全部引用失效；member 变化只生成新 manifest 并传播到依赖它的 Shot |

Gate 2 采用一个现有审核页中的 `gate2_review_bundle_v1`，新增对应 Schema。bundle 必须绑定 `bundleId`、project/direction/creative revision、creative brief ID/SHA、精确成员 ID/type/SHA 与成员依赖 DAG。批准事务先验证 DAG 无环、角色/场景一致及成员 SHA，然后为每个成员生成精确绑定自身 ID/SHA 的 child review（共同引用 parent bundle review ID），最后全有或全无地锁定成员。禁止直接复用按 type 扫描全部候选的 `batchApproveByTypes`。Gate 3 只审核真正的媒体成员及其 pack，不为文字画像另开审核页。

Phase 2 验收：

- `contract readiness`：每类资产都有 Schema、domain、service、fixture、Gate owner、锁定与过期测试；错角色、旧 revision、SHA 不一致和未审核状态 fail closed。
- `workflow replay`：Gate 2 bundle 无依赖环；Gate 3 只出现当前 Shot coverage 要求的媒体；旧项目可读取。
- `real generated-effect`：本阶段只证明权威资产链成立，不声称角色已经跨场保持自然表演。

## 7. Phase 3：Master Profile 逐场适配，而不是整段粘贴

### 7.1 扩展 Gate 2 与讲戏 IR

在 `story-plan` / `shot-narration` 增加：

- `masterProfileId`、`masterProfileSha256`
- `preservedBehaviorCore`
- `sceneBehaviorDelta`
- `selectedBehaviors`、`modifiedBehaviors`、`droppedBehaviors`
- `transposedBehavior` 与适配理由
- `ongoingTask`、`interruptionBeat`
- `relationshipBlockingArc`
- `dialogueImperfectionPolicy`
- `postAtmosphereRoute`
- `soundSpatialPlan`
- `functionalPropPlan`
- `cameraMotivation`
- `generationUnitGrouping`

这套适配必须回答：本场保留角色什么、当前压力改变什么、哪些习惯不该出现、空间受限时行为能量如何从大动作转成手指/呼吸/道具、关系地位如何通过距离/遮挡/站坐高差/挡路/门槛变化被看见。

### 7.2 表演链统一为可见因果

每个需要真人感的主表演镜头，按条件编译：

`原本任务 → cue → 注意力变化 → 一个主要身体泄露 → 主动策略 → 对手/环境反馈 → 可继承末态`

细节必须服从感觉重心与景别。眼白血丝、鼻翼微动、毛孔、绒毛只在镜头确实可读、状态确实需要时进入资产或镜头；不得把“哭戏清单”复制到所有悲伤人物。

当前实现已经具备 objective / obstacle / tactic、cue、强度包络、空间站位和物理反馈骨架，不重造第二套字段；本阶段只补缺口并增加交叉测试。条件命中的镜头还要落实：

- 道具给人物一个正在进行的现实任务，并在动作后留下状态变化；不为“生活感”塞无功能摆设。
- 主体动作只带动当前可见/可听的衣物、头发、道具、环境/光线和声音反馈，不把整套物理词塞进每镜。
- `soundSpatialPlan` 记录声源身份、画内/画外、方向、距离、移动、环境声让位与关键动作点，不假设“模型会自动做好”。
- 摄影机位置、高度、距离和操作者运动必须服务当前观看关系，不建立“悲伤必下沉、愤怒必手持”等单值映射。

### 7.3 生成单元与对白

- 只有人物、地点/连续区域、时间、情绪和镜头条件可在一个生成时长内连续完成时才允许合并；地点硬切、主角进出、机位/焦段改变、插入镜头和完整情绪弧通常拆分。
- 不固定三镜或四镜一组；普通提示词多镜使用 `prompt_multi_shot`，不以专用 `multi_shots` 开关为前提；只有声明平台独立逐镜参数控制时才核验该开关。
- 生活对白可按角色与压力使用重叠、重复、打断、半句和未完成尾句；广告卖点、合规声明和必须逐字台词优先可懂度。
- 停顿必须发生判断、拒绝、决定或关系变化，不能只写“停顿两秒”。
- 长视频正式制作前允许 voice audition，但任何真实付费小样仍需节点级授权。

### 7.4 canonical Skill 同批适配与编译边界

本阶段先在 canonical `seedance2-prompt-skill` 的相应 reference 和 fixture 中定义“如何把已选定的 scene delta 写成当前可见/可听导演语言”，再由该 Skill 产生完整正文。Harness 保存 `canonical_prompt_source_v1`：输入 IR SHA、Skill tree digest、已加载 reference SHA、作者事件、原始正文与源正文 SHA。

`src/services/seedance-clip-compiler-service.js` 和 `src/commands/compile-seedance.js` 只能机械完成媒体排序、`@素材[exact-id]` 到平台编号映射、完整职责头、SHA、指纹与执行包封装。执行包分别保存 `sourceBodySha256`、`compiledBodySha256` 和 `mediaTokenMappingManifest`（源 token、offset、目标平台 token、对应 asset ID/SHA）；验证器从源正文确定性应用 mapping 后，结果必须逐字节等于 compiled body，且全部 diff 只能落在 manifest 声明的 token span。职责头作为独立 envelope。它们不得从 IR 自行生成、选择、删改或润色表演/声音/镜头语义。禁止把 Master Profile 原文、方法名、FACS/AU、审核字段或未选中的行为习惯粘进最终正文。

Phase 3 验收：

- `contract readiness`：Master Profile 选择/适配、主动静止、cue 顺序、分组、对白、声音空间和后期气氛均有正反 fixture；最终正文无内部画像泄漏，且字节级 provenance 可验证。作者来源只有在 trusted author runner receipt 接入后才算闭环。
- `workflow replay`：同一角色的多场历史计划能保留行为核而不机械复读 tic；此处只检查 IR/正文合同，不把它冒充生成后表演效果。
- `real generated-effect`：角色是否真的自然、反应是否真的在 cue 之后，只能在 Phase 7 的受控生成与播放审片中确认。

## 8. Phase 4：闭合跨段 handoff 与 SHA 血缘

### 8.1 三态对账

在现有 observed handoff 基础上新增独立、versioned `handoff_reconciliation_v1` artifact：

- 上一段 `expectedEndState`
- Gate 5 从 accepted footage 得到的 `observedEndState`
- 下一段 `expectedStartState`
- 字段级映射、容差、冲突、裁决与责任人

它必须绑定上一段 `sourceGate5ReviewId`、accepted output ID/SHA、观察时间码和下一段 ID。v2 observed handoff 由**同一次 Gate 5 review 事务**在验收成片时原子产生，不新增独立人审：父 Gate 5 review 批准后，系统为 handoff 生成一个精确绑定 handoff ID/SHA 的 child review；通用 verifier 仍读取 `lockedByReviewId=childReviewId`，handoff 另以 `sourceGate5ReviewId=parentGate5ReviewId` 证明来源。现有独立 `review-handoff` 命令只保留为 legacy 兼容，v2 不再单独请求人工批准。首段或非连续段通过 `requiredBindings` 显式标记 `not_applicable`，禁止伪造 observed handoff。

扩展短期状态字段：服装/剧情状态引用、临时伤痕/污渍/湿度/汗/泪、手部与接触状态、情绪余波、呼吸/声音尾巴、环境声尾巴、动作所处 phase。

### 8.2 spatial proxy 与身份隔离

只有连续段确实需要媒体级空间控制时，才从 Gate 5 通过的合适时刻派生站位代理；它不必是最后一帧，也绝不能替代 observed handoff。若原像素会污染脸、服装、光线或画质，优先转为深度、轮廓、假模或去身份站位图。代理必须记录来源视频 ID/SHA、时间码和派生方式，并在 Schema 级写死职责：

- `mayControl`：站位、姿态、视线、人物距离、接触关系、摄影机相对位置、动作 phase；
- `mustNotControl`：人物身份、服装设计、产品结构、材质纹理、画质、受光身份和世界风格。

### 8.3 执行包治理绑定

扩展：

- `schemas/handoff.schema.json`
- `schemas/handoff-reconciliation.schema.json`（新增）
- `schemas/seedance-package.schema.json`
- `schemas/segment-contract.schema.json`
- `src/services/handoff-service.js`
- `src/services/handoff-evidence-service.js`
- `src/services/handoff-reconciliation-service.js`（新增）
- `src/commands/prepare-handoff.js`
- `src/commands/record-handoff.js`
- `src/commands/review-handoff.js`
- `src/services/asset-service.js`
- `src/services/seedance-clip-compiler-service.js`
- `src/services/seedance-package-service.js`

创意路线由 Gate 2 根据 route、Shot coverage、角色复用、声音策略、场景风险和连续性策略生成并锁定 `requiredBindings`；`mechanical_asset_prompt` 不经过 Gate 2，必须由机械快路径的 package/preparation service 根据已持久化 route contract 生成并锁定自己的最小 `requiredBindings`，绝不能为了这份清单补建 Story Plan 或 Gate 2。Gate 4 只验证当前单元标记为 `required` 的 current ID/SHA，不能全量硬绑：

| 条件 | 必需绑定 |
|---|---|
| 可见复现人物 | `character_identity_pack_v2`；复现/复用角色再加 `character_acting_master_v1` |
| 某剧情外观状态跨 Shot 复用 | `character_story_state_v1` |
| 角色对白/声音连续性需控制 | `voice_identity_v1` 或 `preserve_source_audio_exact` 的 approved audio ID/SHA |
| 场景符合主空间锚 eligibility | `scene_geometry_v2` |
| 非首段 `continuous_proxy_handoff` | observed handoff + `handoff_reconciliation_v1` |
| 确实需要媒体级空间控制 | 在上述 handoff 之外追加 spatial proxy |
| 无人物 / 产品-only | 只绑定当前产品、场景或其他实际需要的 canonical 资产 |
| mechanical fast path | 只绑定 route contract 要求的原视频、替换资产和声音；不强制 Story Plan、Master Profile 或剧情状态 |
| 静音视觉测试 | 不要求 voice/audio binding，但必须锁 `silent_visual_test` 策略 |

标记为 required 的绑定缺失、过期、冲突未裁决或代理来源不明时阻断准备，不用提示词补救；`not_applicable` 必须由 predicate 计算并留证，不能由调用方随意省略。

Phase 4 验收：

- `contract readiness`：`expected end → observed end → next start` 可逐字段追溯；尾帧不越权；旧 SHA、错 segment、错角色、污染代理和未对账状态被测试拦截。
- `workflow replay`：首段、非连续段、机械快路径、无人物、无对白和静音测试使用合法 `not_applicable`，不会被无条件 handoff/voice/Master 绑定阻塞。
- `real generated-effect`：跨段站位和余波是否真的更稳定，留到 Phase 7 播放 A/B。

## 9. Phase 5：Gate 3 / 4 / 5 与失败回流

### 9.1 Gate 3 条件硬指标

人物身份/状态资产按景别和用途检查：

- 眼表湿润与有光源依据的 catchlight；
- 毛孔、绒毛、眉睫、发丝边缘；
- 蜡像皮、塑料皮、过磨皮、过锐和廉价 CGI；
- 头身比例、颈部接缝、脸身肤色与受光一致；
- 局部编辑的身份、皮肤纹理、对称性和未改区域保持；
- 身份锚不得携带剧情光、夸张表情或场景污染。

这些是条件 veto/诊断证据，不是“细节越多分越高”的累加评分，防止评分器用过锐毛孔、假血丝或夸张 catchlight 游戏化真人感。场景检查：纵深、通路、地标、光源方向、正反空间映射。脸部过曝直接 veto；梦幻辉光只按题材条件启用。

### 9.2 Gate 4 控制面核验

除媒体 ID/SHA 外，必须读回当前 surface 对音频策略、多镜、媒体角色、时长、分辨率和操作类型的真实支持。提示词写了某能力不等于平台具备该能力。

### 9.3 Gate 5 条件 rubric

在现有 `quality-rubric` 结构上增加可复用模板，不重造 Schema：

- `performance_liveness`
- `voice_dialogue_fidelity`
- `asset_realism`
- `spatial_geography`
- `sound_space_sync`

只有镜头命中条件时才启用，避免所有简单镜头被重型审核拖慢。

### 9.4 扩展现有 rootCauseKey

沿用现有分离机制，而不是误建一个总账替代它们：分别扩展 `execution-event.schema.json`、`generation-failure-record.schema.json`、`gate5-failure-return.schema.json`、failure-return domain、generation-failure service、Gate 5 return service、remediation、所有 paid claim/preflight/next-action/LibTV claim 与 execution-ledger projection。新增候选 key：

`ASSET_FACE_LOW_INFORMATION`、`ASSET_SKIN_BEAUTY_FILTER`、`ASSET_EYE_DEAD_CATCHLIGHT`、`ASSET_HEAD_BODY_JOIN_DRIFT`、`STATE_FULL_REPAINT_DRIFT`、`SCENE_GEOMETRY_UNREADABLE`、`SCENE_REVERSE_MAP_MISMATCH`、`FIRST_FRAME_POSITION_DRIFT`、`PROMPT_DENSITY_OVERLOAD`、`RELATIONSHIP_BLOCKING_FLAT`、`ABSTRACT_EMOTION_ONLY`、`REACTION_BEFORE_TRIGGER`、`LISTENER_IDLE`、`MICROACTION_OVERLOAD`、`CHARACTER_MASTER_PROFILE_STALE`、`CHARACTER_BEHAVIOR_CORE_DRIFT`、`CHARACTER_TIC_TEMPLATE_OVERUSE`、`HANDOFF_PLANNED_OBSERVED_MISMATCH`、`HANDOFF_RAW_FRAME_CONTAMINATION`、`VOICE_IDENTITY_DRIFT`、`VOICE_STATE_MISMATCH`、`VOICE_AUDITION_MISMATCH`、`GENERATED_AUDIO_OVERWROTE_SOURCE`、`REFERENCE_ROLE_LEAKAGE`。

为兼容现有单键阻塞协议，v2 继续保留稳定 `rootCauseKey = primaryHypothesis.key`，同时新增可反证的 `hypothesisSet`：`primaryHypothesis`、`contributingHypotheses`、`confidence`、`evidenceFor`、`evidenceAgainst`、`unknown/confounded`、`remediationTest` 及整个集合的 SHA。每条 hypothesis 有 `primaryOwnerLayer`，同时允许贡献层；证据不足时 primary 使用稳定 UNKNOWN/MULTI_FACTOR key，不得伪造唯一根因。legacy 单 key 通过 adapter 映射成只有 primary 的 hypothesis set。

remediation 不再只按 key 模糊匹配，必须绑定 `failureRecordId + hypothesisSetSha + replacementControlRouteFingerprint`；任一贡献假设或控制路线变化都会产生新集合/指纹并重新评估，避免错误放行或永久阻塞。同一未解假设不得只改 seed、加长提示词或沿原控制路线再次付费。

Phase 5 验收：

- `contract readiness`：每个新 key 都有正例、反例、首选 owner、贡献层、UNKNOWN/MULTI_FACTOR 出口和 unresolved blocker 测试；所有付费入口都读取同一未解失败状态。
- `workflow replay`：复合失败不会被压成单因；Gate 3/4/5 不把文件存在、Schema PASS 或 Prompt PASS 冒充播放效果 PASS。
- `real generated-effect`：只有 remediation 后受控重生成与 Gate 5 播放比较，才能证实原假设及改动效果。

## 10. Phase 6：对唯一 Prompt Skill 做最终收口，不建立第二套体系

Phase 0–5 凡影响正文语义的变化已经要求与 canonical Skill 同批更新；本阶段不第一次引入这些语义，只负责全量去重、冲突检查、路由收口和综合回归。实施时使用 `skill-creator` 的更新与验证流程，核对 canonical Skill：

- `SKILL.md`：增加 Master Profile、资产状态、声音策略、scene geometry、handoff reconciliation 的触发路由；不塞长教程。
- `references/07_资产首帧上游.md`：从“默认四视图”改为 Shot coverage 驱动。
- `references/28_融合后的活人感与表演系统.md`：加入长期行为核/逐场适配、主动静止、cue-linked blink、ongoing task 与行为能量转置。
- `references/33_融合后的声音对白音乐与同步系统.md`：加入声音身份 + 状态、audition 和 audio strategy。
- `references/34_融合后的素材权威角色身份与多模态系统.md`：加入 identity pack v2、剧情状态和无头图条件化。
- `references/35_融合后的多段连续性延长与分镜系统.md`：加入 expected/observed/next 对账及 spatial proxy 边界。
- `references/36_融合后的去AI味失败诊断与返工系统.md`：加入新 rootCauseKey 与责任层。
- `references/37_融合后的专业制作后期交付与质量系统.md`：加入条件 Gate 3/5 指标和题材化后期边界。
- `references/39_叙事表演语义硬门.md`：取消最低微动作配额，明确主动静止与生成冻结的判别。
- 新增 `references/44_角色MasterProfile资产状态与逐场适配.md`：集中写长期画像、逐场 delta、版本、血缘和禁止整段粘贴。

新增 Skill 自测：

- 缺失/过期/错角色 Master Profile；
- 合法 scene delta 与行为转置；
- 固定眨眼数字和最低微动作配额禁止；
- 主动静止通过、死帧冻结失败；
- raw Master Profile / FACS / audit metadata 不得进入正文；
- audio strategy、handoff lineage、identity pack coverage 必须可追溯；
- 外部 Skill 标题、英文栏位和自由 `@TAG` 不得进入正文。

Phase 6 验收：canonical Skill 的现有 self-test、strict lint、行为/来源/词表/生成检查全部通过；Harness fixture 与 Skill fixture 对同一输入给出一致语义边界；compiler 输出必须等于“源正文 + manifest 声明的媒体 token 确定性替换”，不存在任何未列入 manifest 的正文 diff。

## 11. Phase 7：影子回放、A/B 与逐步晋升

### 11.1 先做零付费 shadow replay

选择已锁定的简单对白、复杂克制表演、多人关系、连续段、外接原声和无对白镜头，回放旧流程与新流程：

- 比较资产数量、Prompt 长度、Gate FAIL、状态冲突和错误归因；
- 验证旧项目只读兼容与新项目 fail closed；
- 验证五道 Gate、current artifact、SHA 和节点级授权无回归。

预先登记代表性案例、主指标、veto、停止规则和最大付费预算；固定模型版本、surface profile、媒体 SHA、时长、画幅、分辨率与除被测变量外的控制路线。模型仍有随机性时采用预注册的最小重复次数和盲审顺序，不能只挑最好看的一例。

### 11.2 真实 A/B 一次只改一个变量

依次比较：

1. 固定四视图 vs Shot coverage 最小身份包；
2. 无主空间锚 vs 有可观察几何主锚；
3. 无 Master Profile vs Master Profile + scene adaptation；
4. 抽象情绪 vs cue—泄露—策略—反馈—末态；
5. 单层 Voice vs voice identity + state delta。

任何真实图片/视频生成都另行经过现有授权边界，本计划本身不触发。

### 11.3 晋升条件

一个方法只有同时满足以下条件，才从 `EXPERIMENTAL` 或 feature flag 升为默认：

- 在匹配案例里减少目标失败；
- 没有新增身份、空间、声音、污染、成本或用户操作 veto；
- 简单镜头和例外路径仍合法；
- 当前 surface 能力有真实读回；
- 输入、输出、代码/Skill 版本与结果 SHA 可复现。

回滚使用可执行策略而不是口头承诺：版本化 workflow profile 控制新项目写入；reader dual-read v1/v2；一旦 v2 artifact 已持久化，回退只停止新的 v2 写入并路由到上一稳定执行路径，不删除或降级 v2 数据；历史 replay 必须证明回退后 current artifact、Gate 状态和失败证据仍可读取。禁止用删除失败证据或放宽断言完成“回滚”。

付费边界必须有自动回归测试：Gate 4 展示完整 Prompt、全部媒体、模型、时长、画幅、分辨率；默认 480p；唯一可接受的正向授权必须绑定当前节点 ID 与当前指纹，并表达“我已审阅，批准提交此节点”或严格等价的节点级明确含义；任何 prompt/media/参数/指纹变化使旧授权失效；一次授权只允许一次当前节点提交；泛化的“继续/批准/去生成”不构成 live 授权。

## 12. 测试矩阵

| 层级 | 必测内容 |
|---|---|
| Schema / domain | 五类新资产、不可变 core/member/manifest、audio strategy、capability snapshot、scene adaptation、handoff reconciliation、版本与 SHA |
| Service | Shot coverage 路由、状态局部编辑、voice delta、scene geometry、Master Profile 选择/过期、audio resolver |
| Compiler / lint | `canonical_prompt_source_v1` provenance、正文 SHA 不变、媒体职责头、内部画像不泄漏、无固定 blink、无自由 `@TAG` |
| Gate integration | Gate 2 精确成员 bundle/child review、Gate 3 视觉 veto、Gate 4 current capability snapshot、Gate 5 原子 handoff + 条件 rubric |
| Continuity | expected/observed/next 对账、spatial proxy 血缘、canonical 与 accepted footage 不串权 |
| Audio delivery | exact source stream SHA、PTS/timebase、同步容差、无法 stream-copy 时禁止冒充 exact |
| Failure replay | 稳定 `rootCauseKey` + hypothesisSet SHA，remediation 精确绑定，未解假设阻止同路线付费重试 |
| Legacy compatibility | v1/v2 dual-read、停止新 v2 写入的回退、新合同不静默重写历史状态 |
| Skill | strict/self-test、表演案例、主动静止、声音、资产与连续性 fixture |
| E2E | 简单单镜、复杂近景、多人对白、连续段、无对白、外接原声、silent visual test |

每个实施批次都要执行：实际 diff 检查、定向测试、全量 `npm test`、Skill 自测和历史 replay；未运行的验证不得写成已通过。

## 13. 完成定义

只有同时满足以下条件，才能说“体系优化实施完成”：

1. 审计来源里的每个原子 `methodId` 都有明确处置、代码/Skill 落点、测试或拒绝理由，零未处置项。
2. `AGENTS.md`、Schema、domain、service、compiler、Gate、failure ledger、canonical Skill 与文档不存在互相冲突的现行规则。
3. 固定眨眼/最低微动、全局 generated audio、无条件四视图/无头图已经从默认路径移除。
4. Master Profile、identity pack、story state、voice identity、scene geometry 均是一等、按适用条件创建、可锁定、可失效、可追溯资产。
5. `expected end → observed handoff → next start` 与可选 spatial proxy 的 SHA 血缘闭合。
6. 现有基线、全部新增测试、Skill 自测与历史 shadow replay 全绿。
7. 五道 Gate、唯一 Prompt Skill、current locked artifact 和节点级付费授权没有回归。
8. 没有把 Schema PASS、Prompt PASS、页面可读或测试通过写成“真实成片必然提升”。
9. Gate 2 bundle 为精确成员生成可验证 child review，Gate 5 同次原子产出 v2 handoff，没有隐形第六道人审。
10. `canonical_prompt_source_v1`、current surface capability snapshot 与音轨交付证据均能用 ID/SHA 复核。

最后一层“真实视觉效果已被证明更好”，只能在用户授权的受控 A/B、Gate 5 播放审片和用户接受后成立。实施完成与效果验证完成必须分别报告。

## 14. 计划交付顺序

正式开工时按下列批次依次交付，不跨批混改：

1. **Batch 0A**：版本/dual-read/requiredBindings/Prompt 作者硬门 + 三处负向默认的新编译止血 + 两项基线漂移修复；
2. **Batch 0B**：原子方法台账与 Schema；完成后才扩展资产模型；
3. **Batch 1**：统一音频执行计划、人物资产覆盖、眨眼/主动静止完整路由及机械/图片/授权回归；
4. **Batch 2**：五类权威资产、现有 Gate owner 与生命周期；
5. **Batch 3**：导演 IR、canonical Skill 同批适配、Master Profile 逐场 delta 与 compiler 纯机械封装；
6. **Batch 4**：handoff reconciliation、spatial proxy、coverage-driven required bindings 与执行包血缘；
7. **Batch 5**：Gate 条件指标、多因子 root-cause hypothesis 与全部付费入口阻断；
8. **Batch 6**：canonical Prompt Skill 去重收口与 Harness 交叉 fixture；
9. **Batch 7**：历史回放、预注册受控 A/B、promotion / rollback 裁决。

每个批次只在自己的验收全绿后进入下一个；任何实质 FAIL 先修复并重新审查受影响维度，不用多数投票越过失败。
