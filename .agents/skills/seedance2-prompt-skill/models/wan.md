# 模型卡：Wan 3.0 Prime / Wan 3.0（LibTV）

只写和 SKILL.md 主写法不同的地方。模式、时长、清晰度以 Harness `docs/rules/quick-intake.md` 默认设置表和当次 `libtv model wanx3.0-prime` 读到的为准。

## 用在哪

- 原片三换、换产品颜色和语言、修声音短窗：可以用。
- **原创剧情不用 Wan 3.0 Prime**（用户 2026-12-06：“剧情都原创，不能用 Wan 3”）。原创剧情在 Seedance、MAGI-2 等之间选。

## 设置

- 平台默认 720P，按 Harness 默认要显式设清晰度。
- `extendPrompt`（官方扩写）默认开；台词要逐字保留时设 0，否则官方扩写会改你的正文。
- 没有 videoEdit2video；frames2video 只收 1 到 2 张图，不能带视频。

## 声音

- **修声音只用短窗**：5 到 8 秒的修复窗能保住原声，14 秒整段会被整段重配。修复窗按原片词间停顿切。
- 绑原声时提示词**删掉台词全文**，只写“音频 1 是唯一说话来源，逐字、不增不减不重复”；带台词全文时它会多说一句。

## 审核

被拦后先换 Wan 3.0（`wanx3.0`），其他输入不动；还被拦就改画面里的违规点（Harness `docs/rules/production-lessons.md` 第 26 条附近）。
