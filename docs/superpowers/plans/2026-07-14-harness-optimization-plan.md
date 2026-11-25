# AI 视频生产 Harness 文档审查与优化计划书

日期：2026-07-14
状态：待人工批准，不代表已实施
审查范围：用户指定的 14 份 Harness / Agent Loop / STORM 文档，以及当前 `feat/ai-video-harness` 工作树

## 1. 反论证与结论

- [INFERRED | 置信度 HIGH] 反论证：当前 Harness 不需要推倒重做，也不需要升级成无人值守多 Agent 系统。现有人工门禁、逐段即时资产、真实视频交接、内容哈希绑定、付费调用防重、失败规则候选转硬规则，已经覆盖多数文章反复强调的核心机制。
- [KNOWN | 置信度 HIGH] 现有规格把“稳定 80 分以上”替换为“人工通过且历史错误不复发”，但没有保存数值评分、维度分数、最低项门槛和校准样本。
- [INFERRED | 置信度 HIGH] 因此仍有真实优化空间，重点不是增加更多生成能力，而是补齐五件事：质量可测、下一步可判定、循环可停止、返工与成本可量化、规则与上下文可定期删减。
- [FRAME | 置信度 HIGH] 推荐路径是“人工主权下的可测闭环”：机器做客观预检、证据整理和候选评分；人工决定通过、偏差接受、规则升级和付费重试。

## 2. 审查方法与证据边界

- [KNOWN | 置信度 HIGH] 14 份文档共 7,217 行、318,068 字节；本次按文件完整读取，并对超长文件分段覆盖，不以标题或搜索摘要替代正文。
- [KNOWN | 置信度 HIGH] 当前 Harness 的真实实现通过源码、Schema、操作手册和测试目录交叉核对；计划中的“缺口”只在代码或状态模型中没有对应机制时成立。
- [INFERRED | 置信度 HIGH] 多篇材料互相转述同一批观点，重复出现不能当作多份独立证据。
- [KNOWN | 置信度 HIGH] `Effective harnesses for long-running agents.md` 与 `Harness design for long-running application development.md` 是本地保存的 Anthropic 工程文章；其余多为教程、二次解读或社交媒体文章。
- [INFERRED | 置信度 HIGH] 本计划采用这些材料中的可验证机制，不采用无法从本地文章独立核验的营销数字，例如“5 倍”“几分钟等于数十小时”。

## 3. 逐文档审查矩阵

| # | 文档 | 完整审读后的独特主张 | 当前 Harness 覆盖 | 计划处理 |
|---|---|---|---|---|
| 1 | 你不知道的 Claude Code：架构、治理与工程实践 | [FRAME] 分层上下文、按需 Skill、低噪声工具、Hook 前置校验、独立子上下文、配置健康检查 | [INFERRED] 部分覆盖：职责映射与少量上下文选择已实现；统一健康检查和上下文审计缺失 | 增加 `doctor`、阶段上下文清单与只读审计 |
| 2 | 思考、体验了两天 Agent Loops… | [FRAME] 只有可检查结果适合循环；视觉生产适合“生成—检查—修改” | [INFERRED] 人工审核闭环已覆盖；可机器检查的质量维度不足 | 增加客观预检和人工评分证据，不自动通过 |
| 3 | 循环工程：14 步路线图 | [FRAME] 四条件测试、停止条件、状态文件、Checker 与 Maker 分离、认知债和安全税 | [INFERRED] 状态、人工 Checker 和权限防线较强；停止预算、经济指标、定期安全审计缺失 | 增加循环政策、成本指标和审计命令 |
| 4 | AI Agent 到底是什么？ | [FRAME] Agent = 模型、工具、记忆、循环；最常见故障是上下文丢失 | [INFERRED] 工具、持久状态与恢复已覆盖；跨会话“下一合法动作”表达不足 | 增加 `next` 与结构化 resume 摘要 |
| 5 | AI船长管理方法 | [FRAME] 环境、入职规则、单 Agent 计划执行验证、标准化后再并行；任务需上下文/目标/范围/约束/验收/报告 | [INFERRED] 规格与状态机覆盖大半；每段开工契约尚未机器化 | 增加 `segment-contract`，不默认上多 Agent |
| 6 | Effective harnesses for long-running agents | [FRAME] initializer、功能清单、progress、每次会话启动检查、单功能增量、E2E 验证 | [INFERRED] 初始化、状态、测试和交付验证已覆盖；启动检查与明确下一动作不足 | 合并为 `doctor` + `next`，不复制软件开发 feature list |
| 7 | Harness 实践：自动制作知识讲解视频 | [FRAME] 分阶段渐进披露、两个人工点、先把第一章做成样板、最小切片修复、幂等生成 | [INFERRED] 人工门禁、第一段顺序生产、定向返工、运行防重已覆盖；首段质量基准未显式固化 | 增加首段基准包和回归样本 |
| 8 | Harness design for long-running application development | [FRAME] Planner/Generator/Evaluator，开工前协商完成标准，主观质量用校准示例变得可评分，按趋势决定微调或换策略，Evaluator 按任务需要调用，Harness 要可删除 | [INFERRED] Planner 与人工 Evaluator 已存在于流程，但没有数值量表、趋势和删减机制 | 本计划的核心来源：质量量表、趋势分流、按需预审、ablation |
| 9 | Harness Engineering 实战指南 | [FRAME] 项目上下文、Skill、护栏、验证、progress 构成最小 Harness | [INFERRED] 当前实现总体已超过该最低线 | 只吸收 `doctor` 与精简规则，不新增重复文档 |
| 10 | Harness Engineering What Every AI Engineer Needs to Know in 2026 | [FRAME] 五类 Harness 产物、三种流派、共同原则、Build to Delete | [INFERRED] 产物、状态和验证已覆盖；没有“哪些机制可以删除”的定期审查 | 增加规则/上下文/工具表面删减报告 |
| 11 | Loop Engineering: The AI skill every builder needs in 2026 | [FRAME] 自动化、worktree、skills、连接器、子 Agent、记忆组成循环；区分单 Agent 与 Fleet、开放与封闭循环 | [INFERRED] 当前视频流程是有人工门禁的开放循环；盲目 Fleet 会放大成本和上下文噪声 | 明确拒绝无人值守 Fleet，保留顺序生产 |
| 12 | Loop Engineering: The Karpathy Method… | [FRAME] 目标—生成—验证—更新状态，随后才考虑编排和并行 | [INFERRED] 基础闭环已实现；缺少质量趋势与策略切换证据 | 增加 attempt 序列和 pivot/refine 决策记录 |
| 13 | Loops 详解：Claude、GPT、Mira… | [FRAME] 只有重复、可验证、可用工具、预算容忍浪费时才做 Loop；先手动、再 Skill、再 Loop、最后调度 | [INFERRED] 当前有人审与付费批准符合该顺序；无需自动定时 | 不增加计划任务，只增加只读审计与显式停止条件 |
| 14 | Stanford STORM Method | [FRAME] 多视角、冲突图、综合、同行审查能暴露盲区；自我审查仍可能有来源偏差和错误关联 | [INFERRED] 可用于重大方案审查，但不能作为同一模型“自证正确” | 仅用于独立审查模板；不进入每次视频生成热路径 |

## 4. 当前 Harness 已经做对、禁止重建的部分

- [KNOWN | 置信度 HIGH] 所有可审核产物使用 `draft → awaiting_review → locked` 或退回返工状态，下游只消费锁定版本。
- [KNOWN | 置信度 HIGH] 人工审核记录绑定提交产物 SHA；锁定媒体还会在下游读取前重新校验文件内容。
- [KNOWN | 置信度 HIGH] 下一段资产必须依赖上一段真实视频生成的、经人工审核锁定的 observed handoff；不能按计划尾帧假装连续。
- [KNOWN | 置信度 HIGH] 上一段结尾站位交接图与本段人物—镜头调度图职责独立，段落资产即时生成。
- [KNOWN | 置信度 HIGH] RunningHub 付费生成先做 package fingerprint 预检，再由人工批准；提交所有权、未知提交状态和重放恢复均有防重逻辑。
- [KNOWN | 置信度 HIGH] 人工反馈先成为 candidate，只有相关修复成功并经人工批准才升级 hard。
- [INFERRED | 置信度 HIGH] 上述能力是本 Harness 的骨架；优化必须增量兼容，不能用通用文章里的“全自动循环”覆盖它们。

## 5. 确认存在的缺口

### G1：80 分目标不可测

- [KNOWN | 置信度 HIGH] 当前规格明确不使用模型自评分，并把 80 分转译为人工通过与错误不复发。
- [INFERRED | 置信度 HIGH] 这避免了虚假精确，但无法回答“80 分是否稳定”“哪个维度拖后腿”“首段和后续段是否同一标准”。
- [FRAME | 置信度 HIGH] 应增加人工主导的版本化质量量表；总分不是唯一门槛，还要有关键维度最低分和一票否决项。

### G2：状态可见，但下一合法动作不够明确

- [KNOWN | 置信度 HIGH] `status` 目前返回项目状态和 `pendingHumanGate`，没有计算所有前置条件、阻塞证据和唯一/候选下一动作。
- [INFERRED | 置信度 HIGH] 新会话仍需要人工翻操作手册判断下一条命令，增加恢复成本和误操作概率。

### G3：没有统一环境与项目健康检查

- [KNOWN | 置信度 HIGH] 当前存在分散的运行时校验，但 CLI 没有 `doctor`。
- [FRAME | 置信度 HIGH] `doctor` 应只读检查 Node、LibTV、登录状态、ffmpeg、密钥存在性但不显示值、目录可写性、未完成事务、陈旧锁、未知提交状态、锁定文件哈希和临时 URL 风险。

### G4：生成循环没有业务级停止预算与策略分流

- [KNOWN | 置信度 HIGH] RunningHub 轮询有最大等待时间，付费生成每次都需人工批准。
- [KNOWN | 置信度 HIGH] 项目层没有记录同一资产/视频连续尝试次数、累计成本、连续同类失败或何时由“微调”切换到“重构上游”。
- [FRAME | 置信度 HIGH] 默认仍禁止自动付费重试；只增加人工批准的预算、警戒线和 `refine / pivot / escalate` 记录。

### G5：返工经验有规则，但没有质量与经济指标

- [KNOWN | 置信度 HIGH] 运行档案可保存任务与输出，规则档案可保存错误与修复。
- [INFERRED | 置信度 HIGH] 当前无法直接得到首轮通过率、每个通过段成本、平均返工次数、错误复发率、候选规则转硬规则成功率和各错误类别占比。

### G6：缺少校准样本、影子预审与回归集

- [KNOWN | 置信度 HIGH] 当前最终审核完全由人工完成，这是正确边界。
- [INFERRED | 置信度 HIGH] 但每次人工都要从零检查，系统没有用已审核案例校准“什么是 80 分”、也不能在提交人工前指出明显的身份、产品、空间、物理或镜头风险。
- [FRAME | 置信度 HIGH] 预审只能运行在 shadow 模式：输出证据与候选分，不得锁定、否决或替代人工。

### G7：规则、上下文和工具只增不减

- [KNOWN | 置信度 HIGH] 当前有规则筛选，但没有过期、冲突、重复、从未命中或已被更强规则覆盖的审计。
- [INFERRED | 置信度 HIGH] 长期只追加规则会制造上下文噪声和互相矛盾，最终削弱 Harness。

## 6. 推荐目标架构

```text
人工批准的段落契约
        ↓
doctor / next：确认环境、证据和下一合法动作
        ↓
按需资产 → 人工锁定 → Seedance 输入包
        ↓
客观预检 + 影子质量预审（不得批准）
        ↓
人工批准付费生成 → RunningHub → 本地证据
        ↓
人工按版本化量表评分与通过/退回
        ↓
通过：真实视频交接；不通过：refine / pivot / escalate
        ↓
指标、候选规则、回归样本、定期删减审计
```

- [FRAME | 置信度 HIGH] Planner 产出段落契约，Generator 执行当前段，机器 Evaluator 做证据预审，人工 Evaluator 保持最终主权。
- [FRAME | 置信度 HIGH] 每个阶段只加载其所需上下文；审核器不共享生成器的“为什么这样做”解释，只读取锁定输入、真实输出和验收量表，降低自证偏差。

## 7. 分阶段实施计划

### Phase 0：冻结基线与迁移约束

**目标**：证明优化不会破坏已有 155 项测试、付费防重和人工门禁。

**拟修改**：

- 新建 `docs/architecture/optimization-baseline.md`
- 新建 `tests/fixtures/quality-baseline/`
- 扩展 `package.json` 的验证命令，但不删除现有 `verify`

**验收**：

- [FRAME | 置信度 HIGH] 现有测试全绿。
- [FRAME | 置信度 HIGH] 旧项目状态无需改写即可运行 `status`、`verify-delivery`。
- [FRAME | 置信度 HIGH] 新字段使用向后兼容默认读取，迁移只在显式命令下写入。

### Phase 1：把“80 分”变成版本化人工质量契约

**目标**：建立可校准、可追踪、不可被模型自评替代的评分证据。

**拟新增**：

- `schemas/quality-rubric.schema.json`
- `schemas/quality-review.schema.json`
- `src/domain/quality-review.js`
- `src/services/quality-review-service.js`
- `src/commands/quality-review.js`
- `templates/project/quality-rubric.json`
- `tests/domain/quality-review.test.js`
- `tests/services/quality-review-service.test.js`

**量表初始结构**：

- [FRAME | 置信度 MED] 人物身份与状态一致性。
- [FRAME | 置信度 MED] 产品结构、材质、穿着关系和卖点表达。
- [FRAME | 置信度 MED] 空间、站位、朝向与段间连续性。
- [FRAME | 置信度 MED] 动作物理、肢体与道具交互。
- [FRAME | 置信度 MED] 镜头叙事、节奏与重点画面达成。
- [FRAME | 置信度 MED] 画面质量、风格与禁止内容。

**关键规则**：

- [FRAME | 置信度 HIGH] 权重、关键项最低分和一票否决项写入版本化量表，由人工批准后锁定；本计划不擅自定死权重。
- [FRAME | 置信度 HIGH] `overall >= 80` 只是必要条件；关键维度低于底线或触发 veto 时仍不得通过。
- [FRAME | 置信度 HIGH] 人工的 `approved/rejected` 是最终决定；分数与决定冲突时必须填写理由，不能静默覆盖。

**验收测试**：

- 锁定视频没有锁定量表版本和人工评分时不能计入“80 分稳定性”统计。
- 模型或非人工 actor 不能创建最终质量批准。
- 修改量表后旧审核仍绑定旧版本和 SHA。
- 总分达标但关键项未达底线时返回不合格原因。

### Phase 2：增加 `doctor`、`next` 与段落开工契约

**目标**：每次新会话都能回答“环境是否安全”“现在能做什么”“为什么不能做下一步”。

**拟新增/修改**：

- 新建 `src/services/doctor-service.js`
- 新建 `src/commands/doctor.js`
- 新建 `src/services/next-action-service.js`
- 新建 `src/commands/next.js`
- 新建 `schemas/segment-contract.schema.json`
- 新建 `src/services/segment-contract-service.js`
- 修改 `src/cli.js`
- 修改 `src/services/project-service.js`
- 修改 `docs/operator-runbook.md`
- 新建相应 command/service 测试

**段落契约最小字段**：

- [FRAME | 置信度 HIGH] 叙事任务、不可改变项、锁定输入 SHA、预期开始/结束状态、当前段资产职责、质量量表版本、允许的生成策略、付费与尝试政策、完成证据。

**验收测试**：

- 任一项目状态要么给出至少一个合法下一动作，要么给出明确阻塞及解除方式。
- `doctor` 不打印密钥或认证头。
- 存在未知 `SUBMITTING` 运行、未完成事务或锁定文件哈希变化时，`next` 不建议再次提交。
- 下一段缺少 observed handoff 时，只建议完成交接，不建议生成下一段资产。

### Phase 3：增加尝试账本、停止条件与成本指标

**目标**：防止“相同输入反复抽卡”和无法解释的成本增长。

**拟新增/修改**：

- 新建 `schemas/attempt-policy.schema.json`
- 新建 `src/domain/attempt-policy.js`
- 新建 `src/services/metrics-service.js`
- 新建 `src/commands/metrics.js`
- 修改 LibTV 与 RunningHub run evidence，记录 attempt chain、费用、耗时、失败类别和策略决定
- 新建 `tests/services/metrics-service.test.js`
- 扩展失败回放 E2E

**策略**：

- [FRAME | 置信度 HIGH] 默认不做自动付费重试；每次视频重试仍需要新的人工付费批准。
- [FRAME | 置信度 HIGH] `refine` 只允许修订已识别的失败层；同类错误连续出现或分数不升时建议 `pivot` 到资产/调度/分段层；证据不足或预算触线时 `escalate` 给人工。
- [FRAME | 置信度 HIGH] 次数和金额阈值必须是项目政策，由人工填写；Harness 不凭空指定业务预算。

**输出指标**：

- 首轮通过率。
- 每个通过分段的生成次数、耗时与成本。
- 按错误类别的返工率和复发率。
- 质量总分与各维度趋势。
- candidate → hard 转化率及 hard 规则再次失效次数。

**验收测试**：

- 达到人工配置的尝试或预算阈值后只返回 `escalate`，不能继续自动执行。
- 同一失败层的修订与上一次输入差异为空时拒绝伪装成新尝试。
- 指标能从既有运行和审核证据重建，不维护第二套不可核验真相。

### Phase 4：影子质量预审与黄金回归集

**目标**：减少人工发现低级错误的时间，同时保持人工最终裁决。

**拟新增**：

- `src/services/shadow-evaluator-service.js`
- `src/commands/evaluate-shadow.js`
- `schemas/shadow-evaluation.schema.json`
- `benchmarks/quality-cases/`
- `tests/benchmarks/quality-evaluator.test.js`

**运行规则**：

- [FRAME | 置信度 HIGH] 第一阶段只做 shadow：输出时间点、帧、观察、未知项、候选分和检查建议；不改变 artifact 状态。
- [FRAME | 置信度 HIGH] 预审器只能读取锁定输入、真实输出、量表和硬规则，不能读取生成器的自我解释。
- [FRAME | 置信度 HIGH] 校准集包含人工已通过、已拒绝和接受偏差的案例；每例绑定量表版本、人工结论和证据。
- [FRAME | 置信度 HIGH] 只有当影子预审与人工在预先约定指标上持续达到阈值后，才讨论是否允许它自动拦截明显技术错误；永不允许自动最终批准。

**验收测试**：

- 同一输入重复评估产生可追踪版本与稳定结构。
- 预审缺乏证据时必须输出 `unknown`，不得补写事实。
- 预审结果不能被 `approve` 或 `verify-delivery` 当作人工审核。
- 回归集能检测已修复硬规则的再次失效。

### Phase 5：上下文、规则和工具表面删减审计

**目标**：让 Harness 随经验增长仍保持低噪声，而不是无限变厚。

**拟新增**：

- `src/services/audit-service.js`
- `src/commands/audit.js`
- `schemas/audit-report.schema.json`
- `tests/services/audit-service.test.js`

**只读审计项**：

- 从未命中、长期未命中、重复或冲突的 hard/candidate 规则。
- 同一阶段重复、冲突或无职责的上下文输入。
- 从未被 CLI 路由或操作手册引用的命令/适配器。
- 过期临时 URL、孤儿运行、无引用输出和失配版本。
- 权限范围、密钥泄漏风险和日志敏感字段。

**验收**：

- [FRAME | 置信度 HIGH] `audit` 只生成报告，不自动删除规则、资产或运行证据。
- [FRAME | 置信度 HIGH] 删除或降级建议必须列出命中历史、替代机制和风险，交人工批准。

## 8. 实施顺序与依赖

```text
Phase 0 基线
   ↓
Phase 1 质量契约 ─────┐
   ↓                  │
Phase 2 doctor/next   │
   ↓                  │
Phase 3 尝试与指标    │
   ↓                  │
Phase 4 影子预审 ←────┘
   ↓
Phase 5 删减审计
```

- [FRAME | 置信度 HIGH] Phase 1 必须先于影子预审，否则机器没有经人工定义和版本化的判断标准。
- [FRAME | 置信度 HIGH] Phase 2 先于更多自动化，否则系统会在恢复点不清晰时扩大执行面。
- [FRAME | 置信度 HIGH] Phase 3 有真实尝试数据后再做 Phase 4 校准，避免拿合成样本自我证明。

## 9. 明确不做

- [FRAME | 置信度 HIGH] 不把整个流程改成无人值守 Agent Loop。
- [FRAME | 置信度 HIGH] 不让模型自评分直接批准资产或视频。
- [FRAME | 置信度 HIGH] 不在项目开始时提前生成所有未来段落的站位和调度图。
- [FRAME | 置信度 HIGH] 不默认并行生成后续段，因为下一段依赖上一段真实结果。
- [FRAME | 置信度 HIGH] 不因为文章提到 Fleet 就默认引入多 Agent；独立 reviewer 只在高价值检查中按需使用。
- [FRAME | 置信度 HIGH] 不自动推广规则、不自动删除规则、不自动支付重试。
- [FRAME | 置信度 HIGH] 不把所有参考资料塞进每次提示词；继续坚持一图一责和阶段按需加载。

## 10. 整体完成标准

- [FRAME | 置信度 HIGH] “80 分”有人工批准的版本化量表、维度分、关键底线和 veto 证据。
- [FRAME | 置信度 HIGH] 每个可恢复状态都有机器计算的下一合法动作或明确阻塞解除步骤。
- [FRAME | 置信度 HIGH] 每次生成属于可追踪 attempt chain，并受人工批准的次数/成本政策约束。
- [FRAME | 置信度 HIGH] 可以计算首轮通过率、每个通过段成本、返工率、错误复发率和规则有效性。
- [FRAME | 置信度 HIGH] 影子预审不能改变状态，人工审核仍是唯一最终质量门禁。
- [FRAME | 置信度 HIGH] 审计能指出规则、上下文和工具表面的冗余，但不自动删除。
- [FRAME | 置信度 HIGH] 原有测试全部通过，并为每个新增故障分支补充单元与 E2E 回放。

## 11. 批准后第一批建议范围

- [INFERRED | 置信度 HIGH] 第一批只实施 Phase 0–2：质量契约、`doctor`、`next` 和段落契约。这批直接提高“新会话可恢复性”和“80 分可解释性”，且不需要先积累大量真实生成样本。
- [INFERRED | 置信度 HIGH] Phase 3–5 应在真实首段和后续段产生审核/成本数据后继续，否则会过早设计指标和校准器。

## 12. 对抗性审查

- [INFERRED | 置信度 HIGH] 最大风险一：量表制造虚假精确。缓解方式是保留人工最终决定、关键项底线、veto 和冲突理由，不把总分当作真实审美本身。
- [INFERRED | 置信度 HIGH] 最大风险二：`doctor`/`next` 变成另一套状态源。缓解方式是只从现有项目文件和运行证据计算，不维护可漂移副本。
- [INFERRED | 置信度 HIGH] 最大风险三：影子 Evaluator 与生成器同源，形成自我认可。缓解方式是隔离输入、记录未知项、用人工案例校准，并禁止自动批准。
- [INFERRED | 置信度 HIGH] 最大风险四：指标驱动系统追求好看的数字而非好视频。缓解方式是同时保留原始人工备注、错误时间点、产品卖点与关键画面达成证据。
- [INFERRED | 置信度 HIGH] 最大风险五：不断增加 Harness 复杂度。缓解方式是 Phase 5 的 build-to-delete 审计，以及每项新增机制必须有可验证故障模式和删除条件。

## 13. [RULES I BROKE]

- [KNOWN | 置信度 HIGH] 无。本文未实施代码、未触发付费生成、未删除历史文件、未以模型自评替代人工。

从第一性原理出发
