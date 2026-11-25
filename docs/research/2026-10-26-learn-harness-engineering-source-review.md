# Learn Harness Engineering：源码核查与学习取舍

核查日期：2026-10-26。版本：`a9342ff471f2c0e60be0c08b9f4a7c502df4e442`（本次下载的上游 main 快照）。本报告只研究课程、代码和一手参考；未安装其中 Skill，未应用模板到现有 Harness 项目，未修改现有规则，未创建模型任务、定时器或外部发布。此报告的源码静态核查不等于全项目运行验收。

## 结论

这个仓库适合用来学习“让 Agent 的工作可恢复、可验证、可约束”，但它不是装上即可靠的运行框架。最适合的中文实操路线是先做 **L01–L12 + P01–P06 的小型证据实验**，得到观察记录、功能标准、验证结果和交接记录；掌握后再做 L13–L14 的循环与图。已有 `docs/zh/` 完整中文讲义，重点应放在亲手证明机制起作用，避免再翻译一遍教材。英/中文目录实查均有 14 个讲义页、8 个项目说明页；真实应用代码阶段只有 P01–P06。[课程总表](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/README.md#L446-L478)

课程价值主要在可落地的问题清单：不知道读什么、环境未初始化、上下文断裂、范围漂移、提前完成、验证浅、失败难定位。它对这些问题给出文件与操作习惯；效果仍取决于任务、模型、检查质量和实际采用情况。README “production-grade in minutes”“四个文件便明显稳定”的措辞缺少本仓库中可推广到用户场景的证明，不能当作承诺。[README 快速介绍](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/README.md#L90)；[快速开始](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/README.md#L293-L315)

## 14 讲究竟在教什么

| 讲 | 要解决的问题 | 学完应能做的事 | 一手入口 |
|---|---|---|---|
| L01 | 模型强为何仍会失败 | 把失败拆成目标、上下文、行动、反馈与完成判断；先观察基线。 | [中文原讲](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/zh/lectures/lecture-01-why-capable-agents-still-fail/index.md#L6) |
| L02 | Harness 的组成 | 理解模型周围的工作系统；框架分类不统一，见下文。 | [中文原讲](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/zh/lectures/lecture-02-what-a-harness-actually-is/index.md#L6) |
| L03 | 仓库作为记录系统 | 让代码、需求、决定、状态及证据可发现，并知道权威来源。 | [中文原讲](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/zh/lectures/lecture-03-why-the-repository-must-become-the-system-of-record/index.md#L6) |
| L04 | 短入口与按需阅读 | 用简短入口路由专题材料，避免用一个长文件承担全部知识。 | [中文原讲](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/zh/lectures/lecture-04-why-one-giant-instruction-file-fails/index.md#L6) |
| L05 | 跨会话连续性 | 记录当前状态、已完成事项、阻塞和下一步；用新会话检验恢复。 | [中文原讲](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/zh/lectures/lecture-05-why-long-running-tasks-lose-continuity/index.md#L6) |
| L06 | 初始化独立成阶段 | 先证实环境可运行，再做新功能；启动契约应能复算。 | [中文原讲](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/zh/lectures/lecture-06-why-initialization-needs-its-own-phase/index.md#L6) |
| L07 | 范围与 WIP | 把一次要交付的功能切小，写出边界和完成证据。 | [中文原讲](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/zh/lectures/lecture-07-why-agents-overreach-and-under-finish/index.md#L6) |
| L08 | 功能清单与状态转移 | 用可检查的功能项表达状态；“改为通过”必须带证据。 | [中文原讲](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/zh/lectures/lecture-08-why-feature-lists-are-harness-primitives/index.md#L6) |
| L09 | 提前宣告完成 | 区分代码存在、局部检查通过和用户主路径可用。 | [中文原讲](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/zh/lectures/lecture-09-why-agents-declare-victory-too-early/index.md#L6) |
| L10 | 完整流程验证 | 检查层与层之间的接线；把反馈变成可操作诊断。 | [中文原讲](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/zh/lectures/lecture-10-why-end-to-end-testing-changes-results/index.md#L6) |
| L11 | 运行可观测性 | 保存日志、操作、验证结果，让失败可以定位和回放。 | [中文原讲](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/zh/lectures/lecture-11-why-observability-belongs-inside-the-harness/index.md#L6) |
| L12 | 结束与交接 | 留下可恢复状态、未解风险与后续任务；检查清理副作用。 | [中文原讲](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/zh/lectures/lecture-12-why-every-session-must-leave-a-clean-state/index.md#L6) |
| L13 | 从手动到循环 | 目标、执行者、检查者、外部状态、停止条件及循环成本。 | [中文原讲](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/zh/lectures/lecture-13-loop-engineering/index.md#L6) |
| L14 | 从循环到图 | 显式写出节点、边、状态、路由；再讨论并行、回退和人工节点。 | [中文原讲](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/zh/lectures/lecture-14-graph-engineering/index.md#L6) |

主线可压缩为：**看见失败 → 让依据可读 → 让状态可接 → 把工作切小 → 以结果验收 → 记录和恢复 → 有必要才自动化。** 这是本报告根据讲义顺序做的教学归纳，不是上游额外声称的理论。

## 8 个项目的真实任务与交付

| 项目 | 真正要练的事 | 代码与预期产物 | 核查来源 |
|---|---|---|---|
| P01 基线对照 | 同一个任务在弱/强 Harness 条件下的表现 | 有 `starter/` 和 `solution/` Electron 工程；记录窗口、文档面板、问答面板、数据目录四项的完成与验证，及干预/重试次数。solution 已带产品与规则，不是“模型一定能照提示复刻”的保证。 | [P01 精确契约](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/projects/project-01/README.md#L34-L61) |
| P02 可读工作区 | 加导入、详情、持久化；从仓库恢复下一会话 | 有可执行工程；应交导入/详情/重启恢复证据、架构/产品文档和交接，至少经历两个会话。 | [P02 契约](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/projects/project-02/README.md#L26-L42) |
| P03 连续性与范围 | 一次一个功能，补分块、元数据、索引状态、带引用问答 | 有可执行工程；应交功能清单、初始化与交接文件，并中断后恢复，不能只说“增加跨会话能力”。 | [P03 契约](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/projects/project-03/README.md#L26-L41) |
| P04 反馈与边界 | 先复现大文件分块缺陷，再借日志定位、修复 | 有可执行工程；应交结构化日志、架构检查、长文档的修复前后证据和清单。真实任务比项目目录名 `incremental-indexing` 更广。 | [P04 契约](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/projects/project-04/README.md#L25-L41) |
| P05 角色分离 | 同一个 ConversationHistory 功能，比较单角色、双角色、三角色 | 有一个 starter 和三种独立 solution 变体；它们不是串行升级。应交同任务的运行证据、缺陷/返工记录和统一评分标准。 | [P05 契约](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/projects/project-05/README.md#L33-L49) |
| P06 综合演练 | 在多数功能已存在的应用外搭建工作系统 | 有可执行工程；starter 的主要缺口是 Harness。应交完整初始化/功能/状态/交接/运行日志和真实主路径证据；预置 benchmark 有明显局限，见下文。 | [P06 契约](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/projects/project-06/README.md#L41-L58) |
| P07 自动循环 | goal、timer、maker-checker 三个实验 | 有项目说明及 L13 的 4 份 Markdown 模板；快照实际没有 `projects/project-07/`。原项目说明要求 goal 两版、手动/自动对比、2 小时监控、maker-checker 至少 5 轮；应视为待自行实现的实验。 | [文档声称的代码目录](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/en/projects/project-07-loop-engineering-first-loop/index.md#L11-L18)；[P07 交付要求](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/en/projects/project-07-loop-engineering-first-loop/index.md#L131-L138) |
| P08 显式图 | 把隐含决策画成图，再加并行、回退、人工节点 | 有项目说明，没有独立 P08 应用工程；应交 `graph.md`、节点/边/状态/路由表、并行时间/成本/质量对照及 2 次人工节点记录。L14 另有 LangGraph 骨架，尚未接通模型和真实测试。 | [P08 实验](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/en/projects/project-08-graph-engineering-first-graph/index.md#L26-L66)；[P08 交付要求](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/en/projects/project-08-graph-engineering-first-graph/index.md#L78-L84) |

### 不宜把 checked-in solution 对比当成干净的因果实验

P01 文档明说 solution 已有产品片段和规则。P06 的 solution 也不只是 starter 增加规则，还注明更强验证和持久化证据。如果直接运行 starter 与既有 solution，结果差异可能来自**初始实现和质量的差异**，不能单独归因于 Harness。教学对照若要判断某个机制的价值，应复制同一初始代码、固定同一任务/模型/预算/验收，只改待研究的条件；记录提示词、运行时间、成本、失败和干预。单次对比是案例，不能推出稳定成功率。[P01 说明](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/projects/project-01/README.md#L34-L61)；[P06 差异表](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/projects/project-06/README.md#L48-L54)

P05 的 1.6/5、3.3/5、4.9/5 是仓库提供的评分与版本叙述。本次可核查到评分表、功能比较和修订描述，未发现足以独立复算的完整 Agent 会话、盲评和多次重复设计。可以拿来学习 rubric 与角色分离，不能宣传为“三 Agent 必然从 1.6 升到 4.9”。[P05 对比](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/projects/project-05/README.md#L39-L49)；[三角色评分与修订叙述](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/projects/project-05/solution/plan-gen-eval/evaluator-rubric.md#L23-L80)

## 代码、教学模拟与模板要分开

1. **网站工程可独立构建。** 根 `package.json` 是 VitePress 课程站，`dev/build/preview` 都是文档站命令；这不等于启动 Electron 项目。`lecture:run` 只是 `tsx` 的别名，不是跑全部课程的验收器。[根 manifest](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/package.json#L1-L34)
2. **P01–P06 是 Electron/React/TypeScript 应用工程。** 它们各自有 package.json、启动、类型检查、构建和 Vitest 命令，应在具体 starter/solution 中运行。[P01 manifest](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/projects/project-01/solution/package.json#L1-L29)；[P06 manifest](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/projects/project-06/solution/package.json#L1-L28)
3. **应用问答是本地教学模拟。** P06 的 `qa-service.ts` 用关键词重叠检索、固定 MOCK_PATTERNS、模拟延迟和固定置信度；不是已接入 LLM 的生产 RAG。它适合研究流程接线和证据，不能证明真实问答质量。[QaService](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/projects/project-06/solution/src/services/qa-service.ts#L11-L57)；[检索与回答](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/projects/project-06/solution/src/services/qa-service.ts#L70-L129)；[mock 生成](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/projects/project-06/solution/src/services/qa-service.ts#L186-L204)
4. **讲义 code 目录不能统一视为可运行 Agent。** L01 是硬编码失败模拟；L02 的 minimalHarness 固定 `read_file` 并返回伪造文本，用来解释结构，没有模型调用。[L01 模拟说明](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/en/lectures/lecture-01-why-capable-agents-still-fail/code/failure-pattern-demo.ts#L1-L49)；[L02 极简示意](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/en/lectures/lecture-02-what-a-harness-actually-is/code/minimal-harness-loop.ts#L11-L35)
5. **L13 现成产物是提示词与状态模板。** 4 份分别为 goal、loop-state、maker、checker；未见该目录中的实际循环控制脚本。模板中 coverage、lint 与停止回合数是示例，需要按练习工程已有命令改写。[L13 code 目录](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/en/lectures/lecture-13-loop-engineering/code/)；[goal 模板](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/en/lectures/lecture-13-loop-engineering/code/goal-template.md#L12-L57)
6. **L14 是未完成的 LangGraph 骨架。** `call_model` 抛 NotImplementedError；`tests_pass` 仅检查代码是否包含 `def test`；merge 仅打印，attempts 没有递增输出，也没有业务人工审批实现。checkpointer 是进程内 MemorySaver，不能凭注释就声称进程退出后可恢复。它适合读节点/边/路由结构，运行前仍需补真实模型、确定性测试、持久化、预算/次数停止条件和授权节点。[骨架说明](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/en/lectures/lecture-14-graph-engineering/code/maker_checker_graph.py#L1-L16)；[占位模型与检查](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/en/lectures/lecture-14-graph-engineering/code/maker_checker_graph.py#L30-L71)；[图编译与运行](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/en/lectures/lecture-14-graph-engineering/code/maker_checker_graph.py#L76-L108)

## harness-creator 的作用与边界

它是课程附带的**脚手架 + 结构评分 + 静态报告**工具。`create-harness.mjs` 检测技术栈和 package 脚本，写出 AGENTS/CLAUDE、feature_list、progress、session-handoff、init.sh；默认跳过已有文件，`--force` 会覆盖。它不等于自动维护状态、执行外部审批、证明任务正确或替代现有规则。[SKILL 范围](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/skills/harness-creator/SKILL.md#L14-L76)；[创建实现](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/skills/harness-creator/scripts/create-harness.mjs#L31-L64)

需要准确理解的风险：

- **结构分不等于可靠性分。** scorer 检查文件存在、JSON 字段和英文关键词；没有执行项目验证命令，也没有观察 Agent 是否遵从。这会偏向模板措辞，并可能漏判中文/自定义命名的真实机制，或高估空模板。[评分实现](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/skills/harness-creator/scripts/lib/harness-utils.mjs#L220-L284)
- **benchmark 不是 Agent benchmark。** 自检只在临时目录生成模板并评分；eval coverage 检查样例名称、字段和期望数量，没有把每个任务交给模型。报告自身也说明真正效果要在代表任务上做前后对比。[run-benchmark](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/skills/harness-creator/scripts/run-benchmark.mjs#L24-L44)；[self-check 与覆盖评分](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/skills/harness-creator/scripts/run-benchmark.mjs#L79-L125)；[SKILL 原有保留意见](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/skills/harness-creator/SKILL.md#L65-L76)
- **init 会执行仓库已有命令。** Node 项目的生成命令默认包括 `npm install` 及已发现的 check/typecheck/lint/test/build；通用项目可能只 echo 一句提示便输出“Verification Complete”。须先审命令与当前任务副作用，不能把成功退出当成业务验收。[命令发现与生成](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/skills/harness-creator/scripts/lib/harness-utils.mjs#L143-L209)
- **默认模板可能改变工作习惯。** 模板要求一次一个功能、更新状态、交接并在安全状态提交。这些是可讨论的操作选择，不应未经确认覆盖用户现有授权与状态系统。[agents 模板](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/skills/harness-creator/templates/agents.md#L18-L50)

本次学习应先人工写出最小产物，理解每一项解决什么失败，再在隔离练习目录里试脚手架。当前任务没有安装或应用该 Skill 的必要。

## README 与课程的需校准处

| 上游表述 | 当前证据与判断 |
|---|---|
| 14 讲 / 8 项目 | 讲义、项目文档数匹配；不是 8 个带 starter/solution 的完整代码工程。README 287–288 仍写 13/7，321 写 six，中文项目总览写 7，属于文档未同步。 |
| 五子系统 | README/Skill 用“指令、状态、验证、范围、生命周期”；L02 与设计拆解栏目用“指令、工具、环境、状态、反馈”。两套是不同切法，不宜当成完全同一模型。学习时用问题→机制→证据即可。 |
| 每个 solution 变下个 starter | 对 P01–P06 是总体演进意图，但 P05 三变体不是顺序阶段；P07 缺实物目录；P08 是设计与实验，因此不能按 README 507 一句话机械执行。 |
| 同模型 9 美元/20 分钟 vs 200 美元/6 小时 | Anthropic 一手文章确有该案例，但完整 Harness 还让 planner 扩展了产品范围，时间/成本也大增；它不是等预算、等实现范围的通用成功率实验证明。 |
| 强模型失败“不是模型问题，是 Harness 问题” | 这是过强归因。同一 Anthropic 文章指出模型升级使部分脚手架不再必要、QA 仍有能力上限；具体失败必须看任务、模型、工具和证据。 |

依据：[README 数量旧文](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/README.md#L285-L288)、[six 旧文](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/README.md#L319-L351)、[连续演进文字](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/README.md#L507-L508)、[中文项目总览](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/zh/projects/index.md#L5-L15)、[README 分类](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/README.md#L235-L241)、[L02 分类](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/zh/lectures/lecture-02-what-a-harness-actually-is/index.md#L38-L71)、[设计拆解分类](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/docs/zh/harness-designs/index.md#L1-L5)、[过强归因与案例](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/README.md#L138-L146)。

Anthropic 原始案例与局限复核：相同初始提示词的 solo/full 用时成本确如表列出，planner 随后拓宽了功能，完整系统仍有体验缺陷；新版模型下作者删掉了一些原有结构。因此课程更适合学习实验方法，不宜照搬复杂度。[Harness design for long-running application development](https://www.anthropic.com/research/harness-design-long-running-apps)。早期长任务文章也把结果描述为一组可能方案，并限定 demo 优化于 full-stack web app；它没有证明所有领域、所有模型都需要同一套组件。[Effective harnesses for long-running agents](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents)。

### P06 benchmark 的验收局限

`benchmark.sh` 注释说模拟服务层操作，实际通过复制文件、awk 估计分块、grep 匹配关键词测试，没有调用应用真实服务或 Electron 用户界面。即使通过，也不能代替“导入→索引→提问→核引用→重启持久化”的主路径。时间读取采用 `python3 time.time()` 浮点值，然后放入 Bash 整数算术；这是一处静态发现的执行风险，应以独立运行日志确认，不在本报告中冒称已复现失败。[benchmark 实现](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/projects/project-06/solution/scripts/benchmark.sh#L23-L41)；[模拟索引](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/projects/project-06/solution/scripts/benchmark.sh#L52-L83)；[模拟查询](https://github.com/walkinglabs/learn-harness-engineering/blob/a9342ff471f2c0e60be0c08b9f4a7c502df4e442/projects/project-06/solution/scripts/benchmark.sh#L86-L129)

## 给中文实操路线的优先级

1. **先用一个小任务建立验收尺度。** 讲 L01–L02，用“完成声明 vs 实际行为”的差异开场。第一个产物是行为与证据表，避免先装 Skill。
2. **先会写最小状态，再做跨会话恢复。** 把 L03–L08 组织成“事实在哪、当前做什么、下次怎么接”的两三次练习。只接本课程练习，暂不改真实生产项目。
3. **验收优先于堆规则。** L09–L12 + P04–P06，要求复现失败、运行真实主路径、记录未通过项并完成交接。不要把 rubric 分数当作人验收。
4. **循环是后半程的选择题。** 掌握目标、验收、状态、授权和停止条件后，先手动有限轮 maker-checker；实际需要时再讨论定时触发。P07 的“至少 5 轮”与“至少 2 小时”是原课程实验要求，教学改编可先做短演示，但要标明尚未完成原作业。
5. **图放最后。** 先画实际发生的边，再证明并行/回退/人工节点有价值。图不要求先引入 LangGraph；若将占位骨架改为真实运行，属于新增实现任务。

“学会”的验收建议：用户能自行指出一次失败发生在哪一层，设计一个最小干预，用同任务和证据检查效果；能在新会话只凭状态文件恢复；能解释循环何时停止、什么必须交给人决定。它比“全部页面读完、文件齐全、结构得分 100”更贴近本次学习目标。

## 本报告未覆盖的验证

没有把所有 starter 和 solution 装依赖、跑全部测试或逐一操作 Electron；没有实际进行多轮 Agent 对照实验；没有核实所有教学故事中的百分比、所有产品拆解的当前行为、所有 slash 命令的当前可用性。产品能力和命令会变化，实际教学时应在当前客户端检查；不要仅凭课程里的 `/goal`、`/loop` 语法创建自动化。上述未知不影响对当前快照目录、实现占位及文档矛盾的判断。
