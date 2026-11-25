# 提升词-harness v3 规划书：偏好单一真源 + 跨对话自循环

- 日期：2026-09-28
- 状态：**待审批**。写这份文档时只做了只读调查，没有改任何代码、规则或项目文件。
- 范围：`/Volumes/WD_BLACK/AI学习文件/提升词-harness`、它依赖的 `~/.codex/skills/seedance2-prompt-skill`，以及 `~/Documents/Codex/error-review` 每日复盘
- 不在范围内：磁盘清理（仓库总计 354 GB）、Harness Studio 的 UI 改版、firstmate / OpenCodex 运维类错误

---

## 0. 一句话结论

问题不在规则太少，而在于：**规则太多、彼此冲突，而且每次纠错都只是“再往文档里加一段”。** v3 要把“记住”从写在文档里的文字，变成真正起作用的机制：

1. **一份偏好表**：480p、模型、音频等默认值只在这里写一次，代码和所有对话都从这里读取；
2. **一个跨项目经验库**：以后犯过的错会变成短卡片、校验代码或回归测试，而不再是 AGENTS.md 里的一段话；
3. **四个钩子**：新对话开始时自动注入默认值，用户说“以后都…”时自动写入偏好表，参数不对时直接拦下，对话结束时顺手记录纠错；
4. **分级自动闭环**：确定性问题当天自动修好，判断类问题每周花 5 分钟由你拍板；
5. **瘦身**：AGENTS.md 从 60 KB 压到 8 KB 以内；流程分成三条车道；命令从 119 条砍到大约 45 条。

---

## 1. 现状诊断（每条都有证据）

### 1.1 为什么“以后默认 480p”在其他对话里不生效

同一个“视频分辨率默认值”，现在至少写在 6 个地方，而且内容互相矛盾：

| 位置 | 内容 |
|---|---|
| `AGENTS.md:129` | 所有视频节点默认 `480p` |
| `AGENTS.md:324` | `480p` 只是低成本测试基线，**不是正式镜头的固定参数** |
| `AGENTS.md:342` | 分辨率由原片反推，**不低于原片**；低于原片时在编译阶段直接判 FAIL |
| `src/domain/video-model-profile.js` | 2.0 VIP 默认 480p，**2.0 Mini 默认 720p**，2.5 默认 720p |
| `src/commands/compile-seedance.js:278` | 用 if 分支补丁防止“静默升级用户锁定的 480p” |
| Codex `MEMORY.md`（232 KB，2168 行） | 480p 只作为某几个项目的事实零散出现 |

你说过“一直用 2.0 Mini”（9/15）。Mini 的代码默认值是 **720p**，于是只要选了 Mini，就会自动变成 720p。你在 9/14、9/15、9/17 三个对话里分别重复过 480p，但每次都没有写回任何一处权威位置。

### 1.2 不止 480p：同一种病在音频、模型、生图路线、Blender 上都在发作

| 你的长期要求 | 你说过多少次 | 与之相反的规则或代码 |
|---|---|---|
| 永远不要关闭音频生成 | 9/4–9/9 至少 7 次（“forever”“重复 3 遍”） | `AGENTS.md:324-325` 写着“**不得全局硬编码 generateAudio=true**”，还提供 `silent_visual_test` 静音选项 |
| 一直用 Seedance 2.0 Mini | 9/15 | `AGENTS.md:330` 写着“视频默认 Seedance 2.0 VIP”；代码里有 **15 处**把缺省模型写死为 `'Seedance 2.0 VIP'` |
| 一直用 LibTV 生图 | 9/21 | `AGENTS.md:328` 写着“资产图片默认由 Codex image_gen 执行” |
| 禁止 Blender 建模路线（ERR-005） | 3 次 | `AGENTS.md:290/334` 仍把 Blender 强控制写成默认路线 |

**结论：** AGENTS.md 每次对话都会加载，优先级又高于记忆，所以当它和你的偏好冲突时，Agent 会照着 AGENTS.md 做。你的偏好只存在于聊天记录和 232 KB 的记忆文件里，Agent 能不能看到全凭运气。

### 1.3 纠错闭环是断的：能发现错误，但修复从来没有落地

`~/Documents/Codex/error-review` 每天 21:00 跑一次复盘，到目前为止：

- 台账里有 **34 条根因，关闭 0 条**。其中 21 条是 `proposal_pending`（最早的从 8/10 挂到现在），13 条是 `open`；
- 复发最多的几条：**ERR-003 流程过重 19 次、ERR-001 需求没理解就动手 17 次、ERR-006 没回读最新 Skill 17 次**；
- 34 条里有 **25 条（74%）被标为 `rule_ineffective`**，意思是规则明明写了，却没拦住；
- 几乎每份提案的修法都是“往 AGENTS.md 再追加一段”，这又让 AGENTS.md 更长，恰好加重了 ERR-003 和 ERR-006；
- Harness 自带的 `rules` 学习机制按单个项目保存（`projects/<id>/rules`）。103 个项目里只有 1 个用过，学到的规则也带不到别的项目。

### 1.4 规则体量太大，Agent 读不完也读不准

| 文件 | 体积 | 说明 |
|---|---|---|
| `AGENTS.md` | 60.8 KB / 397 行 | 每次对话必读 |
| `CLAUDE.md` | 60.8 KB | 与 AGENTS.md **逐字相同的副本**，改一份另一份就会漂移 |
| `docs/operator-runbook.md` | 98.6 KB / 1090 行 | 按需读取 |
| `seedance2-prompt-skill/SKILL.md` | 50.9 KB（7 月时只有 13.7 KB） | 另有 260 个文件、1.35 MB |
| Codex `MEMORY.md` | 232 KB | 由 Codex 自动维护 |

这些规则本身也在打架。例如第 93 行写“门与门之间是高速公路，不问问题”，同一份文件却要求 Gate 0 提 1–5 个问题、设 5 道人工门，每次交付前还要做三路多智能体复核。你在 9/9 的原话是：“你一直停下来让我确认、确认、确认，一直让我审核、审核、审核”。

### 1.5 状态机和真实工作脱节

- 103 个项目的 `project-state.json` 里：**45 个停在 intake，39 个停在 story_plan_review**，只有 1 个走到 archived。也就是说，82% 的项目在状态机里从没越过 Gate 2，真正的交付发生在状态机之外（LibTV 画布 + 手工操作）；
- 86 个主对话一共派生了 **752 个子代理对话**，平均每个主对话 8.7 个。累计 token 约 68 亿（含缓存重读）。主对话的中位持续时间是 16.6 小时（含等待时间），单个对话最高超过 4 亿 token。

### 1.6 代码面：命令太多，Agent 只能靠猜

- CLI 一共 119 条命令。在 838 个历史对话中，**20 条从未被调用，14 条调用次数 ≤15**，清单见附录 A；
- Agent 反复调用**不存在的命令**：`help` / `--help` 共 373 次（CLI 根本没有 help 命令），另外还有 `prepare-image-request` 20 次、`project-assets` 18 次、`execute-image-request` 14 次等。命令面太宽，又没有自带的说明，Agent 只好去猜 API；
- `audit-harness` 发现同一个路径校验 helper 被复制了 30 份；
- `npm test` 一共 1365 项，失败 18 项：其中 15 项来自 `outputs/` 和 `tools/` 里的备份副本（测试发现范围被污染），真实失败 3 项；
- Git 最后一次提交是 **7/24，此后积压了 640 个未提交改动**，另有 6 个 worktree。现在做任何大改，出了问题都回不去。

### 1.7 做过的流程会被遗忘

用户消息里至少有 17 条明确在抱怨“说过/教过/按以前的方式”，分布在 12 个主对话中，例如：

- “按照以前对话的一些方式方法上传到 YYT”（9/7 一天就说了 4 次）
- “按照以前的一些方式（我之前不是在其他一些对话里面教过你们嘛），把做好的这些全部拼回到原视频里面”
- “深度视频之前有做过的，提示模板都有，不要搞得这么复杂”

一个流程在某次对话里跑通之后，没有被沉淀成可以直接调用的脚本，下次只能重新摸索。

---

## 2. 根因归纳：五类根因，各有对应修法

以前的做法是，不管哪类根因，都在 AGENTS.md 里加一段。v3 改成按根因类型选修法：

| 根因类型 | 典型错误 | 正确的修法（v3） | 以前的做法 |
|---|---|---|---|
| ① 偏好没有持久化，或与规则冲突 | 480p、音频、Mini、LibTV 生图、Blender | 写进**偏好表**，代码读取，新对话开始时注入 | 在 AGENTS.md 再加一句 |
| ② 确定性约束没有校验 | 参考视频 >1.8s（ERR-027）、最短 4 秒、付费授权回执（ERR-029）、凭据外泄（ERR-013） | 做成**代码校验、PreToolUse 拦截和回归测试** | 写一段规则文字 |
| ③ 做法被遗忘 | YYT 上传、回填拼接、KOC 换脸、打码 | 沉淀成 **recipe 脚本**，一条命令就能跑 | 让用户再教一遍 |
| ④ 判断类失误 | 需求没理解就动手（ERR-001）、视觉保真不够（ERR-002） | 写成**按任务类型触发的短检查卡**（≤5 行），再配审片案例 | 加一条全局长规则 |
| ⑤ 流程过重 | ERR-003、ERR-009、ERR-022 | **删步骤、分车道** | 加一条“别太重”的规则 |

原则：**能用代码判断的，就不交给 Agent 去自觉遵守；能靠注入的，就不指望 Agent 自己去读。**

---

## 3. 目标架构

```
                ┌──────────────────────────────────────────┐
  你说“以后都…” │ UserPromptSubmit 钩子：识别长期偏好          │
  ────────────► │ → 写入 preferences.yaml（git 可追溯）       │
                └───────────────┬──────────────────────────┘
                                ▼
┌──────────────────┐   ┌──────────────────┐   ┌────────────────────┐
│ L0 偏好表         │   │ L1 经验库 lessons │   │ L4 做法库 recipes   │
│ preferences.yaml │   │ 跨项目短卡片       │   │ 可执行脚本          │
└───────┬──────────┘   └────────┬─────────┘   └─────────┬──────────┘
        │ 代码 resolveDefaults() │ 按触发词筛选            │ harness recipe <名>
        ▼                        ▼                        ▼
┌───────────────────────────────────────────────────────────────────┐
│ L2 钩子（Codex 与 Claude Code 共用同一套脚本）                     │
│  SessionStart：注入 ≤1.5KB 的“当前默认值 + 相关经验卡”             │
│  PreToolUse ：生成/画布命令的参数与偏好不符时拦截；未知命令给出 help │
│  Stop       ：本轮有纠错信号时，写入 lessons/inbox                  │
└───────────────────────────────┬───────────────────────────────────┘
                                ▼
┌───────────────────────────────────────────────────────────────────┐
│ L3 闭环（改造现有 21:00 每日复盘）                                  │
│  偏好类 → 自动写偏好表      确定性类 → 自动加校验和测试，测试绿再合入  │
│  做法类 → 起草 recipe       判断类 → 自动生成经验卡                  │
│  流程类 → 每周 ≤3 条提案，由你拍板                                   │
│  台账状态：open → mechanized → verified（14 天未复发）→ closed        │
└───────────────────────────────────────────────────────────────────┘
```

### 3.1 L0 偏好表 `config/preferences.yaml`

```yaml
# 只写“你的选择”，平台硬约束不放这里
video:
  resolution: 480p            # 2026-09-14 起，证据：会话 rollout-…
  model: Seedance 2.0 Mini
  generateAudio: always       # 只有当前节点的明确指令才能例外
  ratio: "9:16"
image:
  executor: libtv
routes:
  blender_modeling: banned
multiAgentReview: single      # 默认只派 1 路独立审查
```

- 代码里所有默认值都改为调用同一个 `resolveDefaults()`，替换掉现在分散的 20 多处硬编码；
- AGENTS.md 和各个 Skill **不再重复写具体数值**，只写一句“默认值见偏好表”，从根上杜绝互相矛盾；
- 提供命令：`harness pref get` / `harness pref set video.resolution 480p --evidence <会话>`；
- 优先级（从高到低）：**当前节点的明确指令 > 项目覆盖 `projects/<id>/overrides.yaml` > 偏好表 > 模型能力上限**；
- 三类信息严格分开：**偏好**（480p、Mini，你随时可以改）、**平台硬约束**（参考素材 >1.8s、48 kHz WAV，由代码校验）、**安全边界**（付费提交要节点级授权，写在 AGENTS.md，保持不变）。

### 3.2 L1 经验库 `lessons/`（跨项目）

每条经验一个小文件，例如：

```yaml
id: L-027
trigger: [libtv, 参考视频, reference-video]
rule: 参考视频/音频每段必须 >1.8s，且合计不超过 15s；太短时从原片取真实上下文扩展，不能补静音
enforcement: code        # code | hook | inject | checklist
check: src/domain/libtv-media-contract.js#assertMinDuration
evidence: [ERR-027, rollout-2026-09-14-…]
status: active           # active | retired
lastHit: 2026-09-14
```

- 它取代按项目保存的 `rules` 和复盘提案两套机制；
- SessionStart 只注入 `enforcement: inject/checklist`、且触发词和当前任务匹配的卡片；
- 30 天没有命中的卡片自动退役，保证库始终精简。

### 3.3 L2 钩子（先在 Phase 0 验证 Codex 的具体语义）

`/Users/wangfan/firstmate/.codex/hooks.json` 已经证明，这台机器上的 Codex 可以使用项目级 PreToolUse 和 Stop 钩子。v3 在 harness 仓库里新增 `.codex/hooks.json`，同时用 `.claude/settings.json` 调用同一组脚本：

| 钩子 | 作用 | 解决的问题 |
|---|---|---|
| SessionStart | 输出 ≤1.5 KB 的简报：当前默认值 + 相关经验卡 + 可用 recipe 列表 | 480p/音频/Mini 在新对话里第一时间就能看到，不依赖 Agent 去读 60 KB 的文件 |
| UserPromptSubmit | 同时出现“以后/默认/永远/一直/所有都/别再/记住”和参数词时，提醒 Agent 本轮用 `pref set` 写入并回显给你确认 | “在某个对话里说了以后都 480p”，这件事直接生效 |
| PreToolUse（Bash） | 解析 `libtv` 和 `src/cli.js generate-*`/`canvas` 命令：`enableSound=off`、分辨率或模型与偏好不符，且没有 `--override-reason` 时拦截；没有付费回执就执行 `--live` 时拦截；调用未知命令时直接返回 help | 音频被关、分辨率漂移、付费越权、373 次 `--help` 空转 |
| Stop | 本轮出现纠错信号（“不对/为什么/又/说过”）时，把会话路径和摘要追加到 `lessons/inbox.jsonl` | 让每日复盘有现成的线索，而不是在 16 GB 日志里重新搜 |

### 3.4 L3 闭环：改造现有的每日复盘

保留 21:00 的自动化，但把最后一步从“写提案然后无限期等批准”改成**分级落地**：

| 分类 | 动作 | 是否需要你批准 |
|---|---|---|
| 偏好类（你的原话足够明确） | `pref set` + 在报告中列出 | 不需要（git 可回滚），**需要你同意这项政策** |
| 确定性类 | 在 `auto/lesson-ERR-xxx` 分支上加校验和回归测试，全量测试通过后合入 | 同上 |
| 做法类 | 起草 recipe，标记为“待首次使用验证” | 首次使用时你就能看到结果 |
| 判断类 | 生成或更新经验卡（≤5 行、带触发词） | 不需要，每周可一键退役 |
| 流程类 | 进入每周提案，**每周最多 3 条，一页纸，你回复编号即可** | 需要 |

- 台账状态从“挂起”改为推进：`open → mechanized → verified（14 天未复发）→ closed`；
- 规定：同一根因出现第 2 次后，**24 小时内**必须变成机制，也就是代码、钩子、偏好或经验卡之一；
- 与现有规则“规则修改只能以提案形式产出”冲突，这一点需要你拍板（见第 8 节）。

### 3.5 L4 做法库 `recipes/`

先把你反复要求“按以前方式”做的 5 个流程固化成脚本和短清单：

1. `yyt-upload`：成片上传到分镜，原视频上传到脚本，再做绑定（走 YYT MCP + Ego 浏览器）
2. `backfill-splice`：把生成段回填并拼回原视频，保留全篇原声
3. `koc-face-swap`：KOC 换脸标准链路（含模糊策略：只模糊脸和产品，不要大面积模糊）
4. `depth-video`：深度视频（沿用已有模板）
5. `blur-face-product`：给人脸和产品打码

触发方式：你说“按以前的方式上传 YYT”，SessionStart 简报里已经列出了 recipe，Agent 直接执行 `harness recipe yyt-upload …`。

---

## 4. 瘦身方案

### 4.1 规则

- `AGENTS.md`：60.8 KB → **≤8 KB**。只保留五块：目标、三条红线（付费节点级授权、不删失败证据、不外泄凭据）、车道路由表、偏好表/经验库/recipe 的入口，以及交付口径；
- `CLAUDE.md` 改成一行指针，和知识库仓库的做法一致，不再逐字复制；
- runbook 按车道拆成三份，各自按需读取；
- 删除所有写死的具体数值（480p、VIP、image_gen 等），统一引用偏好表；
- `seedance2-prompt-skill/SKILL.md` 50.9 KB：只拆结构，入口留路由和硬约束，细节放进 references。**不改写提示词方法本身**（这是你的核心资产，改动前另行确认）。

### 4.2 流程：三条车道（intake 自动判定，判不准时只问一个问题）

| 车道 | 适用 | 人工触点 | 多智能体审查 |
|---|---|---|---|
| **A 快复刻/机械** | 换脸、打码、换产品、只改某一段、按 recipe 做 | 画布点生成 + 看成片 | 不派，只跑机器校验 |
| **B 忠实复刻/源片改写** | 需要原片事实分析、分段、控制方式 | 一次方案确认（分段 + 控制方式 + 资产清单）+ 画布 + 审片 | 付费提交前 1 路 |
| **C 原创 AI 剧情** | 新剧情、人物、镜头设计 | 剧本+分镜合并审一次 → 资产（按需）→ 画布 → 审片 | 剧本阶段 3 路，其余 1 路 |

预期效果：大多数实际任务走 A/B，子代理数量从平均 8.7 个降到 ≤2 个。

### 4.3 代码

- **下线** 20 个从未调用过的 CLI 入口（附录 A）。注意：“CLI 入口从没被调用”不等于“服务代码没用”，其中 `segment-summary`、`task-checkpoint` 等已被内部服务调用，**只摘掉 CLI 注册，保留服务**；
- **合并同类命令**：
  - `compile-seedance*` 7 个变体 → `compile --profile <seedance20|seedance25|source-mod|clips>`
  - `prepare-*-libtv-canvas` 7 个变体 → `canvas prepare --profile …`
  - `approve-*` 7 个 → `approve --kind …`
  - 观测类 9 个（ledger-status、portfolio、historical-replay、legacy-adapter、shadow-funnel、record/derive-execution-observation、trace-report 等）→ `report <kind>`，或者归档
- 新增 `help` 命令，从注册表自动生成（对应 373 次空转的 `--help`）；
- 把 30 份重复的路径校验 helper 合并为 1 份；
- 目标：119 条命令 → **约 45 条**。每一批删除前**先列出清单给你确认**（遵守你“清理前先列出来给我确认”的规则），被删的代码用 git tag 留档，可以恢复。

### 4.4 仓库卫生（Phase 0 就做，是其他一切的安全前提）

- 把当前 640 个改动整体做一次基线提交，打 tag `pre-v3-2026-09-28`；
- `npm test` 改为 `node --test tests/`，排除 `outputs/` 和 `tools/` 里的备份测试；修好 3 个真实失败的测试；
- `.gitignore` 补上 `outputs/ work/ workbench/ tmp/ .tmp-*`；6 个 worktree 列清单，由你决定去留。

---

## 5. 实施阶段与验收

| 阶段 | 内容 | 预估 | 验收（以可复算证据为准） |
|---|---|---|---|
| **P0 安全基线** | git 基线提交 + tag；修正测试发现范围与 3 个真实失败；记录第 6 节的基线指标；用无害脚本实测 Codex 的 SessionStart、UserPromptSubmit、PreToolUse、Stop 各自能否注入上下文或拦截 | 0.5 天 | `npm test` 全绿；钩子能力表附实测输出 |
| **P1 偏好单一真源** | `preferences.yaml` + `resolveDefaults()` 替换全部硬编码；`pref get/set`；清理 AGENTS.md 中冲突的条文；SessionStart 注入；PreToolUse 参数守卫 | 1 天 | 回放测试：新对话里只说“生成视频”，画布节点读回 **480p / Mini / 声音开**，10 次里 10 次正确；`enableSound=off` 被拦截 |
| **P2 闭环** | 建立 lessons 库；34 条 ERR 分诊迁移（附录 B）；改造每日复盘为分级落地；Stop 钩子；5 个 recipe | 1.5–2 天 | 台账中 ≥20 条进入 mechanized；每个 recipe 真实跑通一次 |
| **P3 瘦身** | AGENTS.md ≤8 KB、CLAUDE.md 改指针；三车道；命令合并与下线（分批确认）；helper 去重；runbook 拆分 | 2–3 天 | 常驻规则 ≤8 KB；命令 ≤50 条；全量测试通过；`workflow-regression` 通过 |
| **P4 观测校准** | 连续两周看周报：复发率、每条成片的 token 和用时、子代理数；退役失效的经验卡 | 持续 2 周 | 与第 6 节的基线对比 |

每个阶段单独提交、可以单独回滚。P1 做完，480p 这一类问题就应该消失，不必等后面的阶段。

---

## 6. 度量：基线与目标

| 指标 | 当前基线 | 目标 |
|---|---|---|
| 常驻规则体积（AGENTS.md） | 60.8 KB（Claude 另有一份 60.8 KB 副本） | ≤8 KB，且只有一份 |
| 同一默认值的真源数量 | 分辨率 ≥6 处、模型 16 处（代码 15 + 规则 1）、音频 ≥5 处 | 1 处 |
| 复盘台账关闭数 | 0 / 34 | 两周内 ≥20 条进入 mechanized |
| 偏好类错误复发（480p/音频/模型/生图路线） | 每周多次 | 0 |
| “说过/教过/按以前方式”类抱怨 | ≥17 条 / 12 个主对话（9 月） | 趋近 0 |
| 每个主对话的子代理数 | 8.7 | ≤2 |
| CLI 命令数 | 119（20 条零调用） | 约 45 |
| 测试 | 1365 项，失败 18 项 | 全绿 |
| 状态机停在 Gate 2 之前的项目 | 84 / 103 | 新项目按车道走到交付 |

口径说明：命令调用次数是在 838 个会话日志里按文本匹配统计的，包含回显，属于粗略上界；token 是累计值，含缓存重读。两者只用来比较相对量级。

---

## 7. 风险与不做的事

- **不动付费边界**：节点级“我已审阅，批准提交此节点”的授权规则保持原样，钩子只会让它更严；
- **不改历史项目**：103 个旧项目只读，新机制只作用于新任务和新对话；
- **不重写你的提示词方法**：seedance2-prompt-skill 只做结构拆分，不改内容；
- **风险：钩子语义和预期不一致**（例如 Codex 桌面版的 SessionStart 不注入 stdout）。P0 会先实测；如果不支持，退路是在 AGENTS.md 顶部放一行“先运行 `harness brief`”，同时依靠 PreToolUse 硬拦截兜底；
- **风险：自动合入改错**。只自动合入“全量测试通过、改动范围限于校验或偏好”的变更，每条都进每日报告，可以用 git 回滚；
- **不在本次范围**：354 GB 磁盘清理（其中 projects 174 GB、tools 25 GB）、Harness Studio UI、firstmate/OpenCodex 运维类 ERR（附录 B 中单独列出，留在全局复盘里）。

---

## 8. 需要你拍板的 4 件事

1. **全局默认值确认**：480p / Seedance 2.0 Mini / 生成音频永远开 / 图片走 LibTV / 禁用 Blender，这些是不是都作为全局默认？你在 9/15、9/21 的 TVC 类任务里要过 720p。要不要给“TVC 质感”类项目单独设一个 720p 的覆盖？
2. **自动回写授权**：偏好类和确定性类修复，是否允许不逐条批准、测试通过就自动合入（每日报告告知，git 可回滚）？这会修改你现有的“规则修改只能提案”规则。
3. **下线命令**：同意“先列清单给你确认，再用 git tag 留档后删除”的做法吗？还是只从 CLI 摘掉、代码继续保留？
4. **工具覆盖**：主力是 Codex，Claude Code 作为辅助，两边都接同一套钩子，对吗？还有没有其他工具（Kimi、WorkBuddy 等）也会在这个仓库里干活？

---

## 附录 A：CLI 使用统计（838 个会话，2026-08-23 至 09-28）

**0 次调用（20 条）**：approve-gpt-fallback-generation、build-storyboard-panel-normalization-plans、compile-seedance20-standard15、compile-seedance25-standard30、compose-storyboard-contact-sheet、normalize-storyboard-panel、normalize-storyboard-panel-batch、prepare-external-audit-brief、prepare-seedance25-standard30-libtv-canvas、prepare-seedance25-video-edit-libtv-canvas、prepare-source-modification-libtv-canvas、reference-workflow、register-storyboard-panel、register-storyboard-panel-final-batch、register-storyboard-panel-raw-from-plan、repair-artifact-lineage、segment-context、segment-summary、task-checkpoint、verify-libtv-video-canvas

**≤15 次（14 条）**：approve/run/activate-third-party-prompt-audit（3–4）、compile-seedance-clips（3）、compile-seedance25-video-edit（3）、repair-legacy-source-fact-lineage（3）、trace-report（4）、shot-strategy（10）、legacy-evidence-adapter（11）、prepare-source-modification-libtv-batch（11）、shadow-funnel-projection（11）、prepare-natural-koc-mechanical-package（12）、prepare-seedance20-standard15-libtv-canvas（12）、derive-paid-generation（13）

**高频核心（保留，并围绕它们设计车道）**：submit-review、register-artifact、next、approve、intake-video、image-prompt-plan、compile-seedance、prepare-video-audit、koc-media-prepare、checkpoint-approve、auto-lock-artifact、story-plan、director-interview、asset-visual-audit、creative-brief、init

**被调用但并不存在的命令**：help/--help（373）、prepare-image-request（20）、project-assets（18）、execute-image-request（14）、review（12）、show-artifact（6）、record-image-result（6）、auto-lock（6）

## 附录 B：34 条 ERR 初步分诊（P2 时逐条复核）

| 修法 | ERR |
|---|---|
| ① 偏好表 | 005 Blender、010 生图平台、018 音频、004/006 Skill 版本（改为单一路径 + 读取时校验 SHA） |
| ② 代码/钩子 | 013/030 凭据、020 干净克隆、027 参考时长、029 付费回执、031 配置 schema |
| ③ recipe | 007 交付实物，以及 YYT 上传、回填拼接 |
| ④ 经验卡 | 001 需求前提、002 视觉保真、008 批判性、012 目标收敛、015 音频验收口径、016 研究覆盖、017 身份绑定、026 候选图完整性、028 审核意图继承 |
| ⑤ 流程删减 | 003 流程过重、009 审查错位、021/022 Studio |
| 非 harness（留在全局复盘） | 011、014、019、023、024、025、032、033、034 |

## 附录 C：证据位置

- 规则冲突：`AGENTS.md:129,324,325,328,330,342`；`src/domain/video-model-profile.js:1-40`；`src/config/defaults.js`；`src/commands/compile-seedance.js:273-292`
- 复盘台账：`~/Documents/Codex/error-review/ledger/error-ledger.jsonl`；提案：`~/Documents/Codex/error-review/proposals/`
- 用户原话：`~/.codex/sessions/2026/09/{04,05,07,09,14,15,21}/`（按时间戳检索）
- 钩子先例：`/Users/wangfan/firstmate/.codex/hooks.json`
- 自检：`node src/cli.js audit-harness`（只读）；测试：`npm test`（1365 项，失败 18 项，耗时 21 秒）
