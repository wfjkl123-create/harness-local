# 架构参考（按需读取）

本文件包含 Harness 的详细架构说明。AGENTS.md 只保留核心规则，本文件供需要深入理解机制时查阅。

## 分层架构

严格分层，`src/cli.js` 只做命令路由，每层职责单一：

```
src/cli.js → src/commands/（参数解析、组装输出）
           → src/services/（业务编排，一个工作流一个 service）
           → src/domain/（纯状态机与校验：artifact、project-state、quality-review、rules）
           → src/storage/（持久化原语）
           → src/adapters/（外部系统：libtv CLI、RunningHub HTTP、进程执行）
```

- `schemas/` 存所有产物的 JSON Schema；`templates/project/` 是 `init` 命令的项目模板。
- `tests/` 目录结构与 `src/` 镜像；`tests/fixtures/` 有可复用的项目夹具。
- `knowledge/replication-library/` 是复刻/真人感提示词的备选库（流程 SOP、可复用模板、避坑解法、图→倒推提示词与真人感诊断方法卡）。按需取用，不是硬门禁。

## 核心机制

### 只读续做上下文（`src/services/resume-context-service.js`）

`resume-context` 汇总既有 project-state、current artifact lineage、访谈、task checkpoint 和 next-action，不另建状态源。段落上下文过滤失效历史，前段摘要须与当前有效视频和审核绑定。普通产物仅返回引用，不能据此声称已验证媒体；访谈零建议问题仍需实际证据核验，不能自动批准方向。该入口是非事务性本地快照，实际操作继续使用原锁与指纹检查。实现边界及纠错回归见 `docs/correction-prevention.md`。

### 产物状态机（`src/domain/artifact.js`）

所有可审核产物走 `draft → awaiting_review → locked`（或 `rejected → rework` 循环）。`locked` 是终态且必须绑定 `lockedByReviewId`；媒体类产物（project_asset / segment_asset / video_segment）锁定时还必须绑定文件的 SHA-256 校验和。下游只能消费 `locked` 产物。

### 审核策略（`src/domain/review-policy.js`）

内部产物（剧本、分镜、分段、契约、讲戏本、提示词、审核报告、规则、交接）通过机器校验后由系统自动锁定（`actor: system`）。只有资产图和视频需要人工审核，在检查点批量完成。

### 存储三件套（`src/storage/`）

- `json-store.js` — 原子 JSON 写入（临时文件 + rename）
- `project-lock.js` — 项目级互斥锁（`.review-mutation.lock`，`wx` 独占创建 + token 校验释放）
- `transaction-journal.js` — 跨文件写事务日志（`.transactions/`）；进程崩溃后重放 PENDING 事务

### 付费生成指纹绑定（`src/services/video-generation-service.js`）

`generate-video --dry-run` 持久化 Seedance 包、提示词和全部输入媒体的 SHA 指纹 → `approve-paid-generation` 生成绑定该精确指纹的批准 → `--live` 原子地消费批准（一次性）。任何输入文件变化都使批准失效。

### 不确定性门禁

外部 submit 与本地落盘之间无法跨系统原子化。run 状态为 `SUBMITTING` 且无 taskId 时，所有 live / resume / 新批准一律停止，只能人工核实后解除。绝不自动重试重提。

### 密钥处理（`src/config/env.js`）

`RUNNINGHUB_API_KEY` 只从进程环境或项目内未提交的 `.env.local` 读取；读到的密钥注册进全局 redact 集合。

### 规则学习（`src/domain/rules.js` + `src/services/rule-service.js`）

人工退回反馈 → candidate 规则 → 修复成功且人工批准后升级为 hard 规则；`compile-seedance --rule-context` 按段落上下文检索适用规则注入提示词。

### 固定边界

视频默认 `9:16`、`480p`、每段 ≤ 15 秒（`src/config/defaults.js`）；提高分辨率须有当前用户明确要求，原片尺寸和模型默认值不得自动升档。

## 环境注意事项

- 仓库在 exFAT 外置盘上，macOS 会生成 `._*` 垃圾文件（AppleDouble），已 gitignore；读目录的代码需要过滤它们。
- `.superpowers/`、`.lavish/`、`.worktrees/` 是工作流辅助目录，不是源码，已 gitignore。

## 详细命令路由

- Register project-local files with `register-artifact`; never edit `project-state.json` to bypass a gate.
- `segments` auto-locks after machine validation.
- `narration-lint` auto-locks on pass. `seedance_prompt` must bind locked narration via `narrationSourceId` + `narrationSha256`.
- Independent audit: spawn a brand-new agent with no inherited context. FAIL returns to rework; only locked PASS reaches dry-run.
- LibTV route: create node without `--run`, then `libtv node <name> --run` exactly once. Preserve taskId, nodeKey, canvas UUID, file, SHA.
- RunningHub resume: `generate-video --resume <run-id>`; never submit replacement.
- Handoff: only from human-approved video; record observed evidence before next segment.
