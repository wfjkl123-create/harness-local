# ExecutionLedger v1

ExecutionLedger 是付费视频执行的权威状态转换记录，不替代现有业务事实文件：

- `project-state.json` 继续表示当前项目与 artifact 状态；
- `runs/`、`reviews/` 和 `deliveries/` 继续保存完整原始证据；
- `traces/` 继续是允许丢失的性能遥测；
- `ledger/events/` 只保存对上述证据的最小引用和已发生的状态转换。

## 存储合同

- `ledger/events/<event-id>.json`：不可变事件。事件 ID 由 `projectId + idempotencyKey` 确定，内容带 SHA-256。
- `ledger/head.json`：最后连续序号和事件 ID。
- `ledger/projection.json`：可从全部事件重建的只读摘要，不作为付费授权依据。

业务记录、事件、head 和 projection 必须通过同一个 `commitJsonTransaction` 写入。事件写入失败时业务状态转换也失败；这与 fail-open 的 execution trace 不同。

## 历史项目

历史项目第一次产生新事件时先写 `ledger.bootstrap`。它只声明“这是当前项目快照的观察起点”，`facts.observationOnly=true`，不能证明此前 Gate、生成或交付已经发生。系统不根据文件存在推断历史成功。

## 只读状态面

CLI 与 Harness Studio 共用 `readExecutionLedgerStatus()`：

```bash
node src/cli.js ledger-status --project "$PROJECT"
```

Studio 项目详情包含同一份 `executionLedger`，并提供 `GET /api/projects/<slug>/execution-ledger`。返回值会校验事件哈希、连续序号、head 与可重建 projection，并给出生成前检查、付费授权、生成提交、生成结果、Gate 5 和最终交付六段漏斗。

该读取不会调用 `recoverJsonTransactions()`，不会补写 bootstrap、重建 projection 或改变业务状态。发现待恢复事务时返回 `consistency=pending_recovery`；发现事件/head/projection 不一致时返回 `consistency=inconsistent`。`not_observed` 只表示账本观察范围内没有对应事件，不表示项目失败；历史 bootstrap 之前的状态仍是未知。

## 跨项目观察基线

CLI 和 Harness Studio 还可以把同一项目根目录下的执行账本聚合成只读观察基线：

```bash
node src/cli.js ledger-portfolio --projects-root "$PWD/projects"
```

Studio 首页“执行观察基线”读取 `GET /api/execution-ledger/portfolio`；`GET /api/projects` 也返回相同的 `executionPortfolio` 摘要。团队模式下只聚合当前成员有权访问的项目，不泄露其他项目的名称或状态。

基线分别报告可读项目、已初始化账本、可进入聚合的 consistent 账本、未覆盖旧项目、待恢复事务、不一致账本和不可读项目，并汇总六段漏斗。所有成功、失败、Gate 5 和交付计数只来自已验证、已初始化且 `consistency=consistent` 的账本；待恢复、不一致或不可读项目只进入风险清单，不进入事件总数与漏斗。未覆盖旧项目不会被算作失败。事件数不能解释为项目成功率。

聚合扫描不会调用 `recoverJsonTransactions()`，不会补写历史、创建 bootstrap、修复 projection、提交生成或消费付费授权。若某个项目状态损坏，它只以受限错误码进入未知项，不会中断其他项目的观察。

## 历史项目离线重放

`historical-replay-baseline` 补足旧项目无执行账本的覆盖缺口。它用 `project-state.json`、`reviews/`、`runs/`、`ledger/events/` 和 `deliveries/` 中的结构化时间戳确定时间窗活动集合，再对每个入选项目读取全生命周期证据。这样可以纳入“较早创建、但在窗口内继续推进”的项目，同时避免把文件系统 mtime 当业务事件。

输出分层为：产物登记、机器视频 PASS 且媒体 SHA 未漂移、最终剪辑媒体 SHA、当前 Gate 5 审核、最终交付。上层不能由下层推断：有视频文件不等于可播放，机器 PASS 不等于用户接受，分段接受不等于整片接受。没有观察到的阶段保留为 `not_observed`；历史错误与付费审批包无法精确绑定时，`hardErrorRate.status=unknown`。

重放默认不写项目。显式给出 `--report-dir` 时只原子写入两个派生产物：`harness-historical-replay-<from>_to_<through>.json` 和同名 Markdown；再次运行会更新这两个报告，但不会改变任何 Harness 项目证据。

### 旧证据适配器

`legacy-evidence-adapter` 对时间窗活动集合中的旧文件建立只读归一化候选。每条候选只有三种状态：`verified` 表示本地来源、反向绑定与 SHA 一致；`partial` 表示只能证明部分事实；`invalid` 表示合同或字节已经冲突。所有报告固定 `writebackEligible=false`。

适配类型包括付费批准、无 taskId 的生成运行记录、真实 provider task、生成输出、机器视频审计、Gate 5、最终剪辑和最终交付。真实平台任务必须有合法 `taskId`；`RECONCILED_NOT_SUBMITTED` 独立归入 `generation_run_record`，绝不增加平台任务数。适配器不会生成 bootstrap、事件、head、projection 或 v2 观察回执；若未来需要回填，必须另行设计审批和不可变迁移事务。

### 影子漏斗投影

`shadow-funnel-projection` 只消费旧证据适配器的候选，并再次执行跨阶段链路约束。审批包存在、审批被 run 消费和拥有真实 provider `taskId` 是三个独立层级；输出必须与同一 run/task 绑定，机器 PASS 必须绑定该输出 SHA，Gate 5 必须绑定同一 current media SHA，最终剪辑和交付还必须继续绑定同一接受链。重复候选按语义身份去重，不增加计数。

投影输出每级计数、明确的上一步分母和转化率。上一步分母为零时转化率为 `null`；所有 partial、invalid、重复或断链候选进入 `exclusions` 并保留原因。投影固定 `writebackEligible=false`，不会创建 ExecutionLedger 事件、修复项目状态或触发付费任务。历史重放报告内嵌同一投影，专用 CLI 另行输出 `harness-shadow-funnel-<from>_to_<through>.json/.md`。

## v2 权威观察指标

ExecutionLedger v1 事件继续原样有效，不会迁移或回填。v2 新增 `execution_observation.recorded`，只记录明确测量并绑定以下两层证据：

1. 一份项目内 `execution_observation_evidence` 回执，包含与事件完全相同的时间、费用、成片时长或失败根因；
2. 回执列出的原始来源文件及每个文件的 SHA-256，例如 execution trace、平台账单/用量回执、媒体探测报告或失败审核记录。

每条观察还必须给出 `subjectId`，并与一个原始来源引用 ID 完全一致。同一 `subjectId + scope + stage + 指标类型` 只能登记一次，防止同一生成、账单、成片或失败被重复计数。

使用模板创建回执，替换所有占位值和 SHA 后再登记：

```bash
cp templates/project/execution-observation-input.json "$PROJECT/reviews/execution-observation-input.json"
node src/cli.js record-execution-observation \
  --project "$PROJECT" \
  --input "$PROJECT/reviews/execution-observation-input.json"
```

命令会核验回执文件本身与传入内容完全一致、全部来源文件位于项目内且 SHA 未变化，然后用同一事务追加 v2 事件。输入不一致、来源缺失或 SHA 变化时 fail closed，不会产生部分账本事件。

支持的观测维度：

- 时间：机器执行、平台排队、人工等待；三者分别记录，不能根据事件时间差倒推。
- 费用：人民币、美元、额度或任务数；`actual_billed`、`actual_consumed`、`usage_derived` 和 `estimated` 分栏，不能跨单位或跨证据等级混算。
- 媒体：生成输出时长或最终交付时长；只有 `final_delivery` 进入每成片分钟分母。
- 失败：提示词事实/资产引用、资产缺失/错绑/多做、参数不支持、漏镜/错序、人物/产品/场景漂移、连续性、技术输出、未知提交和用户创意退回等受控类别，同时记录责任阶段、最小回流阶段和免费/付费重试类型。

跨项目“实际成本 / 成片分钟”只统计同时具有实际费用证据和最终交付时长证据的项目；推导值与估算值不会进入。付费返工率只称为“观察到的付费返工”，没有 v2 回执不能被解释为零。

### 受信自动派生

已存在规范化来源时，不必手写 v2 回执。先复制派生请求模板并执行只读预检：

```bash
cp templates/project/execution-observation-derivation-input.json "$PROJECT/derivation-input.json"
node src/cli.js derive-execution-observation \
  --project "$PROJECT" \
  --input "$PROJECT/derivation-input.json" \
  --dry-run
```

`--dry-run` 会读取并核验来源；最终交付时还会运行本地 `ffprobe`，但不会恢复事务、创建回执、初始化账本或修改任何项目文件。返回 `status=READY` 后，去掉 `--dry-run` 才会把派生来源、v2 回执、事件、head 与 projection 放入同一个本地 JSON 事务。

当前只接受七类确定性来源：

- `execution_trace_timing`：执行时间。trace 必须已经结束，并在 `metadata.authoritativeObservation` 中显式声明完整采集字段、统计口径、scope、stage 与 segment。没有声明时，默认的零值按“未采集”处理并拒绝派生。
- `video_audit_media`：生成输出时长。请求给出 `reportPath`；系统同时校验 `video_audit_package` 报告 SHA、对应 `SUCCESS` run 对该报告的反向绑定，以及 run/report 共同绑定的视频 SHA。
- `final_delivery_media`：最终成片时长。系统读取 `COMPLETE` 最终交付回执，校验交付视频 SHA，用本地 `ffprobe` 建立媒体探测证据。
- `external_audit_cost`：独立外审费用。只接受 `independent_external_model_audit` 的 `SUCCESS` run、精确的人审授权和 provider report 三方 SHA 绑定；USD 必须是 `actual_billed_usd`，Credits 必须与授权的 `actual_consumed_credits` 或 `usage_derived_consumed_credits` 分类一致。列表价估算不能冒充账单。
- `generation_failure`：结构化生成失败。只读取 `runs/generation-failures/` 中单次失败对应的不可变记录；记录必须明确类别、责任阶段、最小回流阶段和 `retryKind`，系统不从自由文本或文件数量猜测根因。
- `gate5_rejection`：人工创意退回。精确绑定 `reviews/<reviewId>.json` 和被审 `video_segment`/`final_edit` 的 SHA；只有人审显式填写结构化根因时才会派生，低分和自由文本不参与猜测。

- `human_review_wait`：给出 `reviewId`，读取已持久化的人类审核 `waitTiming`，核对请求ID、版本、提交SHA、决定时间与elapsed以及当前登记和实际媒体SHA。适用于创意、故事、资产与Gate5的明确人审类型；系统决定、旧记录缺时间和未知不写零。普通批准、拒绝和带证据决定在原项目锁释放后尽力自动派生，失败不会改变审核结果。可经现有 `derive-execution-observation` 命令重试；已换版本、请求或媒体漂移时不追认旧记录。Gate4画布自行操作不在此覆盖内。

`human_review_wait` 以请求ID固定回执和幂等键，不按review ID或新哈希另开一份；同请求不同决定/修改过的审核文件会冲突报错，不覆盖原证据。`humanWaitMs`在这里是提交审核到决定的**累计请求等待**，包括离线休息，既不是通知送达后等待，也不是主动看片工时。并行请求可重叠，不能把这些间隔之和当作项目墙钟耗时；账本不自动推断重叠扣除或关键路径。崩溃发生在审核已提交但观测尚未写入之间时，可用原review ID重试派生，仍必须通过当前证据校验。

严格项目的被拒 artifact 会保存 `rejectedByReviewId`。直接修订版本在 Gate 5 通过时必须用 `resolvesReviewId` 指向这一次退回；接受事件同时绑定退回 review 的 SHA。该闭环只表示后续版本获得人工接受，不回写原失败的 `retryKind`，也不推断任何付费事实。

当前被拒 artifact 还可确定性投影为 `schemas/gate5-failure-return.schema.json`。该投影不是新事件，也不改写账本：它从已验证的 review、artifact SHA 和结构化失败观察计算最小 `returnStage`、冻结的 `preserveStages`、允许重做的 `reworkStages`、直接继承要求和是否需要新的付费授权。`automaticPaidRetryAllowed` 永远为 `false`。当直接 successor 成为 current artifact 后，旧退回转为历史证据，successor 必须重新进入 Gate 5；只有新的人审接受事件才能关闭原退回绑定。

开始实际返工前，把该投影持久化为 `schemas/gate5-rework-work-order.schema.json` 对应的本地工作单。工作单不新增“失败已修复”事件，只建立可恢复执行边界：冻结早于最小回流阶段的 current locked artifact、列出允许修改阶段、禁止复用旧付费批准，并要求替代 artifact 直接 supersede 被退回版本。v2 以顺序 `pending / in_progress / completed` 检查点记录阶段进度，可暂停和恢复；completed 必须携带证据 ID 与 SHA，关键阶段还要求新的付费授权、生成输出、最终剪辑、机器审片或 Gate 5 review 对应证据类型。只有 successor 后续通过 Gate 5，账本才记录新的 `quality_review.accepted`；工作单存在、步骤开始、阶段 completed 或媒体重新生成都不能计为接受。

权威 trace 可以用 `leaf_spans` 汇总全部叶子 span，也可以用 `declared_spans` 精确指定一组完整覆盖 span。生产执行器优先使用后者，避免诊断子 span 与整段覆盖重复计数：

```json
{
  "authoritativeObservation": {
    "schemaVersion": 1,
    "basis": "declared_spans",
    "spanIds": ["trace-001-machine-coverage"],
    "scope": "generation_attempt",
    "stage": "generation",
    "segmentId": "segment-001",
    "fields": ["machineExecutionMs", "externalQueueMs", "humanWaitMs"]
  }
}
```

`leaf_spans` 会汇总全部叶子；`declared_spans` 只汇总 `spanIds` 指定的 span，并拒绝同时选择祖先与后代。非 `external_call` 覆盖 span 的 `activeComputeMs` 进入机器执行，`external_call` 覆盖 span 的 `queueMs` 进入平台排队，覆盖 span 的 `humanWaitMs` 进入人工等待。只生成声明过的字段，即使值为零也必须来自显式覆盖声明。

视频入场和 Fast DAG 免费准备已经接入该合同。trace 成功落盘后，系统会以 fail-open 方式自动派生 v2 观察：派生成功则原子写入账本，派生失败只留下覆盖缺口，不会改变入场或免费准备结果。视频入场记录 `intake` 阶段，Fast DAG 免费准备记录 `generation` 阶段；跨项目时间按 stage 分桶，Studio 的“生成准备机器时间”只读取 `generation`，不会混入入场时间。

视频审计包与最终交付也接入相同的发布后自动派生边界：`prepare-video-audit` 先把报告 SHA 反向绑定到对应 `SUCCESS` run，再登记 `generated_output` 时长；`finalizeDelivery` 先原子提交最终交付回执并释放项目锁，再用本地 `ffprobe` 登记 `final_delivery` 时长。这样媒体派生无法把未发布报告、未完成事务或仍在锁内的中间状态记成事实。重复执行走同一幂等指纹；媒体探测或账本派生失败时，审计结果和最终交付仍保持已完成，只把观察覆盖标为缺失，不会自动重做视频。

独立外审成功 run 发布后会自动登记其已验证费用；严格视频治理的新失败会在原失败账本事务中同时写一份不可变规范记录，释放项目锁后自动登记根因。新失败的 `retryKind` 固定先记为 `none`，因为“发生失败”不能证明后来已经免费或付费重试；只有后续真实重试费用回执才能登记 `paid_retry`。

自动派生不会扫描或改写历史项目，不会调用外部生成或触发付费。LibTV 与 RunningHub 当前仍没有接入可核验的实际扣费回执，因此视频生成实际费用、退款结果和付费重试费用继续保持未知；外审费用不能冒充完整项目总成本。旧失败账本缺少不可变规范记录时也保持未知，继续使用人工 SHA 绑定回执登记，不得从任务数、批准预算、错误文案或平台标价猜测。

## 事件覆盖范围

当前覆盖视频预检、单次付费批准、RunningHub/LibTV claim、外部任务确认、未知提交、人工对账、成功、失败、可恢复中断、Gate 5 质量接受/拒绝、生成输出失败计数、人工控制路线修复和最终交付。`delivery.finalized` 只有在现有 delivery verifier 已验证全部分段、精确生成指纹、输出 SHA、质量审核和多段 `final_edit` 后才会写入。
