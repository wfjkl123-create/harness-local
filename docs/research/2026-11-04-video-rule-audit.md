# 视频规则审计与逐镜门禁删除（2026-11-04）

本报告是审计记录，不新增执行规则。范围：项目规则、相关代码、Seedance 2.5 本地技能与手册快照。已按用户“把硬规则删掉”和“想办法把它解决”的授权，删除逐镜误拦并修复重复确认与恢复死锁。下列限制表保留修复前快照以便逐项查看，第6节记录实际处理状态。改了三个直接相关技能文件，未改 Codex 全局 AGENTS，未提交付费生成，未修改历史项目批准与状态。

## 1. 根因、时间与证据边界

**根因：把平台专有 `multi_shots` 参数的可用性，误当作普通提示词多镜生成的必要条件；再把一次复杂项目失败的应对方案推广为通用硬门禁。** 因此即使用户指定20秒多镜，执行者仍被要求重新核查入口，或者拆成逐镜付费单元。这是本地治理与实现的问题，不能归为模型官方要求。

原始失败材料：[2026-08-24复盘](../../projects/breathable-abdominal-shapewear-tvc-001/retrospectives/2026-08-24-conversation-full-postmortem.md)。第21行记录15秒、十二宫格、多镜及纤维物理等混合要求；241–288行记录当时Higgsfield Seedance 2.0入口没有暴露多镜开关；391–405行将问题归为控制架构错误。报告对普通参考图被综合吸收的解释属于推断，不是模型内部事实。第529行明确禁止推广到所有Seedance版本、入口和未来能力。

设计文件 `docs/superpowers/specs/2026-07-12-ai-video-production-harness-design.md` 的“2026-08-24 视频治理 v2 修订”小节包含旧句“否则只能一镜一付费单元”。这说明规则出现在**标记为2026-08-24的修订**中；文档标记日期不是精确写入时间的证明。

Git可追溯记录：P10在 `7ccbee81`（2026-10-19 23:12:17 -0400）、控制合同代码在 `5c96198`（2026-10-19 23:12:19 -0400）批量入库。只能证明当时已存在。定向检索8月22–24日会话未找到确切写入调用；**首次写入时分、当时是否获得对泛化门禁的明确批准，未证实**。

证据支持的归因链：复杂十二镜失败 → 对确定性逐镜控制的担忧 → 把专有参数当作多镜能力代理 → 通用硬拦截 → 新对话反复查入口/拆镜。普通多镜能力、独立逐镜参数控制、成片是否达到创意要求，是三个不同问题。

## 2. 本轮实际删除和保留

- 新增 `prompt_multi_shot` 执行策略；普通提示词多镜不再需要开关或额外多镜例外授权文件。
- 删除2.5 Draft必须单镜的校验，删除Wan普通多镜必须走额外例外授权的门禁。
- 同步P10、P14、操作手册、设计/计划、schema、相关回归测试。
- 只有明确选择平台独立逐镜参数控制的 `platform_multi_shot` 才继续验证该参数写入与读回。
- `single_take`、`segmented_editorial` 及execution-clip/旧Wan单镜专用编译器保留为已选择路线，不能用来宣称模型只能单镜。`loadExecutionClipRouting` 仍含 `lens.maxCount=1` 的旧入口证据假设；它由显式 executionClipPlanPath 触发，并非普通多镜默认路由。lens数量不能证明镜头数量，本轮已修正错误能力推断的报错文案；保留显式选择路线的输入校验，未改已锁定项目。
- 保留节点付费授权、素材使用权限、来源保真、结果验收与防重复提交；本轮不修改这些边界。
- 修改前工作区版本在 `docs/rules/archive/2026-11-04-multi-shot-removal/`，包括已有未提交内容；没有用HEAD覆盖用户工作。迁移原始指纹未改，新增授权修订记录并核对当前SHA。

## 3. Seedance 2.5 限制逐项清单（修复前盘点快照）

以下是**本地规则/实现限制**及**本地手册快照所载限制**，不是本次实时验证的平台能力宣告。代码写有“official”不等于已经重新核实。相互冲突项必须分入口处理，不能取最严者套全部模型。

### A. 通用默认和标准执行器

来源：`docs/rules/production/P04.md`、`P14.md`、`src/services/shared-execution-requirements-service.js`、`src/services/seedance25-standard-execution-service.js`。

| 编号 | 当前限制 | 性质/影响 |
|---|---|---|
| A01 | 默认480p；提高分辨率需当前projectId+scopeId用户原话与来源 | 用户偏好/授权边界；不是模型最高画质 |
| A02 | 标准执行器只接受480p/720p；Draft只480p | 代码硬限；通用2.5模型档案与编辑器另支持1080p，内部冲突 |
| A03 | 普通生成4–30秒有限数值；不接受自动时长-1 | 代码硬限；本地另一手册记载-1，未接通 |
| A04 | 标准执行器只接受9:16、16:9、1:1 | adapter硬限，不代表模型全部画幅 |
| A05 | 默认声音开启；通用关闭例外绑定当前projectId+scopeId | 默认/授权规则，跨scope不自动继承 |
| A06 | 标准执行器generateAudio与enableSound必须同时true | 额外代码硬限，没有接通通用关声例外 |
| A07 | 标准执行器仅mixed2video或singleImage2video | adapter硬限；无此入口的纯文生/首尾帧通路，不等于2.5不支持 |
| A08 | 至少一个输入；singleImage必须恰一图、无视频/音频 | 前半阻断纯文生；后半为模式合同 |
| A09 | 最多30图、10视频、10音频 | operation-profile硬限，来源为旧手册 |
| A10 | 每条参考视频/音频1.8–30.2秒；视频总长、音频总长分别≤30.2秒 | 两类各算，不能误套2.0混合总15秒 |
| A11 | 时长列表数量须一致；总长与逐条求和误差≤0.05秒 | 数据一致性校验 |
| A12 | 素材须locked，精确对应登记、SHA、职责与提示词素材ID | 证据/素材门，不是模型能力 |
| A13 | 禁重复asset ID与相同媒体SHA | 去重硬门；即使创作有意重复也可能阻断，宜单独评估 |
| A14 | narrativePerformance报告须PASS，绑定当前prompt SHA/路径与时长；要求时另有双源VERIFIED_PASS | 流程门；改提示词触发重验 |
| A15 | count=1、searchEnabled=0、autoCompliance=true | 当前执行参数，不是模型全能力 |
| A16 | 默认Seedance2.0 VIP，2.5需明确选择或能力路由 | 模型选择偏好，不是2.5不可用 |
| A17 | 默认不上传参考视频，特殊需求先明确确认 | 成本/输入权限规则；已有明确授权不应重复询问 |
| A18 | 每个节点当前完整提示词、媒体、参数、指纹单次批准；变更失效；不自动付费重试 | 付费授权边界，非多镜能力限制 |
| A19 | 通用frames2video必须两张有序SHA图，不带视频/音频，首尾不能同asset ID | 通用首尾帧模式约束；与A07缺少适配是两回事 |
| A20 | 镜头数合同限定整数1–40 | 本地合同硬上限，非本次查证的平台镜头上限 |

### B. 独立operation规划

来源：`src/domain/seedance25-operation-profile.js`。

| 编号 | 当前限制 | 性质/影响 |
|---|---|---|
| B01 | 所有plan固定PLANNING_ONLY、submissionAllowed=false、UNRESOLVED_LIBTV_MODEL_ALIAS | 历史状态写成常量；与现有2.5执行器冲突，易反复查入口 |
| B02 | native_extend新增4–30秒，源0.01–30秒，结果≤60秒，必填sourceVideo | 本地operation边界 |
| B03 | ultralong为30–180秒 | 独立operation，不能把普通30秒上限套到它 |
| B04 | smart/advanced/video_edit源1.8–30.2秒；必填源、编辑指令、keepList；advanced另要annotation | 本地operation输入门 |
| B05 | 所有operation规划仅480p/720p | 与现有编辑器1080p矛盾 |
| B06 | transition_bridge恰两视频；多宫格需storyboardBinding；白模需whiteModelVideoBinding | 功能专属字段门 |
| B07 | 局部/视角编辑要annotation；绿幕要greenScreenSource；BGM分离要audioKeepList | 功能专属字段门 |
| B08 | 音色需至少一音频；多人需≥2角色绑定；迁移需维度；多语需语言列表；洁净输出需allowedTextAndAudio数组 | 功能专属字段门 |

**不是硬限制**：图片优选8、视频/音频优选各5、主体媒体优选10秒、编辑源优选20秒、编辑图优选5；代码只产生warning，不能据此拒绝生成。

### C. 编辑与项目专用执行器

来源：`src/services/seedance25-video-edit-execution-service.js`、`seedance25-standard30-execution-service.js`。

| 编号 | 当前限制 | 性质/影响 |
|---|---|---|
| C01 | 编辑仅Seedance2.5、video_edit、videoEdit2video；ratio_auto=adaptive，duration_auto=0 | 编辑adapter固定模式 |
| C02 | 编辑0<时长≤30，等于editorialDuration；480/720/1080p | 该入口支持1080，与A02/B05冲突 |
| C03 | 编辑须1–30图、恰1视频、0运行时音频；timingAudioEvidence.runtimeUpload=false | 专用合同；不代表模型不支持音频参考 |
| C04 | 编辑源须派生静音，精确绑定原始来源；enableSound必须true | 专用工作流；用户关声需求在此也被硬拦 |
| C05 | 编辑prompt/narration/media均需locked及当前SHA；精确源职责 | 来源/证据流程门 |
| C06 | standard30固定项目seven-level-buckle-depth-remake-001、30秒、16:9、480p | 历史项目专用，不得推广 |
| C07 | standard30固定9图+1视频+1音频，有audioPlan时音频可0/1；声音true | 历史项目专用 |
| C08 | standard30覆盖30–60秒；003=30–45、004=45–60，005不能替代 | 历史项目来源绑定，非模型限制 |

### D. 本地官方手册快照的上传规格（未实时复核）

来源：`/Users/wangfan/.agents/skills/seedance-2-5-video-director/references/capabilities-and-limits.md`（标记2026-08-16/revision419）；另一全手册在 `/Users/wangfan/.codex/skills/seedance2-prompt-skill/references/16_Seedance2.5参数与功能交互全手册.md`（标记2026-08-07）。

| 编号 | 快照所载规格 |
|---|---|
| D01 | 图像JPEG/PNG/WebP/BMP/TIFF/GIF/HEIC/HEIF；宽高比>0.4且<2.5；边长300–6000；单图<30MB；请求体≤64MB；最多30图 |
| D02 | 视频MP4/MOV、480p–4K；ratio0.4–2.5；边长300–6000；像素409600–8295044；≤200MB；24–60FPS |
| D03 | 视频2–30秒，容差1.8–30.2；最多10条、总30秒 |
| D04 | 音频WAV/MP3、≤15MB、请求体64MB；2–30秒同容差；最多10条、总30秒；支持纯音频参考 |
| D05 | 普通/首帧/首尾/Omni为4–30秒、97–721帧、480/720p；另一快照记载duration也可-1 |
| D06 | 长视频30–180秒；extend源under30、累计60秒；编辑20秒仅建议 |
| D07 | 快照要求超硬限“停止写prompt” | 可先提出适配方案，没必要连创作工作也全停 |

## 4. 其他限制创作、重复确认或死锁候选（修复前原文）

| 编号 | 原文/精确条件及来源 | 问题与建议 |
|---|---|---|
| R01 | P14：“保持PLANNING_ONLY”“不得把2.5计划提交生成”；operation-profile同B01 | 过期运行状态变永久禁令；改为具体入口当前证据与已有执行器路由 |
| R02 | 标准执行器：“generateAudio and enableSound must both remain true”；编辑器也mandatory | 用户明确关声仍无出口；接通明确例外 |
| R03 | P14：“用户说强控制或1:1…默认…modeling_strong_control” | 把效果目标自动等于Blender方法；与P09可选择路线冲突，应按实际需求选控制手段 |
| R04 | 2.5导演Skill:12–20：“first invocation in the current conversation”强制三段教程 | 新对话重复仪式的直接来源；建议仅用户要求教学/首次安装时展示。该Skill本轮只作被审计材料，未执行协议 |
| R05 | P14：“任何需要上传视频的特殊需求，必须先停下询问用户” | 若当前明确使用授权已覆盖仍会停车；应先复用已有授权，只问新增成本/范围 |
| R06 | shared-execution-requirements：画质/关声例外必须同projectId+scopeId | 项目级明确选择难继承，逐节点反复确认；建议明确允许项目级范围并记录适用边界 |
| R07 | P10：“同一根因不得仅换提示词或seed…改变控制路线” | 提示词本身可能是真根因，却被排除为修复；建议以针对已证实根因的实质变化为准 |
| R08 | P11：“每一次…必须…多智能体”；至少两独立路径，复杂固定三条 | 对所有交付固定成本，放大延迟；建议按风险与具体证据缺口配置 |
| R09 | P12门1确定分段/并行；P10/P11又暂定、门2锁定；旧五门与v3合门并存 | 相同选择重复确认；建议明确当前policy适用流程与一次决定的生效范围 |
| R10 | P12：“任何FAIL立即停止未提交任务” | 一个独立任务失败波及全部；建议只阻断依赖失败结果或共享风险的任务 |
| R11 | P14：“模型别名必须通过libtv model search验证” | 未明确精确版本缓存有效期，容易每对话重查；建议复用可追溯证据，异常或版本变化再查 |
| R12 | P14：“连接媒体输入时必须…mixed2video” | 与现有singleImage/frames/videoEdit模式冲突；应按所选模式验证 |
| R13 | P14：“AAC在mixed2video下必在100%处失败” | 单入口历史现象写成绝对规律；限缩证据范围，不能外推2.5 |
| R14 | 双源验证文档：“每一条…最终提示词…必须”；报告绑定prompt SHA，交付前VERIFIED_PASS | 每次微改可能重新依赖在线和Word，任一不可用卡住；建议静态规则版本缓存，当前变更定向校验，动态效果另验 |
| R15 | seedance-tvc-director：固定三创意路线、前三秒钩子/产品异常、禁常规开场 | 导演方法被写成必然配额，限制叙事；建议改为可选择的创作方法 |
| R16 | 同Skill：30秒5–7模块、每模块1–3镜；低运动>2秒必须新状态；同时动作最多2人；物流0.6–1.2秒、反应0.8–1.2秒 | 均为创作节奏偏好，不能冒充模型能力限制 |
| R17 | 同Skill：九宫格确认后才编译 | 与项目已有审核门可能重复；建议并入当前有效审核，不再单独停车 |
| R18 | P14常见镜头4–7/8–15/产品2.5–4秒；其他方法默认15秒7–8镜 | 属建议，不能覆盖用户20秒等明确要求 |
| R19 | execution-clip-routing-service：lens.maxCount=1且无multi_shots，错误称“prove…single-shot” | lens数不是镜头数；显式单镜路线可保留，能力推断应修正，不能默认套普通多镜 |
| R20 | 标准执行器禁止相同SHA素材重复输入 | 防重复有价值，但有意重复引用可能被误拦；建议区分重复上传与同一已上传素材多次引用 |

本表保留原文供追溯；R04/R14–17涉及的三个技能文件已在后续授权范围内修复，见第6节。

## 5. 审查证据与验证

- 反例检查：没有multi_shots开关不推出不支持提示词切镜；一个复杂十二镜失败不推出所有模型只能单镜；本轮也没有依据宣称所有模型均支持任何多镜要求。
- 能力与验收区分：普通多镜路线不声称平台独立逐镜控制；离线20秒三镜编译/画布准备成功不证明生成效果成功。
- 路由检查：director-capability中的legacy source reuse专门判断只决定资产复用，不构成普通多镜禁令；executionClipPlanPath是显式可选路线，未找到把普通多镜自动强制送入它的默认逻辑。
- 基线隔离：自定义Node loader将4个本轮修改的源模块替换为修改前备份，不写生产状态。原全套15失败中14个仍复现，集中于历史项目登记/锁定/校验和；另1个是Wan测试仍期望已删除的额外例外门禁，已将其改为验证普通多镜仍受独立审核要求约束。最新Wan画布修改又触发另一条旧门禁断言，已改为验证无额外例外授权也能准备普通多镜，但不得声称独立逐镜控制或发送不支持的参数。
- 最终相关回归108/108通过（`/tmp/harness-multishot-targeted-final.log`）；e2e 46/46通过（`/tmp/harness-multishot-e2e-final.log`）；完整verify共2736项，2722通过、14失败（`/tmp/harness-multishot-verify-final.log`），对应上述修改前可复现失败。`git diff --check`通过。20秒三镜离线回归不触发live生成。全套现存失败不掩盖、不修改历史项目状态来制造通过。


## 6. 后续授权落实：误拦与死锁修复

触发：用户指出已明确20秒多镜仍反复查入口，要求删除硬门、盘点类似规则并解决。错误判断是把历史应对方法当能力边界、把已有决定当每轮待确认、把风险提示当必须封锁。影响包括拆镜、重复询问、无法按实际根因修复。具体起草者及首次写入时分仍未证实；Git入库作者账号不等于实际起草者。

| 项目 | 已实施结果 |
|---|---|
| R01 / B01 | 删除过期别名未解析和PLANNING_ONLY常量；规划产物仍须具体执行包与节点授权，不能直接付费提交 |
| R02 / A06 / C04声音字段 | 标准与编辑执行器接通明确关声请求，保留到编译、锁定检查、请求与指纹；默认仍开声 |
| R03 | 规则、知识文档与production-readiness一致解除1:1自动强制Blender；明确选建模后的资产、SHA与连续运动验证保留 |
| R04 | 导演技能取消每个新对话首次强制教程；仅教学、安装或示例需求加载 |
| R05 / R11 | 已覆盖的视频用途/费用授权、已验证的模型入口档案可以复用；变化或异常才定向核验 |
| R06 / A01 / A05 | 支持明确project级设置继承，仅在同projectId内；不授予新节点付费权 |
| R07 | 失败记录可绑定生成指纹；同路线的prompt/media/duration/audio定向修复须根因证据与精确新旧指纹。next调度器和提交门均已接通；单改seed无效 |
| R08–R10 | 取消固定多Agent/路径人数配额；按当前policy与已有决定推进；独立任务失败只停止其依赖，保留共享预算/提交不确定性阻断 |
| R12 | 按真实operation选择mixed、singleImage、frames或edit，不把mixed强加所有模式；未新增不存在的adapter |
| R13 | AAC历史失败限定为当时2.0入口兼容经验，不能外推2.5或未来入口 |
| R14 | 同模型、入口、operation、文档版本的双源材料可复用；变化定向重核，当前prompt SHA报告仍重新绑定 |
| R15–R18 | TVC固定路线数、人数、镜数、时长节奏与钩子改可选建议；九宫格并入已有资产审核，不额外停车 |
| R19 | 修正lens元数据“证明单镜”的错误文案；显式execution-clip合同保留，不能作为普通多镜能力禁令 |
| R20 | 保留重复上传SHA/职责冲突检查；同一个已绑定素材可在提示词中多次引用。未将重复引用解释为必须重复上传 |
| 补查R21 | “≥3人+复杂调度/产品物理”由直接BLOCKED降为风险warning；不因群像人数强制改创意或拆段 |

其余表3中的adapter范围、输入一致性、专属operation字段、历史项目来源绑定、默认480p、节点单次付费授权及素材权限仍保留。未把清单中的全部限制一概删除，也未把本地上传规格快照宣称为实时官方能力。时长/画幅/纯文生/首尾帧等adapter缺口仍在表中明列；它们不是所有2.5入口的能力结论。

### 防复发与验证边界

- 行为回归覆盖普通20秒多镜、明确关声、同项目设置继承、同路线修复及调度器恢复，并保留跨项目、旧指纹、seed-only及无授权反例。
- 新增 `npm run audit:rule-friction` 扫描重复确认、创作配额、过期能力结论与死锁句，纯建议不增加生产门。当前扫描4条候选：历史承接表两条、P14禁止重复确认一条为语义误报；P04默认分辨率边界一条保留。
- 扫描范围为项目入口与docs/rules，不覆盖任意代码/所有外部技能；关键词匹配不证明缺陷，也不能保证发现所有坏规则。
- candidate→hard现有学习管道仍要求当前revision的应用及人审，但单例批准本身不能证明跨模型普适；本轮未改该通用机制，不宣称已经彻底防止任何新坏规则。
- 修复前工作区快照在 `docs/rules/archive/2026-11-04-rule-deadlock-repair/`；P10/P14原迁移基线在前轮multi-shot-removal备份，migration保留原指纹并登记授权修订。没有以HEAD覆盖其他未提交工作。

最终测试结果在下一小节记录；不执行live或付费试错，不用更改历史批准/锁定状态来制造通过。

### 最终验证记录

- 相关领域、执行器、设置继承与规则治理回归80/80通过；最后补齐execution-clip路由风险提示及loader反例9/9通过。旧测试的四处硬拦预期同步为WARN，同时断言保留`MULTI_SUBJECT_PHYSICS_OVERLOAD` warning；SHA、参数、覆盖范围等拒绝反例继续保留。
- 工作流回归283/283通过；端到端46/46通过。日志分别为`/tmp/harness-deadlock-final-workflow.log`、`/tmp/harness-deadlock-final-e2e.log`。
- 最新完整`npm run verify`共2755项，2741通过、14失败（`/tmp/harness-deadlock-verify-complete.log`）。失败名称与前轮隔离基线的14项一致：seedance20-standard15-libtv-canvas 3项、seedance25-standard30-libtv-canvas 2项、source-modification-execution-service 5项、source-modification-seedance20 4项；涉及历史包登记、锁定或SHA，不宣称整个仓库全绿。
- `git diff --check`退出码0，无空白差异错误；Git另有`._pack-*.idx`元数据报错，本轮未处理Git存储问题。日志`/tmp/harness-deadlock-diff-check.log`。
- 验证为离线代码、编译和流程检查，未提交付费生成，不能据此宣称实际视频效果已验收，也不能保证其他活跃对话已经重新读取修改后的规则。
