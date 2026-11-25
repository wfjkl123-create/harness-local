---
id: R-ENV-002
title: 落盘不得依赖硬链接 link()，必须有 exFAT 回退
status: 候选
scope: 本项目（仓库位于 exFAT 外置盘）
severity: 默认
enforcer: 部分——src/services/video-intake-service.js:101-106 有 ENOTSUP/EPERM/EXDEV 回退；src/adapters/runninghub-adapter.js downloadResults 用 wx + rename
tests: 无专门测试
source: .worktrees/ice-silk-integration/AGENTS.md “环境注意事项”；提交 e9d1b6f7b “publish downloads safely on exFAT”
supersedes:
superseded_by:
updated: 2026-10-19
---

## 规则
exFAT 不支持硬链接。把临时文件转为正式文件时，不能只用 `link()`：要么用“`wx` 独占创建占位名 + `rename`”，要么在 `link()` 报 ENOTSUP、EPERM 或 EXDEV 时回退到 `copyFile(COPYFILE_EXCL)` 并复核 SHA。

## 为什么
在 exFAT 上 `link()` 会报 ENOTSUP，而且上层会把它包装成误导性的 network 错误，排查成本很高。

## 怎么检查
目前没有检查。**已知风险**：`src/commands/generate-assets.js:199` 和 `:331` 直接调用 `link()`，没有回退。建议加一个静态检查，禁止在没有回退的情况下调用 `link(`。

## 例外
确定不在 exFAT 上运行的代码路径（需写明）。

## 变更记录
- 2026-07-24 写在 worktree 版 AGENTS.md 中，未进入主干。
- 2026-10-19 盘点发现现行规则缺失，且 generate-assets.js 存在回归风险。
