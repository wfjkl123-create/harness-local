# AI 视频生产 Harness 技术优化计划书（代码层）

日期：2026-07-17
状态：待人工批准，不代表已实施
执行者：Codex（按本计划逐项实施）
审核者：Kimi（按第 8 节审核清单逐项核验）
审查范围：`main` 分支全部源码（src/ 3,594 行、tests/、schemas/、package.json），基线为 180 项测试全绿（`npm run verify` 于 2026-07-17 通过，Node v26.4.0）

> 本计划与 `2026-07-14-harness-optimization-plan.md`（方法论计划）互补，不重叠：那份计划的 Phase 0–2（质量量表、doctor、next、段落契约）已落地；其 Phase 3–5（尝试账本、影子预审、删减审计）不在本计划范围内。本计划只处理**实现层**的正确性缺陷、可观测性缺口和代码卫生问题。

## 0. 总体结论

- [INFERRED | 置信度 HIGH] 当前实现质量整体很高：分层清晰、零运行时依赖、原子写入 + 事务日志 + 项目锁 + 指纹绑定齐备、路径逃逸和符号链接防护到位、密钥统一脱敏。不需要重构，不需要换架构。
- [KNOWN | 置信度 HIGH] 但存在 3 个会在真实运行中触发的正确性缺陷（P0）、2 个会误导操作员的可观测性缺口（P1），以及可量化的重复代码和缺失工具链（P2）。
- [FRAME | 置信度 HIGH] 修复原则：不改变任何人工门禁语义、不放宽任何不确定性门禁（uncertainty gate，指提交结果未知时的强制停止机制）、不引入运行时依赖、所有行为变化必须有对应测试。

## 1. P0-1：付费批准命令在 exFAT 盘上会崩溃（`._*` 文件未过滤）

### 问题

- [KNOWN | 置信度 HIGH] `src/services/video-generation-service.js:129-138`（`createPaidGenerationApproval` 函数）遍历 `runs/` 目录时只过滤了 `entry.isFile() && entry.name.endsWith('.json')`，没有过滤 `._` 前缀。
- [KNOWN | 置信度 HIGH] 本仓库位于 exFAT 外置盘，macOS 会为普通文件生成 `._xxx.json` 的 AppleDouble 元数据文件（苹果双叉资源文件，内容是二进制）。`readJson` 解析它必然抛 `SyntaxError`，导致 `approve-paid-generation` 命令在有任何 AppleDouble 文件时直接失败。
- [KNOWN | 置信度 HIGH] 代码库其余 8 处 `readdir`（doctor-service、next-action-service、delivery-service、rule-service、transaction-journal、assets、generate-assets）都正确过滤了 `._` 前缀，唯独这一处遗漏。
- [KNOWN | 置信度 MED] 次要同类问题：`src/services/project-service.js:19`（`initializeProject`）用 `entries.length > 0` 判断目录非空，目录里只有 `._*` 垃圾文件时会误判为"已有项目"并报错 `cannot initialize a non-empty target`。

### 修复方案

1. 在 `src/storage/json-store.js`（或新建 `src/storage/fs-utils.js`，见 P2-1）导出统一的 `listJsonEntries(directory)` 函数：返回 `isFile() && endsWith('.json') && !startsWith('._')` 的 dirent 列表，目录不存在时返回空数组。
2. 把 `video-generation-service.js:129`、`doctor-service.js:26`、`next-action-service.js:8`、`delivery-service.js:11`、`rule-service.js:20`、`transaction-journal.js:14` 全部改为调用该函数（行为逐处比对，不得放宽或收紧现有过滤）。
3. `initializeProject` 的非空判断改为忽略 `._*` 条目。

### 验收测试

- 新增单元测试：`runs/` 目录中放置一个内容为二进制垃圾的 `._runninghub-x.json` 文件后，`createPaidGenerationApproval` 仍能正常创建批准。
- 新增单元测试：目标目录只含 `._project-state.json` 时 `initializeProject` 能正常初始化。
- 既有 180 项测试全绿。

## 2. P0-2：上传阶段失败被误标为"提交不确定"，强迫人工做不必要的控制台核实

### 问题

- [KNOWN | 置信度 HIGH] `src/commands/generate-video-cli.js:55-73`（`runGenerateVideoCommand` 的 live 分支）：claim 之后的 `try` 块内先执行最多 15 次 `adapter.upload()`，再执行 `adapter.submitVideo()`。catch 对**所有**失败一律调用 `markSubmissionUncertain`，run 停在 `SUBMITTING` 且 `taskId: null`。
- [KNOWN | 置信度 HIGH] 设计文档定义的不确定窗口是"外部 submit 与本地 taskId 落盘之间"（见 `docs/operator-runbook.md` 第 6 节）。上传失败发生在 submit 之前，**不可能**有任务被创建，结果是确定的。
- [INFERRED | 置信度 HIGH] 后果：一次网络抖动导致的上传失败，会把整个项目锁进 uncertainty gate——doctor 报 FAIL、next 只建议 reconcile、人工必须去 RunningHub 控制台核实一个必然不存在的任务，再手动 `reconcile-video-submit --confirmed-not-submitted`、重新 dry-run、重新批准。每次都是纯浪费的人工流程。
- [KNOWN | 置信度 MED] 关联问题：若 `submitVideo` 成功返回 taskId 但随后的 `recordSubmittedTask` 抛错（例如项目锁 10 秒超时），catch 同样只标 uncertain 而不持久化**已经拿到的 taskId**，人工 reconcile 时本可直接使用的信息被丢弃。

### 修复方案

1. 在 live 分支引入阶段追踪：`upload` 阶段的失败不调用 `markSubmissionUncertain`，改为将 run 置为新终态 `FAILED_PRE_SUBMIT`（含 `failurePhase: 'upload'`、脱敏后的 errorKind/errorMessage），同时保持"批准已被消费、永不重新消费"的既有政策不变——人工重试仍需完整走 dry-run → 新批准 → live。
2. `submitVideo` 调用本身的失败维持现状（标 uncertain，人工 reconcile），这是唯一真实的不确定窗口。
3. `recordSubmittedTask` 失败时，把已知 taskId 作为 `observedTaskId` 附加到 uncertain run 记录中（不改变状态机——仍需人工 reconcile，但 reconcile 时有据可查）。
4. 同步更新：`doctor-service.js` 与 `next-action-service.js` 的不确定判定逻辑无需修改（`FAILED_PRE_SUBMIT` 不满足 `status === 'SUBMITTING' && taskId === null`）；`reconcileVideoSubmission` 需拒绝对 `FAILED_PRE_SUBMIT` run 做 reconcile；`docs/operator-runbook.md` 第 6 节补充该终态的说明。

### 验收测试

- 上传失败（模拟 adapter.upload 抛 network 错误）后：run 状态为 `FAILED_PRE_SUBMIT`，`next` 不要求 reconcile，`doctor` 的 `uncertain_submissions` 检查项 PASS，且旧批准无法被再次消费。
- submit 失败后行为与现状完全一致（回归测试保持）。
- `recordSubmittedTask` 抛错时 run 记录含 `observedTaskId`，且状态仍为需人工 reconcile 的 uncertain。
- E2E：`tests/e2e/failure-replay.test.js` 增加"上传失败 → 新批准 → live 成功"的完整回放链。

## 3. P0-3：视频下载被 30 秒请求超时包住，大文件必然中断

### 问题

- [KNOWN | 置信度 HIGH] `src/adapters/runninghub-adapter.js`（`downloadResults` 方法）：每个输出的**整个下载过程**（重定向跟随 + 流式写盘）被 `this.withTimeout(this.requestTimeoutMs, ...)` 包裹，而 `requestTimeoutMs` 默认 30 秒（`DEFAULT_REQUEST_TIMEOUT_MS = 30_000`）。
- [INFERRED | 置信度 HIGH] 一段 15 秒 720p 视频通常几十 MB；上限设计是 2GB（`DEFAULT_MAX_DOWNLOAD_BYTES`）。普通家用上行带宽下，几十 MB 在 30 秒内能险过，但网络稍慢或文件稍大即触发 timeout → run 进入 `INTERRUPTED` → 需要人工 `--resume`。付费任务已成功，却因为客户端超时参数反复中断，这是最贵的失败点。
- [KNOWN | 置信度 HIGH] 30 秒对控制面 API（提交、查询）合理，对数据面（下载）不合理，两者不应共用同一参数。

### 修复方案

1. 为 `RunningHubAdapter` 增加独立的 `downloadTimeoutMs` 构造参数，默认 10 分钟（`10 * 60 * 1000`），仅用于 `downloadResults` 的 withTimeout；控制面请求维持 `requestTimeoutMs` 30 秒不变。
2. （可选增强，Codex 判断实现成本后决定）在 limiter Transform（限流转换流）中加"传输空闲超时"：连续 60 秒未收到任何字节即中止，防止挂死连接占满 10 分钟。若实现，需可通过构造参数注入以便测试。

### 验收测试

- 模拟一个耗时 35 秒的下载流（注入 fetch/sleep），旧行为下超时、新行为下成功。
- 控制面请求超时行为不变（现有 timeout 测试全绿）。
- 下载超过 `downloadTimeoutMs` 时仍抛 `timeout` 类错误、临时 `.part` 文件被清理、run 可 resume（复用既有清理断言）。

## 4. P0-4：上传把整个媒体文件读进内存

### 问题

- [KNOWN | 置信度 HIGH] `runninghub-adapter.js` 的 `upload()`：`new Blob([await readFile(path)])` 把整个文件一次性读入内存。视频输入（最多 3 个，单个可达数百 MB）会造成不必要的内存峰值；配合 15 个输入的循环上传，峰值可叠加。

### 修复方案

- 改用 `node:fs` 的 `openAsBlob(path)`（Node 19.8+ 提供，本项目要求 Node ≥ 22，可安全使用）：返回基于文件句柄的 Blob（二进制大对象），FormData（表单数据）上传时按流读取，不占用整文件内存。

### 验收测试

- 现有 upload 相关测试全绿（mock fetch 的断言不受影响）。
- 新增测试：upload 后 FormData 中的 file 字段可读出与源文件一致的字节数（用小文件验证语义不变）。

## 5. P1-1：doctor 与 next 对 LibTV 侧的不确定状态视而不见

### 问题

- [KNOWN | 置信度 HIGH] LibTV live 运行有自己的不确定状态机：run 文件 `tool: 'libtv'`、状态 `SUBMITTING/UNCERTAIN/SUCCESS`，外加 `runs/libtv-owner.json`（owner 状态 `ACTIVE/UNCERTAIN/RELEASED`）和指纹占有文件（见 `src/commands/generate-assets.js`）。owner 处于 `ACTIVE/UNCERTAIN` 时，后续 `generate-assets --live` 一律拒绝。
- [KNOWN | 置信度 HIGH] 但 `doctor-service.js` 只检查 `kind === 'runninghub_video'` 的不确定提交；`next-action-service.js` 的 `unresolvedRuns` 同样只查 runninghub_video。
- [INFERRED | 置信度 HIGH] 后果：LibTV run 处于 UNCERTAIN 时，`doctor` 全 PASS、`next` 建议 `prepare_segment_assets`，操作员照做后在 `generate-assets --live` 撞墙，才发现需要 `reconcile-libtv-run`。诊断工具给出了错误的"绿灯"。

### 修复方案

1. `doctor` 新增检查项 `uncertain_libtv_runs`：扫描 `runs/` 中 `tool === 'libtv'` 且状态为 `SUBMITTING/UNCERTAIN` 的 run，以及 `libtv-owner.json` 状态为 `ACTIVE/UNCERTAIN` 的 owner（ACTIVE 且 owner 进程已死即为异常残留）。
2. `next` 在 `unresolvedRuns` 之后增加 LibTV 不确定判定：存在时返回 `blocked: true` + `{ id: 'reconcile_libtv_run', runIds, reason }`，优先级排在 RunningHub 不确定之后、pending 事务之前。
3. 顺带增强（同文件小改动）：doctor 的 `project_lock` 检查在锁存在时读取 owner 元数据，用 `processIsAlive`（现在在 video-generation-service.js 内，随 P2-1 移到公共模块）报告"owner 进程存活/已死"，帮助人工判断是否可安全删锁。**不自动删锁**。

### 验收测试

- 构造 UNCERTAIN LibTV run + owner 后：doctor 对应检查项 FAIL，next 返回 blocked 且唯一动作是 `reconcile_libtv_run`。
- ACTIVE owner 且 pid 存活时：doctor 报"有活动 owner"，next 不建议再次 live。
- 无 LibTV run 时两者行为与现状一致（回归）。

## 6. P2-1：重复代码整合与死代码删除

### 问题（全部 [KNOWN | 置信度 HIGH]，已逐一 grep 核实）

| 项 | 位置 | 说明 |
|---|---|---|
| `outside/isOutside` 路径逃逸检查 | 7 个文件各定义一份（artifact-file-service、handoff-service、seedance-package-service、video-generation-service、generate-assets、review-asset-manifest、record-handoff） | 语义完全相同 |
| `SAFE_TASK_ID` 正则 | 3 个文件（runninghub-adapter、video-generation-service、delivery-service） | 完全相同，漂移风险高 |
| `SAFE_ID` 正则 | 3 个文件（generate-assets、reconcile-libtv-run、review-asset-manifest） | 完全相同 |
| `jsonEntries/jsonFiles` 目录扫描 | doctor-service 与 next-action-service 各一份 | P0-1 会新增第三份，必须统一 |
| `readOptionalJson` / read-or-ENOENT 模式 | generate-assets 定义一份，另有 6+ 处手写 try/catch ENOENT | 统一为公共函数 |
| `requireText/nonEmpty/text` 非空字符串校验 | 4+ 个文件各一份 | 统一 |
| 死代码：`src/commands/generate-video.js` | 仅被 `tests/adapters/runninghub-adapter.test.js` 引用，生产路径用 generate-video-cli.js 的内联实现 | 该旧版本**没有** SUBMITTING 防重和 run 留证，留着必然漂移 |
| 死代码：`snapshotJson` | `src/storage/json-store.js:16` 导出后零引用 | 直接删除 |
| 同步 IO：`readFileSync` | `src/commands/generate-assets.js`（buildAssetGenerationPlan 内读提示词） | 全库唯一同步文件读取，改 async |

### 修复方案

1. 新建 `src/storage/fs-utils.js`：`isOutside(root, candidate)`、`listJsonEntries(directory)`、`readOptionalJson(path)`、`processIsAlive(pid)`。
2. 新建 `src/domain/validation.js`：`requireNonEmptyString(value, field)`、`SAFE_ID`、`SAFE_TASK_ID`。
3. 各文件改为导入公共实现，**逐文件对比行为一致**（例如 artifact.js 内部已有的 `requireNonEmptyString` 一并收敛）。
4. 删除 `src/commands/generate-video.js`；`tests/adapters/runninghub-adapter.test.js` 中依赖它的用例改为直接组合 adapter 方法（upload → submitVideo → waitForCompletion → downloadResults）断言同样的行为。
5. 删除 `snapshotJson`；`buildAssetGenerationPlan` 改 async 读提示词（调用方 `runGenerateAssets` 已是 async，改动封闭）。

### 验收

- `npm run verify` 全绿；grep 确认三个正则和 `isOutside` 全库各只剩一处定义。
- 本项**不改变任何运行时行为**，属纯重构；任何测试断言的修改都必须在提交说明中单独列出理由。

## 7. P2-2：补齐工程工具链（CI、Lint、覆盖率）

### 问题

- [KNOWN | 置信度 HIGH] 仓库无 `.github/workflows/`（无 CI，持续集成），无任何 lint（代码规范检查）配置，无覆盖率报告。质量目前完全依赖本地手动 `npm run verify`。
- [FRAME | 置信度 HIGH] 本项目的"零依赖"原则针对**运行时**；devDependencies（开发期依赖）用于 lint 不违反该原则。若人工审核者不接受任何 node_modules，可只做 CI + 覆盖率（两者零依赖）。

### 修复方案

1. 新建 `.github/workflows/verify.yml`：push / PR 触发，Node 22 与 24 矩阵，步骤为 `npm run verify`。无需任何密钥。
2. `package.json` 增加 `"test:coverage": "node --test --experimental-test-coverage"`（Node 内置，零依赖）。
3. （需人工批准后再做）引入 ESLint 9 flat config（扁平配置）作为唯一 devDependency，规则集只开 `eslint:recommended` + `no-unused-vars`/`no-undef` 等正确性类规则，不引入风格类规则；`package.json` 增加 `"lint": "eslint src tests"` 并纳入 `verify`。

### 验收

- CI 在 GitHub 上跑通一次全绿。
- `npm run test:coverage` 输出行覆盖率报告（作为后续基线，不设强制阈值）。

## 8. Kimi 审核清单（逐项核验，不通过则退回 Codex）

1. **门禁语义零回退**：对照 `AGENTS.md` 不变量逐条检查——P0-2 的 `FAILED_PRE_SUBMIT` 是否可能被用于绕过人工 reconcile？关键判据：只有"从未调用 submitVideo"的失败才允许进入该终态；submit 调用一旦发出（无论是否收到响应），必须仍走 uncertain 路径。审读 diff 中 try/catch 的阶段边界是否严格落在 `submitVideo` 调用前后。
2. **批准不可重放**：P0-2 修复后，`FAILED_PRE_SUBMIT` run 对应的批准 `consumedByRunId` 仍指向该 run，`claimPaidGeneration` 对该批准的再次 claim 必须仍被拒绝。要求有对应测试。
3. **过滤统一无放宽**：P0-1 的 `listJsonEntries` 在每个替换点的过滤条件与原实现逐一等价（特别注意 transaction-journal 原来没有 `isFile()` 判断而其他处有——统一后行为变化是否安全，需要 Codex 在提交说明里写明）。
4. **超时参数不串扰**：P0-3 修复后，控制面 `request()` 的所有调用点超时仍为 `requestTimeoutMs`；`waitForCompletion` 内部 `Math.min(this.requestTimeoutMs, remaining)` 的逻辑未被误改。
5. **纯重构验证**：P2-1 的每个文件 diff 只有导入替换和删除，无逻辑改动；用 `git diff --stat` 核对没有触碰本计划未列出的文件。
6. **测试不是摆设**：每个新增测试先在未修复的代码上运行确认**失败**（红），修复后通过（绿）。要求 Codex 在 PR 描述中贴出红绿证据。
7. **文档同步**：`docs/operator-runbook.md`（第 6 节新增 `FAILED_PRE_SUBMIT` 说明、第 8 节 doctor 新检查项）与 `AGENTS.md`（若命令行为描述受影响）已更新。
8. **秘密零泄漏**：所有新增错误信息、run 字段、doctor 输出经过 `redact()` 或不含敏感值；grep 新增代码中无 `apiKey`、`Authorization` 的明文输出路径。

## 9. 实施顺序与提交切分（Codex 执行约定）

```text
提交 1：P2-1 中的 fs-utils/validation 公共模块 + 各文件导入替换（纯重构，先行铺路）
提交 2：P0-1 exFAT 过滤修复（依赖提交 1 的 listJsonEntries）
提交 3：P0-3 下载超时分离 + P0-4 openAsBlob 上传
提交 4：P0-2 上传阶段失败终态 + observedTaskId + runbook 更新
提交 5：P1-1 doctor/next 的 LibTV 不确定检查
提交 6：P2-1 死代码删除（generate-video.js、snapshotJson、readFileSync 改 async）
提交 7：P2-2 CI 工作流 + 覆盖率脚本（ESLint 单独提交、等人工批准）
```

- 每个提交独立通过 `npm run verify`；提交 4 和 5 各自补充 E2E 用例。
- 任何一步发现本计划的前提与实际代码不符（例如行号漂移、隐藏调用点），停止并在 PR 中报告，不得自行扩大改动范围。

## 10. 明确不做

- [FRAME | 置信度 HIGH] 不实施方法论计划的 Phase 3–5（尝试账本、影子预审、删减审计），那需要真实生产数据积累后另行批准。
- [FRAME | 置信度 HIGH] 不给 RunningHub 轮询增加自动重试——"网络失败即停止并保留证据"是设计决定，不是缺陷。
- [FRAME | 置信度 HIGH] 不实现项目锁的自动删除/自动接管；只增强 doctor 的诊断信息。
- [FRAME | 置信度 HIGH] 不把 schemas/ 接入运行时校验（手写断言是刻意选择，schema 作为外部契约文档保留）。
- [FRAME | 置信度 HIGH] 不引入任何运行时依赖，不改 CLI 命令名和参数（向后兼容）。

## 11. 完成标准

- 全部 P0/P1 修复合入，`npm run verify` 全绿且测试数 ≥ 195（当前 180 + 新增下限估计）。
- 在本 exFAT 盘上对 `projects/pilot-001` 实际执行 `doctor`、`next`、`approve-paid-generation` 前置校验路径无 AppleDouble 崩溃。
- CI 首次运行通过。
- Kimi 审核清单 8 项全部签字通过。
