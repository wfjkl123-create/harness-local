# 规则治理报告（第一步：只读盘点）

日期：2026-10-19。依据：`docs/research/2026-10-19-harness-v3-design.md` §2、§4.5。
本轮**只出报告与草案**：未改 AGENTS.md / CLAUDE.md / 全局规则 / 代码，未提交 git。

## 0. 比对对象

| 版本 | 行数 | 说明 |
|---|---|---|
| `git HEAD:AGENTS.md`（2026-07-24） | 34 | 最后一次提交的版本 |
| `.worktrees/ice-silk-integration/AGENTS.md`（07-22，未提交改动 35 项） | 98 | **所有旧版的超集**：包含其余 5 个 worktree 版本的全部条目，另有架构、核心机制、环境注意事项等章节 |
| 其余 5 个 worktree（chatgpt-image2-assets、exfat-download-validation、ice-silk-harness、replication-workflow、segment-spec-validation） | 34–41 | 都是上面两份的子集或早期写法 |
| 现行 `AGENTS.md`（与 `CLAUDE.md` 逐字节相同；CLAUDE.md 未被 git 跟踪） | 452 | 约 70KB |
| `~/.codex/AGENTS.md` | 14KB | 跨项目通用原则 |

方法：把 7 份旧版合并去重（73 行），先做逐行差集（69 行在现行版和全局版里找不到原句），再按语义归并成 30 条规则，逐条到现行版和全局版里找对应条目，并核对 `src/`、`tests/` 中的执行代码。

## 1. 逐条结论

状态说明：
- **保留**：现行版有对应条目。
- **改写**：意思还在，但表述或范围变了。
- **被取代**：有意改变了方向。
- **缺失**：现行版里找不到。

| ID | 旧规则（简写） | 现行规则文件 | 代码执行 | 测试 | 结论 |
|---|---|---|---|---|---|
| L01 | 密钥不得打印/落盘（日志、聊天、提交文件、运行记录、环境转储、报错） | 改写：只剩一句“泄露密钥/凭据到日志、文件、输出”；全局版有通用条款 | `src/config/env.js` 的 redact 机制 + Keychain 读取 | `tests/adapters/runninghub-adapter.test.js` 等 | 改写，范围变窄（“提交文件”“环境转储”“报错信息”不再点名） |
| L02 | 只消费 `locked` 产物 | 保留 | `src/domain/artifact.js` | 有 | 保留 |
| L03 | 不删失败产物 | 保留 | — | — | 保留 |
| L04 | 纯 Node ≥22、ESM、零 npm 依赖、不加 Python 辅助 | **缺失** | `package.json` 仍然没有 dependencies，`engines>=22`、`type: module`。但 `src/services/koc-media-preparation-service.js:310` 会调用 `python3`；`scripts/` 下有 18 个 .py；`tools/libtv-chatgpt-mcp` 带 `node_modules` | 无 | **缺失，且实际已经偏离**（Python 辅助脚本已经进入运行时路径）。需要你决定：恢复这条规则，还是正式废弃 |
| L05 | 安全图片发布与 LibTV 快照执行只支持 Darwin/Linux，其他平台失败即关闭 | **缺失** | `src/` 中未找到 `process.platform` 检查 | 无 | 缺失；代码里也找不到执行点，可能已经随旧实现一起被删除 |
| L06 | 资产图默认走 Codex 内置 ChatGPT Image 2 | 改写为 `gpt-image-2-style-library` + Codex `image_gen` | — | — | 改写（有意的） |
| L07 | 只有人明确选择时才把 LibTV 作为后备引擎 | **被取代**：现在 LibTV 画布是门 4 的主审核面；“RunningHub 仅用户明确选择时使用” | — | — | 被取代（有意），但没有任何文档记录这次取代的决定 |
| L08 | LibTV 只能通过官方 `libtv` CLI 访问，禁止 HTTP、浏览器自动化或自创集成 | **缺失** | `src/adapters/libtv-adapter.js` 仍只调用 `libtv` CLI；`src/` 中没有直连 LibTV 的 HTTP 或浏览器调用。另外 `tools/libtv-chatgpt-mcp/`（connect.py、secure-key-receiver.py）是一条独立的 LibTV 接入通道 | `tests/services/libtv-*` | **规则缺失，但 src 仍然遵守**。`tools/` 下的 MCP 是否违反这条规则，需要人判断（见 §3） |
| L09 | `npm test`；改编排、门禁、adapter、恢复逻辑后跑 `test:e2e`；宣布就绪前跑 `verify` | 改写：命令表还在，`test:e2e` 的触发条件被删了 | `package.json` scripts 都在 | — | 改写，丢了“什么时候必须跑 e2e” |
| L10 | 按 runbook 操作，不得编造文档外的 live 命令 | **缺失**（全局版只有“不得编造执行结果”，含义不同） | — | — | 缺失 |
| L11 | 用 `register-artifact` 登记，不得手改 `project-state.json` | 保留 | — | — | 保留 |
| L12 | 规范分段只能来自绑定校验和的完整方案（`--input`）；`--duration/--beats` 算出来的只是 `nonCanonical` 指导，不能提交或批准 | **缺失**；命令表写的是“`segments` 分段（自动锁定）” | `src/commands/segments.js:15-17` 禁止 `--input` 与 `--duration/--beats` 混用，但 `nonCanonical` 标记在 src 和 tests 里都找不到 | 无 | 缺失，代码的语义也变了（“自动锁定”与旧版“提交并审批”相反）。需要确认是有意为之 |
| L13 | `generate-assets --live` 前先审需求清单；每个生成的媒体都要批准后才能重编译最终清单 | **缺失**（命令表只剩一行） | — | — | 缺失；部分被“门 3 资产审核”覆盖 |
| L14 | 先 `--dry-run`，再 `approve-paid-generation`，`--live` 原子地消费这份绑定指纹的批准，只能用一次 | 改写：门 4 一节提到这两个命令 | `src/services/video-generation-service.js` | `tests/e2e/failure-replay.test.js` 等 | 改写，基本保留 |
| L15 | RunningHub 已有 taskId 但本地没跑完时，用 `--resume`，**绝不提交替代任务** | **缺失** | `video-generation-service.js:684` 只允许带 taskId、未终止的 run 续跑 | `tests/e2e/failure-replay.test.js` | **规则缺失，但代码仍执行** |
| L16 | `SUBMITTING` 且无 taskId = 不确定性门：绝不自动重试；人在 RunningHub 控制台核实后才能 `reconcile-video-submit` | **缺失**（只剩命令表里一行“不确定性门禁解除”） | `video-generation-service.js`、`next-action-service.js`、`doctor-service.js`、`reconcile-libtv-run.js` | `tests/services/next-action-service.test.js`、`doctor-service.test.js`、e2e | **规则缺失，但代码和测试仍执行** |
| L17 | 交接证据只能来自人工批准的视频，并在编译下一段前登记观察证据 | 改写并扩充为 `handoff_reconciliation_v1` | 有 | 有 | 保留（扩充） |
| L18 | 复刻产物先 `record-machine-review` 再 `submit-review`；机器证据不能锁定、批准付费或触发生成；关键分镜和复刻视频需要 Claude、Codex 双通过同一 SHA | 改写为“多智能体独立复核”；“机器证据不能锁定”和“双通过同一 SHA”没有原句 | `record-machine-review` 命令在 `src/cli.js` 里已不存在 | — | 改写；原命令已删除 |
| L19 | 分层架构地图（cli → commands → services → domain → storage → adapters） | **缺失** | 目录结构仍然如此 | — | 缺失（新人和弱模型失去了地图） |
| L20 | 产物状态机：draft → awaiting_review → locked；锁定绑定 `lockedByReviewId`；媒体锁定绑定 SHA | **缺失**（只剩“locked”这个词） | `src/domain/artifact.js` | `tests/domain/current-artifact.test.js` 等 | 规则缺失，代码仍执行 |
| L21 | 存储三件套：原子 JSON 写入、项目锁、跨文件事务日志 | **缺失** | `src/storage/` | `tests/storage/json-store.test.js`、`project-lock.test.js`；事务日志由 `tests/e2e/failure-replay.test.js` 等间接覆盖 | 规则缺失，代码仍执行 |
| L22 | 付费生成指纹绑定：任何输入变化都会让批准失效 | 改写（门 4 各条） | 有 | 有 | 保留 |
| L23 | 密钥只从环境变量或 `.env.local` 读取，统一 redact | **缺失**（全局版只有通用条款）；现在还新增了 Keychain 读取 | `src/config/env.js` | 有 | 规则缺失，代码仍执行，且已演进 |
| L24 | 规则学习：退回反馈 → candidate → 修复成功且人批准后升为 hard；`compile-seedance --rule-context` 注入 | **缺失** | `src/domain/rules.js`、`rule-service.js`、`compile-seedance.js` 还在 | `tests/domain/rules.test.js`、`tests/services/rule-service.test.js` | 规则缺失，机制还在但没人用（项目里 8 个候选，0 个 hard） |
| L25 | 固定 9:16、720p、每段 ≤15 秒 | 被取代：改为 480p 默认 | `src/config/defaults.js`：480p、9:16、15 | — | 被取代（有意，有记录） |
| L26 | exFAT 会产生 `._*` AppleDouble 文件，读目录时必须过滤 | **缺失** | 多处有 `startsWith('._')` 过滤 | `tests/e2e/failure-replay.test.js` 等 | 规则缺失，代码大多仍执行 |
| L27 | exFAT 不支持硬链接：临时文件转正式文件不能用 `link()`，要用 `wx` + `rename` 回退 | **缺失** | `video-intake-service.js:101-106` 有 ENOTSUP/EPERM/EXDEV 回退；**但 `src/commands/generate-assets.js:199` 和 `:331` 直接 `link()`，没有回退** | 无专门测试 | **规则缺失，且已经出现回归风险**：在 exFAT 盘上，LibTV 资产落盘可能报 ENOTSUP |
| L28 | `.superpowers/`、`.lavish/`、`.worktrees/` 是辅助目录，已 gitignore | 缺失 | — | — | 缺失（低风险） |
| L29 | 阅读顺序：设计 spec → Image2 spec → 实施计划 → Image2 计划 → runbook → project-state | 改写：“权威文档”只剩 4 项，Image2 的两份被删 | — | — | 改写 |
| L30 | `test:governance`、跑单个测试文件的写法 | 缺失 | scripts 仍在 | — | 缺失（低风险） |

**统计**：30 条里，保留或基本保留 7 条，有意改写或被取代 7 条，**缺失 16 条**。在这 16 条缺失规则中，有 **8 条代码仍在执行**（L08、L15、L16、L20、L21、L23、L24、L26），也就是“机制还在，但 Agent 不知道”；有 **3 条实际已经偏离或存在回归风险**（L04、L12、L27）。

## 2. 为什么会丢（机制层面）

1. 7 月 24 日之后没有提交，规则改写没有 diff 可查。
2. 规则存放在 7 处以上（HEAD、6 个 worktree、现行版、CLAUDE.md 拷贝、全局版），每次重写只基于其中一份。
3. 后续重写的重心转向制作流程规则，英文的工程不变量章节被整体替换掉，没有逐条迁移清单。
4. 被取代的规则（L07、L25）没有记录“被什么取代、为什么”，所以无法区分“有意改变”和“无意丢失”。

## 3. 需要人判断的冲突（本轮不处理）

1. **`tools/libtv-chatgpt-mcp/README.md` 写着 `paidEnabled=true、requiresConfirmation=false`，“提出生成请求即可执行”。** 这和现行 AGENTS.md 门 4“助手不得代提交、需逐节点授权”冲突，也可能和 L08（只能用 CLI）冲突。它是 Harness 之外的独立工具，需要你决定它的地位。
2. **L04 零依赖 / 无 Python**：Python 已经进入运行时（KOC 头部遮挡脚本）。是恢复这条规则，还是正式改写为“允许 Python，但必须……”？
3. **L12 分段**：“自动锁定”是有意改变，还是丢失了审批步骤？

### 用户决定（2026-10-19）

- 付费的**视频**生成必须由人确认，助手不得直接执行；只有用户明确说“这个视频可以直接生成”时才例外。**图片**生成不受此限制。→ `tools/libtv-chatgpt-mcp` 的视频路径需要改成“必须确认”，图片路径保持现状（尚未修改）。
- 零依赖 / Python 政策、分段自动锁定：已向用户解释，等待决定。

## 4. 建议的后续顺序（都需要先获批准）

1. 先提交 git（分批），固定当前基线。
2. 把 8 条“代码仍在执行”的规则补回地图：只需一行指向执行器，不必写全文。
3. 修复 L27 的回归风险：`generate-assets.js` 的两处 `link()` 补上 exFAT 回退，并加测试。
4. 针对 §3 的三个冲突做决定，把结果写成 `docs/rules/` 条目（状态写“生效”或“废弃”，并附原因）。
5. 用 `docs/research/drafts/AGENTS.map.draft.md` 替换现行 AGENTS.md；CLAUDE.md 改为只写 `@AGENTS.md`；现行 452 行规则逐条迁入 `docs/rules/`，并标出由哪个执行器负责。

## 5. 产出文件

- 本报告：`docs/research/rule-governance-report.md`
- AGENTS.md 地图草案：`docs/research/drafts/AGENTS.map.draft.md`
- 规则条目格式与示例：`docs/rules/README.md`，以及 `docs/rules/` 下的 3 个示例条目（状态均为“候选”，不生效）
