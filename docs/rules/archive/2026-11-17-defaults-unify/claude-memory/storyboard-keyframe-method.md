---
name: storyboard-keyframe-method
description: "User's \"分镜法\" = extract key frames from the source video, swap person/product/background on each frame, then generate video from those frames — NOT a drawn storyboard grid"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 00f45713-bcb8-44bc-97f5-b12627158fd8
  modified: 2026-11-12T08:14:40.965Z
---

用户说的“分镜法”：把原视频按帧截出关键帧（不必每帧，例如 15 秒取约每秒一帧，或只取约 9 张关键帧：镜头开头和中间的关键动作），对每张关键帧做换产品、换背景、换人物的图片编辑，再用这些做好的“分镜”图去生成视频。

**Why:** 2026-11-12 src08 第2段原片/深度视频连续被 Seedance 真人合规拦下，用户要求“单独这个片段走分镜法”；我误做成画一张 12 格素描故事板，用户纠正“分镜法，不是故事板”，并说“把这个记住好了”。

**How to apply:** 听到“分镜法”时：从原片截关键帧 → 每帧图片编辑替换三项（人物/背景/产品，身份用用户给的人物图）→ 用编辑后的关键帧作为视频生成的图片参考（全能参考），提示词按帧序和时间写动作；声音仍在生成时完成（[[no-post-audio-replacement]]）。不要画素描故事板替代。

2026-11-13：A 类（原片三换）默认走分镜法，已有固定命令：`node src/cli.js recipe-a plan --project <项目> --source <原片> --id <id>`（切段、关键帧、原声 mp3、提示词骨架、验收卡，免费）和 `recipe-a board`（效果图板，用户点头后才生成视频）。做法见 `docs/rules/recipe-a-keyframe-swap.md`；试用中，记录首次通过率。相关：[[quick-intake-job-types]]。
