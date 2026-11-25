---
name: quick-intake-job-types
description: Video jobs start by classifying A/B/C/D and using the one-page intake + confirmation sheet; defaults are not re-asked
metadata:
  node_type: memory
  type: feedback
  originSessionId: fc1f1395-12e0-4e41-975f-ffebe830b38c
  modified: 2026-11-13T03:05:35.270Z
---

开工先判断是哪一类活：A 原片三换（只换人物/背景/产品，动作声音不变）、B 模仿剧情、C 模板卡点、D 全新原创。A/B/C 由助手填 `templates/quick-intake.md` 一页表，首条回复给“确认单”（我的理解、怎么做、搭配、查到的、规模、风险），不给一串问题；D 才用 40 项完整表。默认设置见 `docs/rules/quick-intake.md`，不再问。

**Why:** 2026-11-13 一周复盘（`docs/research/retro-2026-11-13-一周深度复盘.md`）：约 10 条片里 7 条是原片三换，但每个对话都当全新创作做；用户同一句“就这么简单，是吧？……直接在原视频上改就行了呀”在三个对话各说一遍。用户回复 “Adopt them”。用户自认小白，要大白话。

**How to apply:** 用户丢素材和文字就开工，助手自己查片长/切点/台词/字幕；开工先拆原片；交片前自己并排对比原片；不会的方法先搜已有项目（[[storyboard-keyframe-method]]、[[story-video-character-boards]]、[[no-post-audio-replacement]]）。每次汇报带节点名、进度；确认内容直接在对话里展示（[[show-canvas-in-chat]]）。同日用户回复 “Change both”，两处底线已改：①看完全部节点（完整提示词、绑定、指纹、体检结果）后，用户可一句话授权整条片，每节点仍只提交 1 次，按顺序提交、每段先检查、不合格就停，重做和超分另行授权（`docs/rules/batch-authorization.md`）；②用户上传自有原片并要求换人物/产品/背景时默认在原片上改，不再问“事实权威还是灵感”，B 类模仿剧情的参考片仍只作分析（`docs/rules/quick-intake.md`）。提交前跑 `libtv-preflight`，超分前跑 `upscale-gate`（`docs/rules/preflight-and-upscale-gate.md`）。默认模型见 [[default-seedance-25-flash]]。
