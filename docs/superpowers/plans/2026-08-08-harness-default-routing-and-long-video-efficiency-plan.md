# Harness 默认路由与长视频效率优化规划书

日期：2026-08-08  
状态：**用户已批准方案 B；Phase 0–1 已接入，Phase 2–4 正在影子/分阶段验收**  
范围：默认进入 Harness、60 秒以上复刻从 Gate 0 到 Gate 4 的准备效率  
不变约束：保留现有五道审核门；不以删门、降审、少做源片事实核验换速度

## 1. 结论先行

当前 Harness **不是现有条件下的最优解**，有明确、可验证的优化空间；但也不能承诺任何未经实验的改造“100% 正向”。

高置信结论：

1. 默认性问题不是规则写得不够重，而是**入口没有形成代码闭环**。现有 `reference-workflow` 只是一条独立命令；上传附件、项目初始化、Gate 0、Gate 1 与 `next` 没有自动串起来。
2. 五道审核门不是主要耗时。主要耗时来自**错误事实进入整条流水线后的返工**、本可并行任务被逐段串行、成功节点不能稳定复用，以及主对话直接携带大量图片/日志造成反复压缩。
3. 网络与代理确实造成过损失，但现有样本不能支持“它们是主因”。应先加观测，再决定是否调代理、TUN、并发或超时。
4. 不建议现在迁移到 LangGraph、Temporal 或 Prefect。现有代码已有状态机、事务、指纹和部分 DAG 原语；应先在原架构内补齐入口、节点状态、复用、并行和 trace。
5. 推荐采用**功能开关下的分阶段实验**：先观测与默认入口，再做 `fast_dag_v1` 影子/回放；达到质量和速度阈值后才切换默认，不达标则回滚。

## 2. 目标与计时口径

用户目标是：在不损失质量的前提下，把 60–90 秒复刻的提示词和资产准备从半天/一天压到 1–2 小时，并让视频相关创作默认进入 Harness。

为了避免把外部排队或人工离开电脑误算成机器效率，本计划区分三种时间：

- `machine_active_time`：模型、工具和本地程序真实执行时间；
- `human_wait_time`：Gate 页面等待用户审核的时间；
- `external_wait_time`：图片/视频生成、上传、下载和第三方审核等待时间。

首要验收指标定义为：

> 对 60–90 秒 `faithful_remake` / `source_modification`，从 Gate 0 回答入库到 Gate 4 包准备完成，扣除用户离开页面的等待，目标墙钟不超过 2 小时；五道 Gate、原片事实合同、提示词自检、机器/独立审查均保留。

最终付费视频生成与 Gate 5 受模型排队和抽卡影响，单独计时，不能与“提示词和资产准备”混成一个无法归因的总数。

## 3. 事实基线

### 3.1 三条长任务的会话级指标

以下来自本机 Codex 会话 JSONL 中的 `task_complete`、工具事件和文件体积。`active time` 是每轮记录的处理时间之和，不等于连续人工工作时长；自然跨度包含用户等待。

| 样本 | 会话文件 | 完成轮次 | 处理时间合计 | 自然跨度 | 生图完成 | 上下文压缩 | 代理派发 | 会话文件体积 |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| 可怜女人 | `019fcba8…` | 27 | 15.31h | 31.78h | 18 | 63 | 45 | 344MB |
| 兄弟娶妻 | `019fcbac…` | 30 | 21.10h | 73.74h | 69 | 94 | 113 | 433MB |
| 吃排骨 | `019fd530…` | 16 | 5.99h | 22.12h | 9 | 3 | 0 | 103MB |

对应生成图片目录分别约 34MB、127MB、20MB。会话文件明显大于最终图片目录，说明大块图像结果、工具输出和重复上下文进入了会话记录。**这不是说所有字节都直接进入每次模型输入**，但 63/94 次 compaction 已足以证明长线程承受了严重上下文压力。

### 3.2 “吃排骨”项目级基线

可追溯项目：`projects/xingzhiliang-remake-001`。

- 锁定参考片：151.069 秒；最终片：151.023 秒；12 段。
- 从首份 creative brief 到最终零上下文审核约 54 小时 47 分。
- 当前状态：376 个 artifact，其中 245 个 current、131 个 superseded；readiness 为 WARN，不是 phase drift。
- 全片提示词最高版本合计 58 版，理论最小 12 版，多出 46 次迭代。
- 已登记段资产约 119 条，平均约 9.9 条/段。
- S002 出现 12 版提示词、11 版合同和多个被拒视频，最后重新采用旧 v1；这是典型的“改了很多，但没有提高最终采用率”。
- S001/S003 的返工主要源于人物/包/产品接触事实错误和单段物理动作过载；这类审核不能删除，应把纠错前移。
- 至少一次 RunningHub 无安全 taskId 路径造成约 4 小时 04 分人工对账等待；网络是实证瓶颈之一，但不是全部项目的主要解释。

关键证据：

- `projects/xingzhiliang-remake-001/project-state.json`
- `projects/xingzhiliang-remake-001/reviews/segment-001-independent-clean-audit.md`
- `projects/xingzhiliang-remake-001/reviews/segment-003-independent-clean-audit-v4.md`
- `projects/xingzhiliang-remake-001/reviews/final-complete-film-zero-context-audit.md`
- `projects/xingzhiliang-remake-001/runs/runninghub-ea510faa-8b1e-41ed-873d-a7f61f8d28c8.json`

## 4. 根因树

### P0-A：默认路由是“规则”，不是“不可绕过入口”

已知事实：

- `src/services/reference-workflow-service.js` 能判断四种 reference intent；
- 但它只被 `src/commands/reference-workflow.js` 和测试调用；
- `init` 不接收用户请求和附件，不注册 reference video；
- `reference-workflow` 只返回 JSON，不写项目状态；
- `creative-brief` 只校验调用者已经填好的 `referenceWorkflow`；
- 新项目默认仍是 workflow v1，只有显式 v2 才强制 Gate 1/2 新路线。

结果：Agent 必须每次“记得”先运行若干独立命令。指令再长，也不能替代入口代码。

### P0-B：原片事实的 schema 已有，但生产闭环不完整

`sourceFactContract` 已有严格连续时间轴校验；但仓库没有完整的 `adaptive_source_analysis` service，也没有真正执行 `source_comparator_audit` 的对应工作流。错误故事、角色关系和强动作可能先进入 plan，再在资产和视频阶段付出高昂返工。

### P0-C：批编排只覆盖后半段，而且一次只返回一个动作

- `next-action-service` 只选 active/第一条未完成 segment；
- `batch-orchestrator-service` 在 `for ... of` 中遇到第一条未完成段就 `return`；
- `batch-autonomous-runner-service` 单动作 `await`，遇到首个 WAITING 就结束；
- `authorizeDerivedSegment` 要求前段 post-generation PASS，没有充分区分 `canonical_open`、`editorial_cut` 和 `continuous_proxy_handoff`；
- 图片 DAG 虽已存在，但真实 `generate-assets` live 仍逐资产串行。

因此“AGENTS.md 写了可以并行”与“代码真的并行”是两件不同的事。

### P0-D：连续性默认值让多数段天然串行

自动分段没有显式写 `continuityStrategy`；缺失时除第一段外默认要求 observed handoff。这种 fail-safe 对质量有价值，但会让本可独立的段落全部等待前段 Gate 5。

### P1-E：缺少节点级 checkpoint、缓存与增量失效

当前已有若干局部指纹与复用能力，例如 capability manifest、image prompt plan、视频 package fingerprint；但没有覆盖全链的任务键、节点状态和依赖失效规则。结果是：上下文压缩、重启或某个上游改动后，Agent 容易重新扫描、重写和重审整个段。

### P1-F：上下文与 artifact 边界不够硬

已有 `segment-summary` / `segment-context`，但不是长任务默认恢复入口。主协调线程仍可能携带完整历史、图片结果、长日志和旧版 prompt；这造成压缩、恢复失真和重复探索。

### P2-G：目录全扫与全局 owner 随项目增大放大成本

批规划会反复顺序读取全部 `reviews/*.json` 与 `runs/*.json`；长项目循环调用时会趋近二次扫描。LibTV 图片、视频和外部审核还存在全局 owner/不确定状态，独立 segment 也会互相阻塞。

### P2-H：网络是局部实证瓶颈，尚不能先动代理

样本确认了上传、下载、taskId 对账造成浪费；但线程同时存在事实返工、版本膨胀、串行编排和上下文爆炸。没有 trace 前先换代理或调并发，很可能只把较小瓶颈变快。

## 5. 不应删除的质量工作

- 五道人工 Gate；
- faithful remake 的自适应原片分析、无缝时间轴和强动作证据；
- Gate 2 前的 source fact contract；
- canonical 人物、产品、场景与尾态连续性；
- Agent 自检 → 机器/独立审查 → 人审；
- 付费视频指纹、一次性提交和不确定性门；
- Gate 5 与最终成片连续性审核。

提速原则不是“少检查”，而是：**检查一次正确事实，锁定后复用；让独立工作并行；只有依赖真正变化的下游才失效。**

## 6. 三套方案

### 方案 A：只修默认入口与观测

范围：trace + deterministic ingress router + 默认 workflow v2 + 路由 fixture tests。

优点：风险最低，能直接解决“不主动走 Harness”；很快得到真实时间分解。  
缺点：对 60 秒以上长视频的速度改善有限，无法达成 1–2 小时目标。  
适用：只愿意做保守小改。

### 方案 B：分阶段 Fast DAG（推荐）

范围：方案 A + source-fact 闭环 + 节点 checkpoint/fingerprint/cache + ready-action 集合 + 受控 fan-out/fan-in + wavefront + context 轻量恢复；全部先置于 `fast_dag_v1` 功能开关。

优点：直接命中本地证据中的主要瓶颈；保留五道 Gate；可以按节点回滚和对照。  
缺点：需要新增任务状态/索引与并发测试；不能未测即切默认。  
适用：目标确实是把长视频准备压到 1–2 小时。

### 方案 C：迁移到 LangGraph / Temporal / Prefect

优点：现成的 DAG、checkpoint、HITL 和 trace 抽象。  
缺点：迁移成本大，现有审批、指纹、事务、LibTV 适配都要重接；框架层会增加新的调试面。  
结论：**当前不推荐。** 只有本地最小原语在 240 段规模或跨机器恢复上仍无法满足需求时再评估。

## 7. 推荐目标架构

1. **统一入口 `start/intake-video`**
   - 输入：请求文本、附件 MIME/路径、显式 opt-out；
   - 输出并持久化：`routeDecision = { policyVersion, harnessRequired, reason, referenceIntentStatus, inputIds }`；
   - 规则优先级：明确不走 / 普通问答 / 纯研究 / 单独解释 → bypass；否则视频附件或视频创作/AI 生成意图 → Harness；
   - 上传视频只表示进入 Harness，不自动把视频升级为 source authority。reference role 不明时仍在 Gate 0 问一个问题。

2. **Gate 1/2 作为全局 barrier**
   - Gate 1 锁方向、分段原则、资产上限、并行策略；
   - source-authority 项目在 Gate 2 前一次性完成全片 source fact；
   - Gate 2 锁定全片 story/shot/continuity strategy，避免每段重新理解故事。

3. **Gate 2 后建立显式任务 DAG**
   - 全局一次：canonical 人物、产品、场景、视觉基准；
   - 分段并行：音频精裁、深度/端点、segment-specific 资产、prompt IR、lint、预审；
   - `continuous_proxy_handoff` 保持前序依赖；`canonical_open` / `editorial_cut` 可并行；
   - Gate 3、Gate 4、Gate 5 是 fan-in barrier，不新增 Gate。

4. **节点级 durable state 与内容指纹**
   - 状态：`queued/running/succeeded/failed/blocked`；
   - 记录：输入 SHA、技能/模板版本、代码版本、模型参数、输出 SHA、attempt、错误类型、开始/结束时间；
   - `taskKey = SHA256(taskType + normalizedInputs + sourceFactSHA + storyPlanSHA + skill/templateVersion + model/params + codeVersion)`；
   - 恢复只跑 dirty/failed；成功且输入未变的 immutable 节点不重做；
   - 生图缓存表示“复用已锁定图片文件”，不表示重新请求模型可得到相同随机结果。

5. **受控并行与 wavefront**
   - 文本/分析 lane 可以多并发；图片重 lane 先从 1–2 并发开始；
   - 共享上游 FAIL 时取消尚未开始的下游；
   - 某段等待 Gate 4/视频生成时，下一独立段继续做所有不依赖尾帧的免费准备；
   - 付费视频仍按当前 Gate 4/一次性指纹规则，不因 DAG cache miss 自动提交。

6. **上下文轻量化**
   - 主协调者只读取 creative brief、source fact、current story/shot、当前 Gate、依赖 hash、失败摘要和下一节点；
   - worker 直接落 artifact，只返回 `{id,path,sha,status,summary}`；
   - 图片、长日志、失败候选、旧 prompt 不回灌主线程；
   - Gate 5 后自动生成 segment summary，恢复时默认读 summary/context。

7. **trace 与关键路径**
   - 层级：project → gate → segment → task → external call；
   - 指标：queue、active compute、external wait、human wait、retry wait、TTFT、cache hit、输入/输出 token、artifact bytes、error class、critical-path；
   - 只有 trace 显示 external wait/retry 主导时，才对代理、TUN、超时或并发做单变量 A/B。

## 8. 分阶段实施计划

### Phase 0：只加观测，不改行为

- 增加 trace schema、span writer 和长项目 benchmark 命令；
- 用“吃排骨”做离线回放基线；
- 输出关键路径、重复任务率、人工/网络/模型等待比例。

通过条件：旧行为与全部测试不变；trace 丢失不能阻断生产。  
停止条件：观测本身显著增加调用次数、上下文或文件扫描。

### Phase 1：确定性入口与默认 workflow v2

- 新增统一 intake 命令/service；
- 视频附件自动登记为 reference input；
- route decision 写入项目状态，`next` 可恢复；
- 默认 v2，v1 只作为显式 legacy；
- 把 reference role、视觉控制和 source-fact readiness 接入 `next`。

通过条件：fixture 路由 100% 符合用户规则；普通问答/研究/解释不误触发；视频任务无法绕过 Gate 0。  
停止条件：出现高频误触发，或老项目无法显式 legacy 恢复。

### Phase 2：原片事实一次正确

- 实现 `adaptive_source_analysis` artifact/service；
- 自适应采样：普通段低频、强动作 4–8fps/逐帧；
- 实现 source comparator audit；
- 台词 hash、动作 row、角色/物体状态差异硬拦；
- 重跑前必须写“相对当前采用版要改善的可观察指标”。

通过条件：历史 S001/S003 错误能在 Gate 2 前被阻断；源事实 coverage 100%。  
停止条件：事实分析把创意推断冒充可见事实，或把所有素材一律逐帧导致成本反弹。

### Phase 3：`fast_dag_v1`、checkpoint 与缓存

- planner 返回所有 ready action，而不是第一条；
- continuity strategy 变成显式依赖；
- 接入现有 image dispatch DAG；
- task key、节点状态、增量失效和 preflight 复用；
- 先离线 replay，再 shadow，不立刻切默认。

通过条件：相同输入恢复时成功节点零重跑；独立段可并行；连续段仍严格串行。  
停止条件：旧 approval 可重放、同一节点重复提交、失败节点污染无关分支、质量检查缺失。

### Phase 4：上下文与索引优化

- segment summary/context 成为默认恢复入口；
- worker 只回轻量引用；
- runs/reviews 建增量索引，减少反复全量扫描；
- owner 从全局逐步收窄到安全的 canvas/segment/node 域。

通过条件：60–90 秒样本 compaction ≤5；状态恢复不再读取完整 artifact 历史；4/40/240 段性能测试无明显 O(N²)。  
停止条件：索引与事实文件不一致，或 owner 缩小后出现重复提交风险。

### Phase 5：仅在 trace 支持时优化网络

- 错误分 transient/permanent；
- 只在单一执行层对幂等 transient 调用做最多 2 次指数退避 + jitter；
- 付费/非幂等提交没有幂等键时绝不自动 retry；
- 对代理节点、并发、上传、下载做单变量 A/B。

## 9. 验收指标

### 默认性

- 用户明确的视频创作/AI 生成或视频附件任务，Harness 入口覆盖率 100%；
- 普通问答、纯研究、单独解释和显式 opt-out 误触发率 0%；
- 有视频但用途不明：进入 Harness Gate 0，只问 source authority vs inspiration，不擅自复刻。

### 速度

- 60–90 秒样本 Gate 0 回答后到 Gate 4 包：目标 ≤120 分钟（扣除 human wait）；
- 提示词迭代平均 ≤2 版/segment；
- 相同输入恢复：成功节点重跑数 0；
- 上下文 compaction ≤5；
- 重复 artifact/task 比率相对“吃排骨”降低 ≥70%；
- 关键路径与等待类型可解释，不再只报总时间。

### 质量与安全

- 五道 Gate 数量、顺序和责任不变；
- source fact 时间轴/台词/动作覆盖 100%；
- 现有质量 rubric 不下降；
- 付费重复提交 0；
- stale approval 重用 0；
- 所有 current artifact 输入/输出 SHA 可追溯；
- 全量 `npm run verify` 通过；新增路由、DAG、恢复、并发、240 段规模测试通过。

### 付费测试

- 结构优化先用离线回放和图片/提示词测试；
- 只有免费验收通过且真实生成结果仍是未知时，才使用 1–2 个付费视频测试；
- 两次测试必须分别绑定精确 fingerprint、改进假设和停止条件，不对同一 fingerprint 自动重跑。

## 10. 回滚与停止规则

- 所有新执行路径在 `fast_dag_v1` 功能开关后；legacy 路径保留；
- 不修改已完成项目的 canonical artifact；只做复制/回放/影子指标；
- 任一质量指标下降、路由误判、丢 checkpoint、重复提交、旧审批复用或依赖污染：立即关闭 flag；
- 若同一 60–90 秒样本速度改善不足 30%，不切默认，重新归因；
- 不用“代码写完”“测试通过”冒充“生产效率已提高”，最终必须有同样本 replay/canary 对照。

## 11. 已运行验证

本次只读诊断实际运行：

- 三条 Codex 会话 JSONL 的 turn、duration、TTFT、image generation、compaction、tool/agent 事件统计；
- `audit-project-readiness` 对 `xingzhiliang-remake-001`：WARN，stored/derived phase 均为 `delivery_preparation`，376 artifacts / 245 current / 131 superseded；
- 9 个相关测试文件：43 pass / 0 fail，覆盖 reference route、Gate 1 持久化、workflow v2 next、batch 在用户画布停止、图片 lane 规划和 segment summary。

这些测试证明当前串行实现按既定规则工作；**没有**证明附件自动进入 Harness、跨段 DAG、真实图片并发、节点恢复或 60–90 秒 1–2 小时目标已经实现。

## 12. 外部经验与采用边界

- OpenAI Agents SDK：规则清楚时，代码编排比 LLM 自由编排更确定；独立任务可以并行。  
  https://openai.github.io/openai-agents-python/multi_agent/
- Anthropic：routing、prompt chaining、parallelization 是可组合工作流；应从简单模式开始。  
  https://www.anthropic.com/engineering/building-effective-agents
- LangGraph：fan-out/fan-in、checkpoint、interrupt/resume 可共存；借鉴原语，不等于现在迁移框架。  
  https://docs.langchain.com/oss/python/langgraph/use-graph-api  
  https://docs.langchain.com/oss/python/langgraph/persistence
- Anthropic context engineering：compaction、结构化 note 和清理陈旧 tool result 能控制长任务上下文。  
  https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents
- Bazel / Prefect：按输入、代码和参数形成内容指纹，命中则复用；创意生图只能复用已锁定原文件，不能假设随机生成可复现。  
  https://bazel.build/versions/7.1.0/remote/caching  
  https://docs.prefect.io/v3/concepts/caching
- AWS：多层、无上限、非幂等重试会制造 retry storm。  
  https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_mitigate_interaction_failure_limit_retries.html
- OpenTelemetry：用父子 span、时间、状态和事件构建可解释关键路径。  
  https://opentelemetry.io/docs/specs/otel/trace/api/

## 13. 待用户决定

推荐批准**方案 B 的分阶段实验**：先实施 Phase 0–1；通过后继续 Phase 2–4 的 feature-flag replay/shadow；达到验收阈值后，再单独决定是否切换生产默认。Phase 5 只有数据支持才做。

可选：

1. 批准方案 B 分阶段实验（推荐）；
2. 只批准方案 A（观测 + 默认入口）；
3. 保留规划，不改 Harness。
