# Agent Operating Map（草案，未生效）

> 草案，2026-10-19。目标约 100 行，只做“地图”：告诉 Agent 先读什么、底线是什么、细则在哪。
> 细则全部放在 `docs/rules/<ID>.md`，每条写明执行器（代码、检查、测试）。
> 本文件只放两类内容：①不读就会出事的底线；②去哪里找细则。新增内容先进 `docs/rules/`，不往这里追加。
> 常驻体积预算：本文件 ≤ 8KB。超出时必须把条目下沉到规则库或代码检查。

## 1. 开工顺序

1. 视频制作或续接：`node src/cli.js shared-requirements`；有项目时运行 `node src/cli.js resume-context --project <精确目录>`。
2. 新视频需求：先跑 `intake-video`，持久化 `routeDecision`（细则 R-ROUTE-*）。普通问答和纯研究不进 Harness。
3. 按 `next` 的返回行事。`next` 决定流程；本文件不重复流程。
4. 权威文档：设计 `docs/superpowers/specs/2026-07-12-ai-video-production-harness-design.md` → 操作 `docs/operator-runbook.md` → 架构 `docs/architecture-reference.md` → 当前项目 `project-state.json`。

## 2. 底线（违反即停）

| ID | 底线 | 执行器 |
|---|---|---|
| R-SEC-001 | 密钥不得出现在日志、聊天、提交文件、运行记录、环境转储、报错信息中 | `src/config/env.js` redact |
| R-ART-001 | 下游只消费 `locked` 产物；不得手改 `project-state.json`、伪造 review ID 或复用旧批准 | `src/domain/artifact.js` |
| R-ART-002 | 不删除失败产物，失败产物保留为证据 | — （待补检查） |
| R-PAID-001 | 付费生成：先 dry-run 生成指纹，再取得该指纹的节点级授权，live 一次性消费；任何输入变化都使授权失效 | `video-generation-service.js` |
| R-PAID-002 | 不得在同一模型、同一节点或同一指纹上自动付费重试 | `generation-failure-service.js` |
| R-PAID-003 | `SUBMITTING` 且无 taskId = 不确定性门：停止一切 live、resume 和新批准，只有人核实后才能 reconcile | `next-action-service.js`、`doctor-service.js` |
| R-PAID-004 | 已有 taskId 的 run 只能 `--resume`，绝不提交替代任务 | `video-generation-service.js:684` |
| R-LIBTV-001 | LibTV 只通过官方 `libtv` CLI 访问 | `src/adapters/libtv-adapter.js` |
| R-RES-001 | 视频输出默认 480p；升档必须有当前节点用户原话 | `src/config/defaults.js` |
| R-AUD-001 | 默认开启生成声音；关闭必须有当前 scope 的用户原话 | `shared-execution-requirements-service.js` |
| R-GEN-001 | 新增或改变的动态画面必须由视频模型生成；本地处理只做辅助 | 预审读回 |
| R-VIN-001 | 上传视频作为生成输入前，必须先获得用户确认 | 预审读回 |

## 3. 人的参与点（现行：五道门）

- 门 1 创意、门 2 故事与镜头、门 3 资产、门 5 审片：使用 Lavish 页面，在 Codex 侧边栏打开（R-UI-001）。
- 门 4：LibTV 画布，用户自行点击生成（R-PAID-001）。
- 门与门之间不停车、不提问；只有 Ask-first 清单（R-ASK-001）里的事项才停。
- 〔待决定〕改为“立项 / 生成前 / 生成后”三触点，见 `docs/research/2026-10-19-harness-v3-design.md` §4.1。

## 4. 细则索引（按需读取，不预加载）

| 主题 | 规则前缀 | 入口 |
|---|---|---|
| 入场与路由、机械快路径、源片角色 | R-ROUTE-* | `docs/rules/route/` |
| Gate 0 提问、方向重确认 | R-G0-* | `docs/rules/gate0/` |
| 复刻：深度、KOC、分镜、原视频 | R-REMAKE-* | `docs/rules/remake/` + `knowledge/replication-library/` |
| 图片提示词与资产模板 | R-IMG-* | `docs/rules/image/` + `knowledge/asset-prompt-templates.md` |
| Seedance 提示词与叙事表演检查 | R-PROMPT-* | `docs/rules/prompt/` |
| 能力路由（讲戏、调度图、情绪 DLC、建模） | — | `knowledge/capabilities/` |
| 独立审查与多智能体复核 | R-REVIEW-* | `docs/rules/review/` |
| 跨对话续做、纠错、复盘 | R-RESUME-*、R-LEARN-* | `docs/operation-spec-and-retrospective.md`、`docs/correction-prevention.md` |
| 平台约束（Seedance VIP、LibTV mixed2video） | R-PLAT-* | `docs/operator-runbook.md` 第 6 节 |

## 5. 架构地图

```text
src/cli.js → commands/（参数与输出）→ services/（一个工作流一个 service）
          → domain/（纯状态机与校验）→ storage/（原子写、项目锁、事务日志）
          → adapters/（libtv CLI、RunningHub、进程执行）
schemas/ 产物 JSON Schema；templates/project/ init 模板；tests/ 镜像 src/
knowledge/recipes 配方库；knowledge/profile 偏好与产品库
```

- 产物状态机：draft → awaiting_review → locked（R-ART-001）。
- 存储：`json-store` 原子写，`project-lock` 互斥锁，`transaction-journal` 崩溃重放。

## 6. 环境

- 仓库位于 exFAT 外置盘：读目录要过滤 `._*`；落盘不能依赖 `link()`，要有 ENOTSUP 回退（R-ENV-001、R-ENV-002）。
- `.superpowers/`、`.lavish/`、`.worktrees/` 是辅助目录，不是源码。
- 运行时：Node ≥22，ESM；依赖与 Python 政策见 R-ENV-003（待决定）。

## 7. 验证

- `npm test` 全量；改动编排、门禁、adapter、恢复逻辑后跑 `npm run test:e2e`；改动恢复、入场、分段、失败重试后跑 `npm run test:workflow-regression`；宣布就绪前跑 `npm run verify`。
- 按 runbook 操作，不编造文档外的 live 命令（R-OPS-001）。

## 8. 规则变更

- 新增规则：写 `docs/rules/<ID>.md`，状态为“候选”，注明执行器与测试；验证通过后才改为“生效”。
- 删除规则：只能改为“废弃”，写明原因和取代者；不得直接删除。
- 用户纠正：先区分项目特例、通用规则和工具限制，再决定写入偏好库、规则库或代码；不往本文件追加带日期的段落。
