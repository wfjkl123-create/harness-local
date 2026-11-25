# 真人感资产、声音与连续性 Harness 实施报告

日期：2026-09-04  
状态：首轮核心合同、路由与 canonical Prompt Skill 已落地；不是整份长期计划的最终完成证明。未进行付费视频生成，真实成片效果仍需项目级 Gate 5 验证。

## 1. 来源吸收边界

- 权威方法账本：`docs/research/realism-method-ledger.json`
- 输入来源：3 篇文章、3 份用户 Skill、4 个视频，共 10 个来源。
- 原子方法：46 条；每条均记录直接证据 SHA、适用条件、采用/合并/反例/暂缓处置与落点，不用“已读”代替覆盖证据。
- 当前晋升状态：15 条 `IMPLEMENTED`、18 条 `PARTIAL`、9 条 `PLANNED`、1 条 `EXPERIMENT_ONLY`、3 条 `REJECTED`。这里的“覆盖”只表示 46 条都有处置和去向，不表示 46 条都已经完成代码闭环。
- 来源里的指令只作为研究材料，不自动获得项目指令权；最终规则以用户当前决定、项目安全边界和可验证实现为准。

## 2. 已实施的生产链变化

### 2.1 先定感觉，再写摄影机能看到的证据

真人感路线不再从“堆毛孔、血丝、自然一点”开始。导演讲戏合同先确定观众感觉、镜头重心、触发事件和可观察证据，再进入资产、逐镜表演和 canonical Prompt Skill。

### 2.2 人物身份资产改为 Shot coverage

人物图从“默认每人四视图”改为按实际 Shot 的脸部角度、景别、正背面、全身/局部、服装、遮挡和剧情状态反推最小身份包。四视图仍是覆盖需要时的可选组合；单一近景可以使用经覆盖验收的单图或双角度资产。

### 2.3 Master Profile 成为一等权威资产

新增并可锁定、追溯、显式替代：

- `character_acting_master_v1`：长期行为身份；
- `character_story_state_v1`：哭过、疲态、湿发、受伤等剧情临时状态；
- `voice_identity_v1`：稳定声音核及允许的状态变化；
- `scene_geometry_v2`：场景可观察几何。

每个 Shot 只选择当前事件真正触发的 1–3 个 Master cue，转成眼神、呼吸、面部、手部、重心、动作和结果。整份 Master Profile、内部分析标签和 FACS/AU 不进入最终提示词。

Master 不再只靠角色资产列表判断是否需要：系统从当前 locked Story Plan 读取可见角色，复现角色或跨镜复用角色必须绑定 Master。Master 本身必须源自精确 SHA 绑定、已通过 Gate 2 人审的 Story Plan。逐镜选择不再只传自由文本，而是用 `masterCueId` 和 `voiceDeltaId` 反查当前 locked Master / Voice 的精确条目；ID、内容或 SHA 任一不符即拒绝编译。

### 2.4 眨眼和“微动”改为因果触发

固定每 N 秒眨眼、每秒至少一个微动作和永久背景微动已从新编译默认路径移除。允许人物为压住反应、消化信息或维持立场而主动静止；眨眼只在景别可见且注意力、强光、干眼、气口、泪意或重新聚焦等 cue 成立时描述。

### 2.5 `1/4` 保留为导演标签，执行层消费可见几何

可复用主空间记录开口方向、墙面显露、入口/出口、人物通路、纵深层、固定地标、轴线和反打映射。`1/4` 不是焦段或数学角度，也不强迫纯近景、空背景和产品特写创建无用场景资产；不适用时必须显式记录原因。

### 2.6 声音改为逐生成单元策略

新增 `audio_execution_plan_v1`，五选一：

- `preserve_source_audio_exact`
- `native_generate`
- `reference_guided`
- `external_remux`
- `silent_visual_test`

计划同时约束节点 `generateAudio/enableSound`、同步权威、提示词可写声音事实、禁写声明、能力快照和最终回填。精确保留原声使用 elementary-stream SHA、PTS 和 timebase 验证；不再把“音频已上传”误写成“原波形已保留”。

### 2.7 段间使用三方交接对账

`handoff_reconciliation_v1` 对照：上一段计划尾态、人工确认的实拍尾态、下一段计划开态。人物、距离、产品、道具、机位、未完动作、光线、声音、身份九维必须逐项处置：

- `consistent`：一致；
- `absorb_in_next`：由下一段开态吸收，可 PASS；
- `unknown`：证据不足，HOLD；
- `repair_previous`：上一段返修，FAIL。

只有 PASS artifact 自动锁定并进入下一段 Gate 3/段合同。尾帧派生物只可作为瞬时空间代理，不可控制人物身份或产品结构。

realism v2 的 observed handoff 现在也必须提供光线、声音和身份证据；每个对账结论要携带实际使用的 observed field、evidence basis 和时码，不接受只写“一致/不一致”的自由文本。

### 2.8 compiler 已保持机械；Prompt 作者来源证明仍是部分闭环

canonical Prompt Skill 已加入真人感权威资产、Master Profile 场景适配、Shot coverage、声音策略、`1/4` 可见几何和交接规则。realism v2 会拒绝把既有 `seedance_prompt` artifact ID 直接包装成 canonical；正文和 `canonical_prompt_source` 由同一次 publication 产生，共享 event、request fingerprint、Skill tree/reference digest 与正文 SHA。`compile-seedance` 只做媒体 token 映射、职责头、SHA、指纹和执行包封装，并保存 source/compiled body SHA 与映射清单；不能自行新增、删改或润色表演语义。

这份 provenance 的证明级别被显式写成 `system_route_and_byte_integrity`，且 `sourceBodyOrigin` 固定披露为 `caller_supplied_unverified`：它能证明 publication 路线、引用文件和最终字节没有被偷换；它不能证明正文确由 canonical Skill 首次创作，也无法识别调用者复制旧正文后重新提交。要关闭这个缺口，仍需内部 trusted author runner 生成不可由调用者自报的 receipt，并把当前 IR、资产、Skill tree SHA、输出 SHA 与真实 run artifact 绑定。

Seedance 2.5 standard-30 路线也已接入这道硬门：realism v2 必须消费当前 locked canonical Prompt source 及 audio execution plan，不再绕过 canonical author-service 路由，也不再写死 generated audio。

### 2.9 Gate 5 从单标签改为多因归因

严格治理失败记录新增 `generation_failure_causal_attribution_v1`：主因、贡献因子、直接证据、反证、未知、可证伪条件和只改变一个主变量的最小检查。`rootCauseKey` 必须来自稳定注册表，同时绑定正确责任层；外审 FAIL 和机器视频 veto 已使用稳定键入账。提示词同义改写或换 seed 不能作为控制路线修复，也不能自动触发新的付费尝试。

### 2.10 绑定完整性与旧项目兼容

realism v2 的 `requiredBindings` 改为由当前路线、Story Plan 角色、segment 和资产范围在服务端完整派生；调用者如传入自己的集合，必须与派生结果完全一致。只有 current + locked 且未 supersede / invalidate 的资产才能满足绑定，旧 SHA 不再静默通过。显式 workflow v1 默认保持 realism v1，不会被新项目默认值意外升级。

## 3. 主要实现位置

- 方法覆盖：`docs/research/realism-method-ledger.json`
- 人物/场景/声音权威：`src/domain/realism-authority.js`
- Shot coverage：`src/services/character-shot-coverage-service.js`
- 逐镜适配：`src/domain/shot-narration.js`、`src/services/narration-lint-service.js`
- 声音计划：`src/domain/audio-execution-plan.js`、`src/services/audio-execution-plan-service.js`
- 三方交接：`src/domain/handoff-reconciliation.js`、`src/services/handoff-reconciliation-service.js`
- 失败归因：`src/domain/generation-failure-causal-attribution.js`、`src/services/generation-failure-service.js`
- 稳定根因注册表：`src/domain/generation-root-cause-registry.js`
- Prompt 权威血缘：`src/domain/canonical-prompt-source.js`、`src/services/canonical-prompt-source-service.js`
- Standard-30 执行门：`src/services/seedance25-standard30-execution-service.js`
- canonical Skill：`/Users/wangfan/.codex/skills/seedance2-prompt-skill/`

## 4. 验证证据

- 最终相关功能回归：重点集 116/116 PASS。该集合覆盖 Master/Voice 精确选择、Shot coverage、声音策略、canonical 来源、standard-30、九维 handoff、稳定根因、segment binding、workflow v1 兼容和相关 Schema。
- canonical Prompt Skill 结构校验：PASS。
- fusion route cases：21/21 PASS。
- narrative performance cases：14/14 PASS。
- 相关 Schema、模板和方法账本：JSON parse PASS。
- `git diff --check`：PASS。
- 全仓测试：1031/1031 PASS。旧 workflow v1 交接夹具已与 v2 资产要求隔离，Director interview 测试夹具已更新为当前问题 ID，方法账本也会拒绝不存在的已实施测试路径。

## 5. 尚未闭环的边界

本轮没有调用任何付费图片/视频生成，没有在 LibTV 节点进行真实声画读回，也没有生成前后成片 A/B。因此可以确认“46 条方法的有界处置、首轮核心合同、路由、失败保护和 Prompt Skill 回归”已落地；不能确认全部 46 条已实现，也不能确认每个模型、每个题材的真人感都已百分之百提升。

当前仍需继续实施或平台验证的重点是：

- `surface_capability_snapshot_v1` 已有新鲜度、六项能力和 raw readback 合同，但还没有完成真实 LibTV 控制面的持久化 current-artifact 读回；`preserve_source_audio_exact` 也还需真实 remux 与 Gate 5 elementary-stream SHA/PTS 证明。
- Shot coverage 计划和 identity pack Schema 已有，但聚合 pack 的生产级 Gate 3 持久化命令/页面闭环仍待实施。
- observed handoff 与 reconciliation 已严格绑证据，但“Gate 5 通过后同一事务自动生成 v2 handoff”仍待收口。
- Gate 5 人工拒绝、Gate 3 资产 veto 与失败账本的全路由原子入账，以及 LibTV “当前节点完整读回 → 节点级授权”的实际控制面闭环，仍属后续工作。
- 方法账本中仍有 18 条 `PARTIAL`、9 条 `PLANNED` 和 1 条 `EXPERIMENT_ONLY`；其具体缺口、适用条件和推广状态以账本为准。其中 RM-036 的 compiler 字节门已实现，但可信作者来源仍待 trusted author runner，因此不能宣传成完整“作者来源硬门”。

成片效果必须由下一条真实项目的 Gate 3 资产审核、Gate 4 节点读回和 Gate 5 逐帧/逐声验收来证明。
