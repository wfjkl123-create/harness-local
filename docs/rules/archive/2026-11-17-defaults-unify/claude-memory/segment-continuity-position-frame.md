---
name: segment-continuity-position-frame
description: "Multi-segment videos must pass the previous segment's positions to the next via a frame grab or a drawn blocking image"
metadata:
  node_type: memory
  type: feedback
  originSessionId: bc1ae5d4-bdb0-4cc8-b222-72a658438aab
  modified: 2026-11-12T08:47:13.137Z
---

分段生成的视频，下一段必须拿到上一段的站位和环境信息。两种给法：①从上一段成片截一帧框住所有人物的画面，绑定到下一段，说明它只管站位/空间、不取构图；②单独画一张站位关系图。还要把上一段实际出来的手持物、哪只手拿什么、场景实际布局写回下一段提示词（以成片为准，不以原设想为准）。

**Why:** 2026-11-12 用户指出："因为你的视频是分段做的，所以上一个视频的站位和环境信息，下一个视频是没有的。" 例：段1里女主是左手拎包，我原写的是挎在臂弯。

**How to apply:** 顺序生成；每段出片后先截站位帧和末帧，上传绑定到下一段并修提示词，再让用户点下一段。相关：[[story-video-character-boards]]、[[video-prompt-skill-routing-and-review]]。
