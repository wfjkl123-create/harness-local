# 规则审计：对照《Rethinking Claude Code best practices》（2026-12-17）

来源文章：https://claude.dev/blog/rethinking-claude-code-best-practices/（Lydia Hallie，2026-12-16）。
文章要点：新模型能读懂意图，过度强调会让规则被用到不该用的地方；入口只写代码里看不出的东西并附理由；一次都不能错的事交给 deny 规则、hook、CI 或代码，不靠文字。

本文只是建议清单，没有改动任何规则。范围：CLAUDE.md、docs/rules/production/P01–P15、docs/rules/ 下主要细则、.claude/settings.json、Stop hook。
标记“已核”的条目由主对话复查过原文或代码；其余来自四个只读审查代理，动手前逐条再核。

## 先修：规则之间互相打架（模型照哪条做都可能错）

> 2026-12-17 已按用户“先修那15处矛盾”全部处理：P01/P08/P09/P10/P13/P14 登记在 `migration.json`（P01/P08/P09 原文存 `docs/rules/archive/2026-12-17-conflict-fix/`），其余为未锁定文件直接修改；规则治理测试与 `npm run verify` 通过。按日期推断的取舍：人物板取 12-02 的“特写 + 去头三视图”；简单复刻“做坏换 Wan、被审核拦转小云雀”；`seedance-sequence` 已不存在，以 `seedance-camera` + `seedance-continuation` 代替。未处理的相邻冲突：`production-lessons.md:74` 三换默认模型（需求表 vs 近期批次用 HappyWan）。

| # | 位置 | 冲突 | 建议 |
|---|---|---|---|
| 1 | `docs/rules/batch-authorization.md:67`（已核） vs `working-preferences.md:29-32` | 简单复刻路由写“还是被拦，就改掉违规的地方，改用分镜法”；用户 12-12 原话“永远都不要为了过审核，改变复刻视频的要求”，被拦转小云雀 | 按用户最新要求改写第 3 步：被拦转小云雀，不改画面 |
| 2 | `P10.md:85`（已核） | 写“门1/2/3/5 通过 Lavish 网页，门4 不在对话里要批准”，而对话协作约定已改为对话是审核面；P10 还标着“每次对话首先读这里” | 删掉或改成指向对话协作约定 |
| 3 | `P10.md:63`（已核） vs `P10.md:106` | Always 里“重试失败操作（换参数、降级方案，最多 2 次）”没限定非付费 | 补“仅限非付费操作” |
| 4 | `P10.md:77` vs `CLAUDE.md:10` | “任何情形下逐节点授权” vs 整条片一次授权 | 收成一句，指向 batch-authorization |
| 5 | `CLAUDE.md:10`、`conversation-production-contract.md:44` 等 | 展示清单写死“480p”，MAGI-2 默认 1080p | 改成“分辨率（按默认设置）”（同步 AGENTS.md） |
| 6 | `working-preferences.md:45` vs `quick-intake.md:35` / `src/config/defaults.js:10` | “原创剧情不用 Wan 3” vs Wan 3.0 Prime 是所有片唯一默认 | 把例外写进默认设置表 |
| 7 | `quick-intake.md:40` vs `:42` vs `working-preferences.md:33` | 人物板：四格 / 三视图+特写 / 特写+去头三视图，三种说法 | 需用户定一个 |
| 8 | `video-project-workflow.md:26`、`batch-authorization.md:69` vs `working-preferences.md:18` | “零上下文对抗审查” vs “审查员要带项目上下文” | 统一为“剧情审查带上下文” |
| 9 | `working-preferences.md:22` vs `quick-intake.md:46-47` | “时长压到最短” vs “每次生成不短于 10 秒” | 写明前者指成片总长 |
| 10 | `P09.md:10,12`、`P08.md:5` vs `quick-intake.md:24,45` | Gate 0 仍要问“事实权威还是灵感”、默认问四路；quick-intake 已定 A/C 类不再问 | 加例外 |
| 11 | `P13.md:21-37` | 入口写 `~/.codex/...` 路径；要求的 `seedance-characters/camera/sequence` Skill 本机未安装，按“不可读就停止”会卡住 | 入口改 harness-image-prompt；核实或删掉三个 Skill |
| 12 | `P14.md:50,100,108`、`P01.md` 全文 | 仍按 Lavish / Codex 侧边栏审核 | P01 退役，P14 改成对话审核 |
| 13 | `video-project-workflow.md:83` vs `CLAUDE.md:14` | 允许在浏览器里完成 libtv login 回调 vs 禁止浏览器代操作 | 写明唯一例外和理由，或改为用户自己完成 |
| 14 | `preflight-and-upscale-gate.md:26` | 时长上限表 ≤30 秒，代码是 min(schema, 20s)，还缺 MAGI-2/HappyWan | 删表，指向 `libtv-node-preflight.js` |
| 15 | `recipe-a-keyframe-swap.md:3,7` | 正文“试用中”的步骤已被第 7 行现状推翻 | 定稿或降为“点名时用” |

## 再补：一次都不能错、但只靠文字或易绕过的通配

已经由代码硬拦的（文字可以放心缩成“目标＋理由”）：`--live` 一次性授权与指纹（`libtv-video-generation-service.js:1166,1239`）、SUBMITTING 不确定状态、film 授权次数/返修 1 次/指纹变更（`film-ledger.js`、`film-service.js`）、图片提示词必须来自模板、密钥 redact。

缺口：

| # | 位置 | 缺口 | 建议机制 |
|---|---|---|---|
| F1 | `.claude/settings.json` ask 规则 | 拦不住 `harness generate-libtv-video --live`（package.json bin 名，已核）、`node src/cli generate-...`（省 .js）、写进脚本再跑、PowerShell Start-Process 拆参数 | PreToolUse hook：规范化命令后见 `--live` / `libtv ... --run` 返回 ask |
| F2 | `src/services/film-service.js:446`（已核） | `film autopilot` 不检查 `filmKind === 'A'`，剧情片也能开全权 | 加一行检查 |
| F3 | `batch-authorization.md:26-29` | 整条授权下，上一段没判结论也能提交下一段 | `scope: batch` 提交前要求上一段已 check |
| F4 | `working-preferences.md:32` | 小云雀提交不进 film 账本、不计入“段数+2”额度 | 让小云雀提交也走 approve/submit 或计数 |
| F5 | settings.json | 未保护 `.claude/settings*.json`、`.claude/hooks/**`（含 `.verify-stamp`） | deny Edit/Write |
| F6 | `engineering.md:8`、`P10.md:92-97` | 手改 `project-state.json`、写假 `reviews/*.json`、删失败证据：未见强制 | deny Edit/Write 项目状态与 reviews；hook 拦对项目目录的 rm/Remove-Item |
| F7 | settings.json | 原文更正：Read deny 对点名文件的 `cat`/`head`/`sed` 有效；挡不住的是 `cat .env*`、`source .env`、`grep -r`、脚本内读取、`node -e process.env`、`$env:`（PowerShell `Get-Content` 是否覆盖未验证） | hook 拦通配读取和环境变量转储 |
| F8 | `external-audit` 等 `--live` | 调外部模型，不在 ask 里 | 需用户确认是否收费 |
| F9 | `quick-intake.md:46` | “不短于 10 秒”只在全权模式检查 | 普通 approve 也检查或体检 WARN |
| F10 | `.claude/hooks/verify-on-stop.mjs:11` | WATCHED 漏 `apps/`、`tools/`、`knowledge/`；与本轮无关的失败会每轮挡一次 | 补目录；失败哈希不变时只提示 |

> 2026-12-17 处理情况：F1（PreToolUse `guard.mjs` 规范化后对 `--live` / `libtv node --run` 返回 ask）、F2（B/D 类不能开全权）、F3（整条授权按顺序、上一段出片且 film check 过才提交下一段，失败或不合格停下）、F4（`filmExternalSubmit`：小云雀提交记账并计入额度）、F5（`.claude` 设置与 hook 加 deny，guard 也拦）、F6（项目状态、reviews、runs、film 账本禁止 Edit/Write 和 shell 写入；删项目文件要确认）、F7（`.env*` 通配、source、环境变量整份打印、凭据目录 deny）、F9（普通授权也查 10 秒下限，补段 4 秒）、F10（Stop hook 补 apps/tools/knowledge/.claude/hooks，失败后无改动不重跑，npm 没跑起来不当测试失败）已做，测试在 `tests/hooks/guard.test.js` 与 `tests/services/film-service.test.js`。F8 的三个审计命令已一并进 ask（是否收费待用户确认，可再放开）。仍拦不全：变量拼出来的命令、写进脚本再跑的付费调用；hook 返回 ask 在 bypass 模式下是否仍弹窗未实测。

## 后精简：重复、过时补丁、代码里看得到的内容

- 重复最严重：对话里展示生成包的清单写了 7 处；480p 写了 6+ 处；“先调 seedance2-prompt”写了 3 处且都用“必须”；“不停车”在 P10 写了 3 遍；汇报规则、简单复刻路由、先查再问各 3 处。各留一个出处，其余改链接。
- 可删（代码或 `--help` 能读到）：`video-project-workflow.md:14-51` film 命令表、`P14.md:110-146` 命令路由与常用命令（先给 cli.js 补 help；保留 `:133` 授权口令）、`P10.md:15-27` 实现规格、`P12` 枚举值、`CLAUDE.md:56-59` 架构地图、`quick-intake.md:35` 抄来的模型 schema。
- 过时补丁：`P14.md:104-106` OpenCodex 502/arkcli、`P14.md:87` Seedance 2.0 VIP 约束、`P08.md:8-15` Hypit、`P10.md:61` “非 GPT 优先”、`P14.md:12-15` 把 7 月设计文档列为第一权威、`production-lessons.md:133-140` 已作废节、`skill-map.md:25-38` 合并日志、项目专属痕迹（收腹裤、背背佳链接）。
- 去强调：P10 标题的 ⚡“每次对话首先读这里”（和入口“按触发读取”矛盾）、`P14.md:36` “唯一授权规则（跨项目最高优先级）”、`P10.md:68` “不得高频 commentary”。不可逆的付费授权条目（`P15.md:49`、`P08.md:23`）保持原强度。
- 补理由：`complex-original-checklist.md:43,45`、P04（成本）、P11:6（抽帧看不出节奏）。
- 可退役文件：P01、P03（与入口重复）。

各组估计可精简比例：P01–P12 约 40–45%，P08/P09/P13–P15 约 35%，工作流文档约 35–45%。

## 治理机制本身

- `tests/rule-governance.test.js` 锁的是文字（逐字指纹、engineering.md 11 个关键词、CLAUDE.md ≤8192 字节，现在 8189），不锁行为。任何删改都要在 `migration.json` 的 `authorizedRevisions` 存档登记，P01/P02/P04–P07 首次修订还要先存原文。
- 建议：给“删除或软化”开一条有授权记录的通道；CLAUDE.md 改为 `@AGENTS.md` 引用以解除 3 字节余量；`video-project-workflow.md` 的“10–20 秒”和 `production-lessons.md` 旧编号表也被测试引用，改前同步。
- 按 CLAUDE.md:68，改变规则强度或范围需要用户明确授权。

## 对照原文全文后的补充（同日）

- 已核：仓库没有 `.github/workflows`，检查只在本机 Stop hook 里跑。原文认为 CI 是最重要的一层；本仓库只在本机单人使用时风险较低，若开云端或并行会话就需要补。
- 已核：Stop hook 用 exit 2 送回、`stop_hook_active` 防死循环，符合原文语义；原文版只在云端跑（因为 hook 在沙箱外），Windows 本机没有沙箱，本地跑无额外损失。
- 已核：`.claude/settings.local.json` 只有 2 条 allow，旧 allow 规则不是问题。
- 新增：原文建议用 auto mode 替代 `--dangerously-skip-permissions`。本仓库会话常以 bypass 模式运行，此时只有 deny 规则和 hook 兜底；ask 规则在 bypass 下是否仍弹窗未验证。
- 新增：原文对验收测试的做法是 `Edit` deny 防止“改测试让它通过”。本仓库对应的是 `tests/rule-governance.test.js`、`tests/rule-consistency.test.js` 和 `docs/rules/migration.json`：模型可以顺手改测试或登记修订来让规则删改通过，可考虑一并 deny 或放进 CODEOWNERS。
- 新增：`/doctor prompt-audit` 会按当前模型审 CLAUDE.md 和 Skill，只提建议不改文件，需用户在终端自己运行，可与本清单互相印证。

## 建议顺序

1. 修 15 处矛盾（不改强度，只对齐用户最新决定）。
2. 补 F1–F7 机制（F2 一行代码，F5/F6 是 settings deny，F1/F7 写一个 PreToolUse hook）。
3. 再做精简，并同步迁移测试。
