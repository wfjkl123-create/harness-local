# 历史30条规则承接清单（当前）

2026-10-19 审核策略3的已授权变更见 `review-workflow-v3.md`：门1/2合审、门3自动，替代本清单及原迁移细则中相应人工节点要求；未升级项目兼容旧门。门4授权与门5验收不变。

来源备份：`archive/2026-10-19/`。旧盘点仅为历史证据，当前决定见本表；细则见 `engineering.md` 和入口触发的 `production/`。文档测试只证明完整性，不冒充行为硬闸。机器不可判定的要求仍由人审/操作纪律执行。

| ID | 历史约束 | 当前决定 | 执行器/责任点 | 验证 |
|---|---|---|---|---|
| L01 | 密钥不得打印/落盘（日志、聊天、提交文件、运行记录、环境转储、报错） | 恢复完整秘密输出范围 | `src/config/env.js` | `tests/adapters/runninghub-adapter.test.js` |
| L02 | 只消费 `locked` 产物 | 保留 locked/版本/SHA 门禁 | `src/domain/artifact.js` | `tests/domain/current-artifact.test.js` |
| L03 | 不删失败产物 | 保留失败证据；操作者责任，无全局删除拦截 | `docs/rules/production/P10.md` | `tests/rule-governance.test.js` |
| L04 | 纯 Node ≥22、ESM、零 npm 依赖、不加 Python 辅助 | 用户选择B：允许管理的Python；不恢复禁Python | `docs/rules/env/python-policy.md` | `tests/rule-governance.test.js` |
| L05 | 安全图片发布与 LibTV 快照执行只支持 Darwin/Linux，其他平台失败即关闭 | 恢复LibTV adapter平台失败关闭；2026-11-10 用户明确授权放行 Windows（win32），其他平台仍失败关闭；其余安全发布不得无声降级 | `src/adapters/libtv-adapter.js` | `tests/adapters/libtv-adapter.test.js` |
| L06 | 资产图默认走 Codex 内置 ChatGPT Image 2 | 保留当前图片模板与Codex默认路由 | `docs/rules/production/P13.md` | `tests/services/skill-routing-audit-service.test.js` |
| L07 | 只有人明确选择时才把 LibTV 作为后备引擎 | 取代：LibTV成为门4画布；图片平台切换仍需明确指定 | `docs/rules/production/P14.md` | `tests/rule-governance.test.js` |
| L08 | LibTV 只能通过官方 `libtv` CLI 访问，禁止 HTTP、浏览器自动化或自创集成 | 恢复CLI唯一访问约束，MCP也无豁免 | `src/adapters/libtv-adapter.js` | `tests/adapters/libtv-adapter.test.js` |
| L09 | `npm test`；改编排、门禁、adapter、恢复逻辑后跑 `test:e2e`；宣布就绪前跑 `verify` | 恢复测试触发条件 | `docs/rules/engineering.md` | `tests/rule-governance.test.js` |
| L10 | 按 runbook 操作，不得编造文档外的 live 命令 | 恢复runbook命令约束；操作者责任 | `docs/operator-runbook.md` | `tests/rule-governance.test.js` |
| L11 | 用 `register-artifact` 登记，不得手改 `project-state.json` | 保留登记与禁止手改状态 | `src/services/artifact-file-service.js` | `tests/services/review-service.test.js` |
| L12 | 规范分段只能来自绑定校验和的完整方案（`--input`）；`--duration/--beats` 算出来的只是 `nonCanonical` 指导，不能提交或批准 | 用户保留自动锁定；粗切禁止持久化和自动锁定 | `src/services/segment-service.js` | `tests/services/segmentation-workflow-service.test.js` |
| L13 | `generate-assets --live` 前先审需求清单；每个生成的媒体都要批准后才能重编译最终清单 | 恢复清单与锁定资产约束；不添加图片逐次授权门 | `src/commands/generate-assets.js` | `tests/services/asset-service.test.js` |
| L14 | 先 `--dry-run`，再 `approve-paid-generation`，`--live` 原子地消费这份绑定指纹的批准，只能用一次 | 保留指纹绑定单次提交；默认用户画布生成 | `src/services/video-generation-service.js` | `tests/e2e/failure-replay.test.js` |
| L15 | RunningHub 已有 taskId 但本地没跑完时，用 `--resume`，**绝不提交替代任务** | 恢复有taskId只续跑不替代 | `src/services/video-generation-service.js` | `tests/e2e/failure-replay.test.js` |
| L16 | `SUBMITTING` 且无 taskId = 不确定性门：绝不自动重试；人在 RunningHub 控制台核实后才能 `reconcile-video-submit` | 恢复不确定性门与人工reconcile | `src/services/next-action-service.js` | `tests/services/next-action-service.test.js` |
| L17 | 交接证据只能来自人工批准的视频，并在编译下一段前登记观察证据 | 保留人审视频与观察交接 | `docs/rules/production/P11.md` | `tests/e2e/failure-replay.test.js` |
| L18 | 复刻产物先 `record-machine-review` 再 `submit-review`；机器证据不能锁定、批准付费或触发生成；关键分镜和复刻视频需要 Claude、Codex 双通过同一 SHA | 迁移到当前机审/独立审查与人审职责，不恢复删除的命令或固定品牌要求 | `src/services/review-service.js` | `tests/services/review-service.test.js` |
| L19 | 分层架构地图（cli → commands → services → domain → storage → adapters） | 恢复架构地图 | `AGENTS.md` | `tests/rule-governance.test.js` |
| L20 | 产物状态机：draft → awaiting_review → locked；锁定绑定 `lockedByReviewId`；媒体锁定绑定 SHA | 恢复状态机及锁定证据说明 | `src/domain/artifact.js` | `tests/domain/current-artifact.test.js` |
| L21 | 存储三件套：原子 JSON 写入、项目锁、跨文件事务日志 | 恢复原子写/锁/事务说明 | `src/storage/transaction-journal.js` | `tests/storage/project-lock.test.js`、`tests/storage/json-store.test.js`、`tests/e2e/failure-replay.test.js` |
| L22 | 付费生成指纹绑定：任何输入变化都会让批准失效 | 保留输入变化批准失效 | `src/services/video-generation-service.js` | `tests/e2e/failure-replay.test.js` |
| L23 | 密钥只从环境变量或 `.env.local` 读取，统一 redact | 恢复受控读取及脱敏，承接Keychain演进 | `src/config/env.js` | `tests/adapters/runninghub-adapter.test.js` |
| L24 | 规则学习：退回反馈 → candidate → 修复成功且人批准后升为 hard；`compile-seedance --rule-context` 注入 | 恢复candidate验证到hard管道 | `src/domain/rules.js` | `tests/domain/rules.test.js`、`tests/services/rule-service.test.js` |
| L25 | 固定 9:16、720p、每段 ≤15 秒 | 取代720p默认：480p/声音开启，时长按当前合同 | `src/config/defaults.js` | `tests/services/shared-execution-requirements-service.test.js` |
| L26 | exFAT 会产生 `._*` AppleDouble 文件，读目录时必须过滤 | 恢复AppleDouble过滤约束 | `src/commands/generate-assets.js` | `tests/e2e/failure-replay.test.js` |
| L27 | exFAT 不支持硬链接：临时文件转正式文件不能用 `link()`，要用 `wx` + `rename` 回退 | 修复资产发布硬链接缺口；独占回退及SHA验证 | `src/storage/publish-file.js` | `tests/storage/publish-file.test.js` |
| L28 | `.superpowers/`、`.lavish/`、`.worktrees/` 是辅助目录，已 gitignore | 恢复辅助目录用途；不自动删除 | `AGENTS.md` | `tests/rule-governance.test.js` |
| L29 | 阅读顺序：设计 spec → Image2 spec → 实施计划 → Image2 计划 → runbook → project-state | 按触发读取当前设计/平台规范，不恢复每轮固定全读 | `docs/rules/production/P14.md` | `tests/rule-governance.test.js` |
| L30 | `test:governance`、跑单个测试文件的写法 | 恢复治理/单文件/回归命令 | `package.json` | `tests/rule-governance.test.js` |

## 对抗式审查记录

- 未采用旧草案的虚构规则链接或待决定条目；入口只链接真实迁移文件。
- 现行14个二级章节逐字迁移并核对SHA，不以概括取代细则；CLAUDE入口与AGENTS同步。
- 已批准变更：视频逐节点授权、图片不重复授权、受管理Python、分段自动锁定保留且粗切不可定稿。
- 不恢复过时720p、禁Python、视频直接生成或已删除机审命令。固定Claude/Codex品牌组合由当前独立审查合同承接，不声称旧命令仍存在。
- 不声称所有人类行为均受代码硬拦：命令真实性、保留证据、媒体质量等保留人工责任与测试证据边界。
- 本轮未调用视频live、未操作生产项目、未重启MCP、未提交git。测试状态在交付时单独报告。

## 对话内审核的已授权变更

用户明确要求所有资产、完整提示词和绑定状态在对话展示，确认当前包后代提交一次。见 `conversation-production-contract.md`。仅替代 L07/L14 及相关细则的画布/网页人工界面要求；CLI、精确指纹、单次授权、未知提交核实、资产锁定与人审边界保留。顺序制作和沟通偏好在同文记录，不修改运行时代码或全局规则。

## 2026-11-04 用户授权删除多镜硬门

明确取消 P10/P14 对普通多镜强制验证 `multi_shots` 或拆成逐镜单元的限制，并移除 Draft 单镜代码限制。普通多镜使用 `prompt_multi_shot`；原始迁移内容、修改前工作区版本和 SHA 保留于 `migration.json` 及 `archive/2026-11-04-multi-shot-removal/`。平台专用参数真实性、节点单次授权和已锁定项目内容不变。旧复盘和专用单镜编排器不构成所有模型的能力限制。

## 2026-11-04 误拦截与流程死锁修复（用户明确授权，实质改变约束）

P10允许有证据且绑定精确新旧生成指纹的同路线修复；P11按风险选择独立证据路径，取消固定多Agent配额；P12仅停止受影响依赖；P14取消过期2.5规划禁令、每轮别名探测、重复视频输入确认和全模式mixed限定，明确项目级设置继承。保留节点付费、输入权限、失败上限与不确定提交保护。原文及修改前工作区见 archive/2026-11-04-rule-deadlock-repair/，P10/P14原迁移基线仍见前次multi-shot-removal备份。验证见 tests/rule-friction-regression.test.js 及对应执行器和失败恢复行为测试。

## 2026-11-06 项目卡、固定六步与创作快速模式（用户明确授权，实质改变约束）

用户在三个项目复盘后明确要求“写进去”。新增 `video-project-workflow.md`：一个项目一个对话并配项目卡；固定六步（拆原片、状态图、导演单、提示词、限定单次提交大小、出片接全片看）；创作快速模式把零上下文外部审查、执行包编译锁定、首帧/站位/分镜图、多镜与模型能力核实改为可选，提交前网络失败且无 taskId 时自动重试。付费授权、单次提交、不自动付费重试、只走官方 CLI、不泄密、核心痛点不为过审让步全部不变；代码门禁未改，正式验收仍走 P11 与合审规则。不替代 L01–L30 任何条目。
