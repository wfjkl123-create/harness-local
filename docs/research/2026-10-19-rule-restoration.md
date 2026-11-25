# 16 条缺失规则处置与复核

日期：2026-10-19。用户授权恢复有效规则、说明过时规则、修复回归并补测试；Python 按实际需要保留。禁止本轮 commit / push，不改变付费授权。

## 当前证据修正

旧盘点不能直接当作当前代码事实：本轮读取时 generate-assets 已有两处 publishFileExclusive，LibTvAdapter 已有平台拦截，粗分段已有 nonCanonical 拦截。保留这些已有未提交改动，不重复归功为本轮新实现。工程约束由 AGENTS.md 路由至 docs/rules/engineering.md；已有完整迁移工作保留，不覆盖。修改前备份位于 docs/research/backups/2026-10-19-rule-restoration/。

| ID | 处置 | 当前依据与边界 |
|---|---|---|
| L04 | 改写，纯 Node / 禁止 Python 部分废弃 | 用户当前明确允许实际需要的 Python；Node >=22 / ESM 随 package.json，辅助工具见 docs/rules/env/python-policy.md；未全审历史 Python |
| L05 | 恢复有效平台拦截 | LibTvAdapter.invoke 在 Darwin/Linux 外拒绝；旧报告“无执行点”过时。其他发布入口按实际安全原语失败关闭，不虚称已跨平台验收 |
| L08 | 恢复 | 官方 libtv CLI；MCP 包装不豁免同一接入和视频授权边界 |
| L10 | 恢复 | runbook 与实际 CLI schema 核对，不编造 live 命令；属于操作者约束 |
| L12 | 恢复粗分段禁入，保留现有审核实现 | runSegments --project 必须完整 --input；persistSegmentation 登记 draft，各段 awaiting_review；不能从“自动锁定”文案推断已获审核。已有 Story Plan 绑定例外需证据 |
| L13 | 恢复 | validateReviewedManifest / requireLockedManifest 检查清单、输入与审核；媒体锁定后才进入最终清单 |
| L15 | 恢复 | 已有 taskId 的未完成任务只 resume，不提交替代任务 |
| L16 | 恢复 | SUBMITTING 无 taskId / UNCERTAIN 阻止重提，人工核实后 reconcile；本地回滚不能撤销外部费用 |
| L19 | 恢复架构地图 | cli → commands → services，domain 校验、storage 持久化、adapters 外部访问；非完整架构 lint |
| L20 | 恢复 | artifact 状态机、lockedByReviewId、revision 与 SHA；失败版本保留 |
| L21 | 恢复 | 原子 JSON、项目锁、跨文件事务与恢复；不等于外部系统事务 |
| L23 | 随实现演进后恢复 | 环境 / 未提交 .env.local / Keychain，统一 redact；不能恢复为只允许旧两种来源 |
| L24 | 恢复 | candidate → 验证修复与人工批准 → hard；digest 不自动激活 |
| L26 | 恢复 | 目录读取过滤 ._*；失败证据不删除 |
| L27 | 保留已有修复并新增调用点防退化测试 | publishFileExclusive 两个资产发布点；ENOTSUP/EPERM/EXDEV 独占复制、SHA；已有目标不得覆盖。模拟错误不等于完成全链路真实平台验收 |
| L28 | 恢复 | 辅助目录保持 .gitignore，不将其误作可删除生产证据 |
| L30 | 恢复 | 局部 node --test、test:governance、相关改动 test:e2e、整体就绪 verify；只报告实际跑过的层级 |

## 对抗式复核

- 反例：报告称代码缺失，但当前文件已修复。以当前代码为准，不重复改写。
- 反例：恢复旧规则可能禁止已有 Python、删除现有自动审核或放宽付费。保留 Python；审核改造只记录新授权，不用新方案提前绕过当前代码；不编辑任何付费提交实现。
- exFAT 回退不能覆盖已有目标；非白名单错误须上抛；SHA 不符不得登记成功。行为测试在 tests/storage/publish-file.test.js，新增调用点保护在 tests/commands/restored-engineering-rules.test.js。
- 粗切建议不得写入项目，混用 --input 与算术参数在读文件前拒绝；新增测试不访问真实项目或外部工具。

## 新确认，尚非实现结果

用户本轮同意 Gate 1/2 合并、Gate 3 自动审查；这是后续审核流程改造授权，不代表代码已改或人工门已移除。本次仍不改变节点级付费授权。用户自行决定何时提交；git commit 是本地快照，git push 才上传远端，二者本轮均不执行。

## 实际验证

- 局部七文件测试 43/43 通过，覆盖新增粗分段 CLI 拦截、两个资产发布调用点，以及已有文件发布、平台适配、分段与资产行为。
- npm run test:governance：75/75 通过。
- npm run test:e2e：首次沙箱内因本地监听端口 EPERM 受限；获准在沙箱外重跑，44/44 通过。使用隔离样本与模拟 adapter，不是付费生成或真实平台验收。
- 首次新增测试错误地使用未从 0 开始的 beats，被原有校验正确拒绝；修正为 0,5,10,15 后复验通过，未放宽生产校验。
- 未运行全量 verify，不宣称整个仓库整体就绪；历史 Python 脚本、独立 MCP 与真实成片质量未被本轮测试完整覆盖。
