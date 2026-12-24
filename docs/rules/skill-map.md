# Skill 分工表：做什么事用哪个

来源：用户 2026-11-17：“合并相近的 skill，写清各自什么时候用”。本表只管**选哪个 Skill**；默认值看 [一页需求表“默认设置”](quick-intake.md)，立项怎么问看 [导演式立项](director-intake.md)，付费授权不因选了哪个 Skill 而变化。各 Skill 的做法背后共用一套原理，见 [和视频模型沟通的底层原理](../../knowledge/model-communication-principles.md)。

## 1. 按要做的事选

| 要做的事 | 用这个 | 不要用（它管别的） |
|---|---|---|
| 新视频开工、立项、问需求 | Harness 规则：[一页需求表](quick-intake.md) + [导演式立项](director-intake.md)；建项目用 `node src/cli.js intake-video` | `short-video-ad-asset-setup` 只在 Harness 仓库外建项目；在仓库里只借它的资产规划细节 |
| 写、改、诊断**任何视频提示词**（剧情、带货、对白、多镜头、原片改特效/换环境） | `seedance2-prompt`（唯一正文作者；模型按默认设置，名字带 Seedance 是历史原因） | — |
| 定机位、景别、焦段、运镜，排镜头顺序、切点、轴线 | `cinematography`（已含原 `shot-sequencing`） | 它不写提示词正文，结果交给 `seedance2-prompt` |
| TVC、品牌广告、产品广告片的创意、导演执行单、九宫格 | `seedance-tvc-director`（已含原 `tvc-director`） | 普通带货口播、剧情短视频用 `seedance2-prompt` |
| A 类原片三换 | [A 类配方](recipe-a-keyframe-swap.md)，第一步 `recipe-a plan`；提示词仍走 `seedance2-prompt` | `seedance2-prompt` 的 `genres/footage-rewrite.md`（原 ref 53，视频转视频改特效）只在走编辑路线时用，A 类不读 |
| KOC 口播复刻 | 仓库 skill `koc-remake-orchestrator` | — |
| 写图片、资产图提示词（人物板、场景、道具、站位图） | `harness-image-prompt` 入口（[tools/prompt-skill-bundle/harness-image-prompt](../../tools/prompt-skill-bundle/harness-image-prompt/SKILL.md)）+ [P13 图片合同](production/P13.md)；风格模板从 `gpt-image-2-style-library` 取 | `gpt-image-2-style-library` 单独用时不带 Harness 的资产合同 |
| 人物图、产品图（默认），或任何图有塑料感、蜡感、像渲染图；空场景 | 仍从 `harness-image-prompt` 入口进，按其中的[分层真实感](../../knowledge/image-methods/realism-pipeline/README.md)做（空场景用七段式）。原 Higgsfield 两份 Skill 只作档案，不安装 | 原 Skill 绑定 Higgsfield 平台，并且要求步骤之间不停、直接出 4K |
| 电商详情页整套 | `ecommerce-detail-page-generator` | — |
| 审已生成的视频、“这版哪里要改”、按反馈重做、列最终提示词和资产 | 仓库 skill `libtv-review-and-rewrite`（已含原 `ai-video-qa-rework-brief`） | 它不写正文，重写交给 `seedance2-prompt` |
| 跨项目复盘、整理错误和有效做法、验证候选方法 | `harness-feedback-loop` | 单条视频返工用 `libtv-review-and-rewrite` |
| 看外部教程、别人开源的 Skill，判断值不值得借鉴 | `ai-filmmaking-tutorial-analysis` | 整本书或长内容蒸馏成 Skill 用 `cangjie-skill`；拆博主账号用 `blogger-distiller` |
| 操作 LibTV（画布、节点、上传、下载、提交） | `libtv-cli`（只走官方 CLI） | — |
| 千川素材方向、竞品研究 | `qianchuan-material-research`；要发到飞书群用 `chanmama-feishu-material-publisher` | — |
| 写、改、评估 Skill 本身 | `writing-for-agents`（写法）、`darwin-skill`（打分迭代） | — |

## 2. 2026-11-17 合并与删除

| 原 Skill | 去向 | 理由 |
|---|---|---|
| `seedance-2.0-main`（seedance-20 v6.7） | 删除。全文早已原样存在 `seedance2-prompt/references/seedance20-v67/`，由 ref 27 路由 | 独立副本是第二个提示词入口；主 Skill 自带的整合自检把它判为“竞争入口”而失败 |
| `seedance-footage-vfx` | 并入 `seedance2-prompt` `genres/footage-rewrite.md`（原 ref 53，原文保留） | 描述写“用户附视频要 Seedance 提示词”，A 类原片三换也会命中，容易选错路线 |
| `shot-sequencing` | 并入 `cinematography` 第二部分 | 同一来源的两半：一个定单镜，一个定怎么接 |
| `ai-video-qa-rework-brief` | 并入 `libtv-review-and-rewrite` 的 `references/feedback-to-rework-brief.md`（原文保留） | 两者都是“看成片 → 问题 → 原因 → 修法 → 新提示词”；原文自己就写“在 Harness 先按 libtv-review-and-rewrite” |
| `tvc-director` | 并入 `seedance-tvc-director`（2026-11-17 早些时候） | 同题 |
| `happywan-pe`（HappyWan 官方，2026-12-07 接入） | 原文存 `seedance2-prompt/references/external-skills/happywan-pe/SOURCE.md`，由 `models/happywan.md`（原 ref 54）路由；模型是 HappyWan 时自动读，不用输入 `/happywan-pe` | 单独安装会成为第二个提示词入口；官方写法覆盖我们的通用格式，Harness 底线和提交包不变；更新方法见 ref 54 §6；官方《模型使用指南》精读存同目录 `官方使用指南精读.md` |
| `happywan-clay-render`（HappyWan 官方白模预演，2026-12-07 接入） | 原文存 `seedance2-prompt/references/external-skills/happywan-clay-render/SOURCE.md`，由 `models/happywan.md`（原 ref 54）§5 路由 | 只在要做白模、或运镜和站位用文字和图控不住时用；它出白模视频，提示词仍由 `seedance2-prompt` 写 |
| `sd25-pe`（Seedance 2.5 官方，2026-12-16 接入） | 原文存 `seedance2-prompt/references/external-skills/sd25-pe/SOURCE.md`，由 `models/seedance-2.5.md` 路由；模型是 Seedance 2.5 时自动读卡，编辑、延长、关键帧、宫格、白模时通读原文 | 单独安装会成为第二个提示词入口，且原文要求每个会话自动联网更新自己；改为手动更新，方法见该模型卡 |

备份：`~/skill-backups/2026-11-17-merge-similar/`（本次）、`~/skill-backups/2026-11-17-tvc-director-merge/`。`libtv-review-and-rewrite` 原在仓库 `.agents/skills/`，Claude 看不到；现已在 `~/.claude/skills/` 建链接。

## 3. 不自动调用（要用时点名）

- arkcli 系列（火山方舟 CLI）、Higgsfield 系列：只在用户点名时用，见 2026-11-17 决定。
- `grill-me`、`grill-with-docs`：本来就是 `grilling` 的别名，保留不动。

## 4. 维护

新装或新写一个 Skill 前，先查本表有没有同职责的；有就并进去，把原文放进对方的 `references/`，在本表第 2 节记一行。每个 Skill 的描述里写清“不用于……（用 X）”，本表第 1 节同步改。
