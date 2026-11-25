# 规则入口迁移与验证记录

## 范围与结果

- AGENTS.md / CLAUDE.md 同步为58行、5749字节的入口地图；原现行452行正文的14个二级章节逐字迁入 docs/rules/production/P01–P14.md，没有概括删减业务约束。
- 修改前的双入口、git HEAD 与六个工作树来源保存在 docs/rules/archive/2026-10-19/；迁移区间与SHA见 docs/rules/migration.json。
- 历史30项的保留、恢复或明确取代见 docs/rules/legacy-coverage.md/json。恢复工程底线；不复活720p默认、禁止Python、视频直接生成等已被用户取代的旧政策。
- exFAT资产发布改用独占回退及SHA核验；LibTV adapter非Darwin/Linux在调用runner前失败。保留当前视频节点授权、图片不重复授权与粗切不得定稿的约束。

## 实际验证

| 命令 | 结果 | 边界 |
|---|---|---|
| node --test tests/rule-governance.test.js tests/storage/publish-file.test.js tests/adapters/libtv-adapter.test.js | 11/11通过 | 逐字迁移、入口同步、链接与30项证据路径；模拟exFAT错误、同名不覆盖、SHA不符；CLI与平台失败关闭 |
| npm run test:e2e | 44/44通过 | 仅离线临时项目/伪runner，不证明线上平台或成片质量 |
| npm run verify | 2191项，2189通过、2失败 | 两项位于 tests/domain/director-capability.test.js:18和:24，GENERATION_UNIT_COVERAGE_INVALID：Edit clock and shot duration disagree；该模块未在本轮修改 |
| 单独运行 tests/domain/director-capability.test.js | 同两项失败可复现 | 未放宽执行覆盖校验，列为独立后续问题 |
| git diff --check（本轮已跟踪改动） | 通过 | 不代表工作区其他未提交工作已审计 |

全量初跑另发现一条旧CLI测试仍将粗切作为正式分段。本轮保留原主路径，补入粗切必须被拒绝的断言，改用完整叙事方案验证正式持久化，再跑端到端通过；没有为通过测试恢复漏洞。

## 对抗式审查与未解决限制

- 反例：移动文字后可能丢章、漏路由、CLAUDE入口不同步；治理测试逐字、逐SHA及逐路径验证。
- 反例：入口链接存在但约束已改弱；完整原文保留，并单独列历史取代理由，不用文档存在证明行为正确。
- 反例：exFAT回退可能覆盖同名文件或隐藏异常；测试EEXIST保留原字节、EACCES不降级及校验失败。
- 文档完整性测试不能保证任意Agent永远阅读或遵守，也不能硬拦所有删除/编造行为；此类约束保留人工责任。没有声称所有历史Python工具已受审计。
- migration.json保存本次迁移基线；未来授权修改需要保留旧证据、更新承接关系和版本，不能只改SHA掩盖删除。
- 没有修改历史项目，没有视频live提交，没有重启运行中MCP，也未commit/push。整体测试未全绿，因此不宣称仓库整体就绪。
