---
id: R-ENV-003
title: 运行时依赖政策（零 npm 依赖 / Python 辅助）——待决定
status: 候选
scope: 本项目
severity: 待定
enforcer: 无（package.json 目前确实没有 dependencies）
tests: 无
source: .worktrees/ice-silk-integration/AGENTS.md “Keep runtime and tests pure Node.js (Node >= 22, ESM) with zero npm external dependencies; do not add Python helpers.”
supersedes:
superseded_by:
updated: 2026-10-19
---

## 规则（两个选项，待人决定）
- **A. 恢复原规则**：运行时和测试保持纯 Node、零 npm 依赖、不使用 Python 辅助；现有 Python 路径迁移或隔离到 `tools/`。
- **B. 正式改写**：允许 Python 辅助脚本，但必须满足以下条件：放在 `scripts/` 下；由 service 以绝对路径调用；输入输出用 SHA 校验；用 `python3 -I` 隔离运行；在本条登记清单。npm 依赖仍然为零。

## 为什么
原规则在 7 月存在，后来从规则文件中消失。目前 `src/services/koc-media-preparation-service.js:310` 已经调用 `python3`（头部遮挡脚本）；`scripts/` 下有 18 个 .py；`tools/libtv-chatgpt-mcp` 带有 `node_modules`。

## 怎么检查
决定之后：A 方案加一个“src 中不得出现 python 调用”的静态检查；B 方案加一个“Python 调用必须在白名单内”的检查。

## 变更记录
- 2026-10-19 盘点发现规则文字缺失且实际已偏离，等待决定。
