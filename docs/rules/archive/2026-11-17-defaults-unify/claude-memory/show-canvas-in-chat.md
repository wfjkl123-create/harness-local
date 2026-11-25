---
name: show-canvas-in-chat
description: Show bound media, full prompt and all parameters inline in chat exactly as on the canvas; no canvas links unless moderation error or result not retrievable
metadata:
  type: feedback
---

要用户确认或授权时，把画布节点的内容原样摆在对话里：每张绑定的图直接显示、视频音频给可播放文件、每个素材标上提示词里 @ 的节点名和它管什么；完整提示词原文；模型、模式、时长、画幅、分辨率、声音、次数、节点名、指纹、体检结果。成片、效果图板、对比视频也直接发进对话。不主动发画布链接。

**Why:** 用户 2026-11-13：“画布里是什么样子，你在这个对话里就呈现成什么样子……画布链接只有在审核报错的时候才需要我去看”。本周用户约 40 句话在追问“链接发我 / 节点 id”，还要自己去画布核对。

**How to apply:** 只在两种情况给画布链接并说明看什么：审核或合规报错；生成成功但结果没写回、CLI 取不到，需要用户打开画布同步。用户主动要链接时照给。规则在 `docs/rules/quick-intake.md` 的“对话里照画布原样展示”。相关：[[quick-intake-job-types]]。
