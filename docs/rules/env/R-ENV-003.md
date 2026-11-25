---
id: R-ENV-003
title: 运行时依赖政策（受管理 Python 辅助）
status: 生效
scope: 本项目
severity: 默认
enforcer: env/python-policy.md 的登记与隔离检查；历史脚本尚未全面审计
tests: tests/rule-governance.test.js（政策承接，不代表所有Python入口已行为验证）
source: .worktrees/ice-silk-integration/AGENTS.md “Keep runtime and tests pure Node.js (Node >= 22, ESM) with zero npm external dependencies; do not add Python helpers.”
supersedes:
superseded_by:
updated: 2026-10-19
---

## 规则（用户已选择 B）
允许受管理 Python 辅助脚本，完整政策见 `python-policy.md`。Node >=22、ESM 主流程不变，工具依赖隔离、按版本登记；不要求把已有 Python 脚本重写成 Node。旧 A 方案废弃，不再作为并存要求。历史 Python 入口未全面审计，不以本次规则生效声称已全部符合隔离要求。

## 为什么
原规则在 7 月存在，后来从规则文件中消失。目前 `src/services/koc-media-preparation-service.js:310` 已经调用 `python3`（头部遮挡脚本）；`scripts/` 下有 18 个 .py；`tools/libtv-chatgpt-mcp` 带有 `node_modules`。

## 怎么检查
决定之后：A 方案加一个“src 中不得出现 python 调用”的静态检查；B 方案加一个“Python 调用必须在白名单内”的检查。

## 变更记录
- 2026-10-19 盘点发现规则文字缺失且实际已偏离，等待决定。
