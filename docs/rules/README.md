# 规则库与迁移索引

> 状态：条目模板仍为草案；`engineering.md` 与 AGENTS.md 明确路由的生产细则生效。其他条目按各自 status 判定，候选不自动生效。16 条历史缺失规则的逐项处置见 `../research/2026-10-19-rule-restoration.md`；付费授权沿用现行边界。

## 目的

现行14章节逐字迁入 production/，完整性清单为 migration.json；历史30项承接见 legacy-coverage.md / legacy-coverage.json。执行 `node --test tests/rule-governance.test.js` 检查逐字完整、入口同步、链接与证据路径。文档检查不冒充运行时硬闸；archive/ 只作回退，不是当前规则。未来授权修改细则时保留旧备份并升级迁移清单，不得仅改校验和掩盖约束删除。

- 每条规则一个文件，有稳定 ID，可追溯来源、执行方式和变更历史。
- AGENTS.md 是当前生效入口地图，CLAUDE.md 与其同步；细则在这里按触发条件读取，旧草案不是当前权威。
- 规则不能悄悄消失：删除只能改成“废弃”，并写明原因和取代者。

## 文件命名

`docs/rules/<主题目录>/<ID>.md`，例如 `docs/rules/paid/R-PAID-003.md`。主题前缀：

| 前缀 | 主题 |
|---|---|
| R-SEC | 密钥与安全 |
| R-ART | 产物状态与证据 |
| R-PAID | 付费生成、授权、重试 |
| R-LIBTV / R-PLAT | 平台访问与平台约束 |
| R-RES / R-AUD / R-GEN / R-VIN | 输出规格、声音、生成方式、视频输入 |
| R-ROUTE / R-G0 | 入场路由、需求澄清 |
| R-REMAKE | 复刻路线 |
| R-IMG / R-PROMPT | 图片与视频提示词 |
| R-REVIEW | 审查 |
| R-RESUME / R-LEARN | 续做、纠错、进化 |
| R-ENV / R-OPS | 环境与操作 |
| R-UI / R-ASK | 审核页面、需要问人的事项 |

## 条目模板

```markdown
---
id: R-XXX-000
title: 一句话规则
status: 候选 | 生效 | 废弃
scope: 全局 | 本项目 | 某路线（写明）
severity: 底线 | 默认 | 建议
enforcer: 代码路径或“无（仅文字）”
tests: 测试路径或“无”
source: 来源（用户原话日期 / 事故 / 设计文档章节）
supersedes: 被本条取代的规则 ID（可空）
superseded_by: 取代本条的规则 ID（废弃时必填）
updated: YYYY-MM-DD
---

## 规则
用可检查的语言写，一到三句。

## 为什么
触发它的事故或需求，附证据路径。

## 怎么检查
执行器在什么时机拦截、报错信息（报错信息里要直接写怎么修）。

## 例外
谁可以、在什么条件下豁免。

## 变更记录
- YYYY-MM-DD 状态变化与原因
```

## 生命周期

1. **候选**：来自用户纠正、事故或 Reflector 提炼；必须写清来源。
2. **生效**：同时满足三点：有执行器或明确的人工检查点；有测试，或说明为什么无法测试；人已批准。
3. **废弃**：写明 `superseded_by` 或废弃原因；文件保留，不删除。

## 体积预算

- AGENTS.md 只列底线（severity=底线）和索引，≤ 8KB。
- `enforcer` 为“无（仅文字）”的生效规则，每季度复查一次：能写成检查就下沉到代码，不能就考虑降为“建议”。

## 示例条目

- `paid/R-PAID-003.md`：代码仍在执行、但规则文字已经丢失的典型（不确定性门）。
- `env/R-ENV-002.md`：规则丢失后已经出现回归风险的典型（exFAT 硬链接）。
- `env/R-ENV-003.md`：需要人决定“恢复”还是“废弃”的典型（零依赖 / Python）。
