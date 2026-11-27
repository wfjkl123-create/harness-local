# 视频复刻知识库（Replication Library）

这是一套从 32 篇外部教学素材蒸馏出来的**备选库**：流程骨架、可复用提示词模板、避坑解法。用途是——当你丢来一条参考视频或一张图，AI 能从这里取用对应模板去**倒推提示词、走复刻流程、给真人感建议**；当踩到坑时，把解法提炼进 harness 的 `rules` 系统。

核心取舍原则（取其精华去其糟粕）：

- **只留**：可执行步骤、结构化模板、失败解法、镜头语言方法。
- **一律删**：营销引流（关注 X/Telegram、试读值 1000 元）、工具跳转广告（flowpix/各家官网链接）、重复内容、与视频生成无关的元工程。

## 目录结构

| 子目录 | 装什么 | 什么时候用 |
|---|---|---|
| `workflows/` | 从0到1 / 复刻全流程 SOP，以及分镜图、深度视频、原视频三种控制方式的组合路由 | 拿到一条参考视频时先定控制方式，再按对应 SOP 走 |
| `prompt-templates/` | 镜头语言与提示词技巧（打光、镜头角度、空间站位、故事板、俯视调度图、画线稿、打斗、统一调色、提示词优化三法则） | 写某一维度提示词时按需取模板 |
| `performance/` | 真人感 / 表演（活人感三法则、NPC重塑、有事可做、动作链、短剧活起来、声音控制） | 人物僵硬、像 NPC、一开口就假时 |
| `continuity/` | 可控性与衔接（场景不穿帮4法、首尾帧替代衔接、越轴正反打） | 多镜头/多段/对话戏，画面跳戏时 |
| `image-assets/` | 图片与资产提示词（资产体系、四视图模板、Image2.0 去斑去油腻） | 生成人物/场景/道具资产、图片质量翻车时 |
| `copywriting/` | 痛点文案（戳痛点 SOP、痛点挖掘模型） | 收腹裤带货脚本要戳卖点/痛点时（不进视频生成流程） |

## 每张卡片的固定结构

每篇素材蒸馏成一张卡，统一含：来源、适用场景、核心方法（精华）、可复用模板（占位符 `{}`）、用途标签、避坑点、什么时候不该用。

## 与 harness 的衔接

- 倒推能力入口见 [reverse-and-diagnose.md](./reverse-and-diagnose.md) 与 [SKILL.md](./SKILL.md)。
- 复刻控制方式先按 [workflows/09-remake-control-router.md](./workflows/09-remake-control-router.md) 路由；选中分镜图或深度视频时，调用 [prompt-templates/09-reverse-storyboard-engineer.md](./prompt-templates/09-reverse-storyboard-engineer.md)。
- 选中原视频编辑时，可按 [workflows/10-source-video-edit-method.md](./workflows/10-source-video-edit-method.md) 选用目标帧、改法模板和成片自检（候选方法，来源 scenario-alter）；整段帧锁改写、新机位、两步换人与生成前置补充见 [workflows/13-frame-lock-rewrite-and-preproduction.md](./workflows/13-frame-lock-rewrite-and-preproduction.md)（候选方法，来源 Higgsfield 博主 10 篇教程）。
- 剧情带货短片的资产编号、去掉抽象词、段间衔接（截图站位、去人留景）、台词密度、参考图状态压过文字等制作补充，以及人物一致性补充（2026-11-17 候选方法，来源刺猬星球 16 篇）：见 [workflows/14-super-i-ad-shorts-2026-11.md](./workflows/14-super-i-ad-shorts-2026-11.md)。
- 一个镜头要几级控制、视频提示词写法要点、用词风险清单、资产检查清单、原创编排的颜色块轻量粗模（2026-11-25 候选方法，来源 Higgsfield《Passport Rush》博客与三个讲解视频；2026-11-26 并入 HILLS 眼镜广告与刺猬星球 15 篇的写法，资产、人物与台词部分见 14 号卡第八部分）：见 [workflows/15-control-ladder-passport-rush.md](./workflows/15-control-ladder-passport-rush.md)。
- 倒推结果先作为源事实底稿与逆向编译合同；对接新人物、商品和场景权威资产并通过编译审核后，才形成 harness 的 `shot_narration` / `seedance_prompt`。
- 反复出现的避坑解法沉淀为 `rules` 的 candidate 规则，见 [harness-rules-candidates.md](./harness-rules-candidates.md)。
- 台词符号与标点语气、情境驱动表演、电影术语、同轴正反打、一镜到底、动作小抄、拉片反推与重生成对照（2026-10-28 候选方法）：先读 [directing-methods.md](./directing-methods.md)，按其中“模型缺什么信息”路由到对应卡片。

## 覆盖清单与排除说明

见 [COVERAGE.md](./COVERAGE.md)：32 篇纳入项逐一对应卡片，9 篇排除项列明理由。

> 固定边界提醒：本库服务竖屏 9:16、单段 ≤15 秒的 Seedance 生产（用户点名或参考片本身是长镜头时，按 [workflows/11](./workflows/11-one-take-long-shot.md) 作为明确例外）；一致性靠**参考绑定**而非在提示词里反复描述外观；提示词**只写动**，外观交给参考图。
