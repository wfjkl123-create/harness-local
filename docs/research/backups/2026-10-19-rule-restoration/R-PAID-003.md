---
id: R-PAID-003
title: SUBMITTING 且无 taskId 时进入不确定性门，绝不自动重试
status: 候选
scope: 全局
severity: 底线
enforcer: src/services/video-generation-service.js；src/services/next-action-service.js；src/services/doctor-service.js；src/commands/reconcile-libtv-run.js
tests: tests/services/next-action-service.test.js；tests/services/doctor-service.test.js；tests/e2e/failure-replay.test.js
source: git HEAD:AGENTS.md（2026-07-13 提交 6a226ed0c “gate uncertain video submissions”）
supersedes:
superseded_by:
updated: 2026-10-19
---

## 规则
外部提交与本地落盘无法原子化。run 状态为 `SUBMITTING` 且没有 taskId 时，一切 live、resume 和新批准都要停止。只有人在平台控制台核实之后，才能用 `reconcile-video-submit`（RunningHub）或 `reconcile-libtv-run`（LibTV）解除：要么挂上实际的 taskId，要么确认确实没有提交。

## 为什么
自动重试可能让同一笔付费任务提交两次；而不重试又不知道任务是否已经存在。只有人看控制台才能确定。

## 怎么检查
`next` 和 `doctor` 发现此状态时，只返回 reconcile 动作；生成服务拒绝 live 和 resume。

## 例外
无。

## 变更记录
- 2026-07-13 首次写入 AGENTS.md。
- 2026-10-19 发现现行 AGENTS.md 中已没有这条规则文字（代码仍在执行），作为候选补回。
