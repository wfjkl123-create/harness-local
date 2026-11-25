# KOC 复刻 Harness 优化与实施记录

日期：2026-09-05  
状态：第三次回读完成；规则、Skill、确定性媒体执行层、画布批次与回插审计已落地

## 1. 目标与边界

把 KOC 口播人物替换从临时项目经验升级为复刻模块的第四条前台控制路线。四条路线为：

1. `storyboard_control`：分镜图控制；
2. `depth_control`：深度视频控制；
3. `native_source`：原视频原生替换；
4. `koc_remake`：只处理说话主角 A-roll，整头匿名、人物替换、原声保留、B-roll 原样回填。

前三条可组合；KOC 是独立端到端路线。建模、白模、首尾帧等继续作为后台高级镜头能力，不扩张为第五个前台入口。

## 2. 第三次回读结果

第三次将本周复盘、可读取任务证据、现行项目规则、四路文档和代码逐项对照。发现并修复一处冲突：旧复盘把“所有段都必须有首帧”写成永久规则，而最新项目决策是首帧由用户选择，且默认多数片段不需要。当前唯一合同为：

- `none`：不制作、不绑定首帧；
- `all_segments`：每段必须有替换好人物的首帧；
- `selected_segments`：只为锁定片段制作和绑定，其余片段禁止为凑资产生成。

其余本周结论无新冲突：A-roll 必须全量；B-roll 不送生成；匿名范围覆盖脖子以上整头但不得扩散；不为凑 15 秒切断连续表演；控制片不改时序、字幕、身体、产品、背景和音频；原声整轨保留；品牌词只做最小范围替换；默认 480P；付费生成必须当前节点完整读回并取得节点级授权；最终以回插覆盖账本、音画同步和源片对比验收。

## 3. 外部 Harness 设计取证与采用原则

本次通过 GitHub 一手仓库核对了四类结构；Twitter/OpenCLI 在当前环境不可用，因此没有把 Twitter 二手观点写成事实依据。

- [OpenAI Agents SDK](https://github.com/openai/openai-agents-python)：采用“角色职责分离、显式 handoff、guardrail、session 和 tracing”的思想，落成 KOC 编排器、准备 Agent、逐段子 Agent 和完成审查 Agent。
- [LangGraph](https://github.com/langchain-ai/langgraph)：采用 durable execution、human-in-the-loop、memory/checkpoint 思想；对每段使用 SHA 绑定检查点，中断后从最后通过节点恢复。
- [Temporal TypeScript SDK](https://github.com/temporalio/sdk-typescript)：采用“确定性工作流负责调度，非确定性媒体任务作为可重试活动”的边界；禁止把对话记忆当执行状态。
- [CrewAI](https://github.com/crewAIInc/crewAI)：采用 event-driven Flow、状态和条件分支思想；准备屏障通过后再 fan-out，而不是从第一步盲目并发。

没有直接复制任一框架。当前项目保留既有本地 Harness、Gate、ledger、artifact SHA、`fast_dag_v1` 和 LibTV 授权边界，只吸收适配本项目的结构原则。

## 4. KOC 固定流程

```text
源片 SHA 锁定
→ 全量 A-roll/B-roll 账本
→ 连续 A-roll 包（每包 <=15s，B-roll 排除）
→ 用户人物身份图
→ 仅脖子以上整头匿名控制片
→ 按用户策略准备可选首帧
→ preparation barrier
→ 每段并行：提示词编译 / 媒体绑定 / 三路预审 / 480P 画布准备
→ 当前节点读回 + 单节点授权 + 生成
→ 源片对比与可用子段裁决
→ 串行回插 / B-roll 保真 / 原声整轨 / 覆盖审计 / Gate 5
```

并行只发生在准备屏障之后。存在显式前后生成状态依赖的片段仍串行；真实付费提交不属于自动 fan-out。

## 5. 已落地的实现

- 前台与领域模型：四路选择、KOC 独占、首帧策略持久化。
- 资产调度：KOC 匿名 A-roll、人物身份图、按策略可选首帧；不自动制造 B-roll 或多余首帧。
- KOC 编排 Skill：`.agents/skills/koc-remake-orchestrator/`。
- Agent 拓扑：准备 Agent、逐段并行子 Agent、完成审查 Agent，以及每个角色的输入、输出和 veto。
- 执行计划编译器：`koc-remake-plan`；只有 A-roll 清单、连续边界、整头匿名、非头部保真、嵌入原声和首帧策略全部通过，才生成并行 DAG。
- 源账本编译器：`koc-source-ledger`；强制全片时间线无缝覆盖，只把 A-roll 送入生成包，并在超过 15 秒时要求已审定的自然断点。
- 媒体准备执行器：`koc-media-prepare`；保留原片嵌入音轨，最多四路并行裁切并执行严格整头匿名，输出逐段 SHA 与审查统计。
- 画布批次执行器：`koc-canvas-batch`；逐段验证三路独立预审、480P、有声、媒体 SHA 和节点指纹，最多四路并行上传及建节点，但绝不执行付费生成。
- 回插执行器：`koc-reinsert`；要求每个 A-roll 都有完整 accepted coverage，支持从废片中登记可用子段，按源时间轴重建并复制整条原声。
- 回插强证明：非替换区间不能只靠来源声明，通过最终片与规范化源片的解码帧 SHA256 对比证明；整轨音频同样以 packet SHA256 证明一致。
- Schema：`schemas/koc-remake-plan.schema.json`。
- 提示词编译：KOC 视为源动作控制路线，但提示词正文仍只能由强制的 Seedance Prompt Skill 产生。
- 生成边界：所有 lane 固定 `480p`、`assistantMaySubmitPaidGeneration=false`、当前节点完整读回和明确授权。
- 复盘文档：已把本周方法、失误、根因和永久规则合并，并完成第三次首帧冲突修订。

## 6. 机器失败关闭条件

以下任一项出现，计划编译直接 FAIL，不创建可并行生成 lane：

- A-roll 清单为空、重复、乱序、重叠或超出源片；
- 单段超过 15 秒，或为凑时长破坏连续表演；
- 片段含 B-roll；
- 旧头身份仍可辨，或匿名不是“脖子以上整头”；
- 匿名影响头部以外像素；
- 音频被拆离、静音或不再是原片嵌入音轨；
- 首帧资产与所选策略不一致；
- SHA、人物身份图或匿名审查证据缺失。

## 7. 后续使用方式

项目选择 `koc_remake` 和首帧策略后，按以下确定性命令链运行；所有写入型命令都先执行 dry-run：

```bash
node src/cli.js koc-source-ledger --input /absolute/path/to/source-ledger-input.json
node src/cli.js koc-media-prepare --project /absolute/project --input /absolute/path/to/media-job.json --dry-run
node src/cli.js koc-media-prepare --project /absolute/project --input /absolute/path/to/media-job.json --execute
node src/cli.js koc-remake-plan --input /absolute/project/work/koc-media/koc-remake-plan-input.json
node src/cli.js koc-canvas-batch --project /absolute/project --input /absolute/path/to/canvas-batch-job.json --dry-run
node src/cli.js koc-canvas-batch --project /absolute/project --input /absolute/path/to/canvas-batch-job.json --execute
node src/cli.js koc-reinsert --project /absolute/project --input /absolute/path/to/reinsertion-job.json --dry-run
node src/cli.js koc-reinsert --project /absolute/project --input /absolute/path/to/reinsertion-job.json --execute
```

画布批次的成功状态只能是 `READY_FOR_USER_CANVAS_GENERATION`，不能冒充已生成。只有回插审计同时通过 A-roll 完整覆盖、非替换区间解码帧哈希和源音频哈希，才可以进入 Gate 5；Gate 5 人审通过仍是最终验收，不被机器 PASS 取代。
