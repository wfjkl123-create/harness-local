# Harness 维护进度

只记录 Harness 自身（代码、规则、测试）的在途工作；视频项目状态以各项目 `project-state.json` 为准。新会话改 Harness 前先读本页，收工前更新。

## 当前状态（2026-10-28）

- 分支 `fix/legacy-prompt-lineage-scope`，已按功能拆成 15 个提交（`5a32153`…），未推送。
- 工作区 `npm test` 2525/2525、`npm run test:e2e` 46/46、`tests/rule-governance.test.js` 3/3 通过。
- 干净导出 HEAD 跑 `run-local-tests`：2525 项失败 22（拆分前 HEAD 为 2199 项失败 58），剩余全部来自读取本地 `projects/` 的 5 个测试文件，见「待决」1。`tools/libtv-chatgpt-mcp` 需先按 lockfile 安装依赖。
- `5a32153`、`3165fcf`、`9b4de35` 三个提交仍缺 `apps/harness-studio`（拆分前就缺），从 `ead1c6a` 起各提交相对引用均可解析。

## 本轮已完成

- `tests/architecture-boundaries.test.js`：domain 层跨层引用检查，冻结现存 3 处违规（ratchet）。
- `src/storage/path-guard.js`：存储写入拒绝含 `undefined`/`null`/`NaN` 段的路径。起因是 2026-10-01 写出的根目录 `undefined/planning/standing-close-opening/...`（属于南极人项目，原项目内无此文件）。
- `.gitignore` 忽略本地生产数据、工具运行时与 `*.json.tmp`；`tools/libtv-chatgpt-mcp/verification.json` 含私有 tunnel ID 与对话链接，保留本地不入库。

## 改动分拣

### 已提交（原「应提交」清单，按功能拆分）

- 全部 58 个已修改文件：工作区 `src/` 修改引用了 19 个未跟踪新模块，单独提交会断。
- 未跟踪代码与测试：`src/**`、`tests/**`（含 `tests/fixtures/libtv-pre-submit-validation/`、`tests/fixtures/s03-v15/`）、`schemas/multi-state-character-input-contract.schema.json`。
- `apps/harness-studio/`（`npm run studio` 与 `tests/ui` 依赖）。
- `tools/typesafe-desktop-control/`、`tools/libtv-chatgpt-mcp/`（不含 `node_modules/`、`outputs/`；被 `run-local-tests` 纳入）、`tools/monocular_depth_video_runner.py`（被测试调用）。
- 规则与知识：`docs/rules/conversation-production-contract.md`、`docs/rules/archive/20261021-230457-conversation-contract/`、`templates/original-story/`、`knowledge/original-story/` 及 7 个新增 `knowledge/replication-library/*.md`、`docs/research/` 4 篇。
- 建议按功能拆提交：原创剧情选项、多状态角色输入契约、首帧配对输入契约、LibTV 对账/续接、Studio、规则/知识、本轮 A+B。

### 已加进 .gitignore

见根目录 `.gitignore` 末尾两段。

### 需要你决定

- `.agents/skills/`：`kling-cli`、`typesafe-ai` 来自 `skills-lock.json`（可提交 lock、忽略副本）；`libtv-review-and-rewrite`、`koc-remake-orchestrator` 不在 lock 里，像是自有 Skill，是否入库？
- `tools/` 下约 40 个按项目命名的一次性 Python/Swift/Shell 脚本（如 `reanonymize_p06_*`、`build_shapewear_*_v7..v10`）：入库存档、移到项目目录，还是忽略？
- `docs/retrospectives/2026-10-20-asset-prompt-ablation/` 图片 456MB：入库会显著增大仓库，建议只提交报告与脚本、图片留本地或按清单记 SHA。
- `handoffs/qidang-warm-product-tvc-agent-package-v1*`（604MB）、`examples/`、`face-replacement-local-v1/`、根目录 `新中式浮雕内裤_四视角展示图.png`、`动画作品/`。
- `undefined/` 目录：作为失败证据保留、移回南极人项目，或删除。

## 待决问题

1. 5 个测试读取本地 `projects/` 真实项目，干净检出必失败（30 项）：`seedance25-standard30-execution-service`、`source-modification-seedance20`、`seedance20-standard15-libtv-canvas`、`source-modification-execution-service`、`seedance25-standard30-libtv-canvas`（均在 `tests/services/`）。应改为 fixture，或明确标为本地数据测试并从离线全量中分出。
2. domain 层 3 处冻结违规待拆（见架构边界测试）。
3. `.git/objects/pack/._*`（外置盘 AppleDouble）导致每条 git 命令报 `non-monotonic index`，待批准后清理。
4. 入口 `CLAUDE.md`/`AGENTS.md` 第 6、8 行重复。
