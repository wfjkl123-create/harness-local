---
name: default-seedance-25-flash
description: "User wants all video generation to default to Seedance 2.5 Flash (LibTV modelName \"Seedance 2.5 Flash\", key star-video2.5-flash)"
metadata:
  node_type: memory
  type: feedback
  originSessionId: ea42a6f2-90ea-4515-a05f-c465132d686b
  modified: 2026-11-12T11:35:33.096Z
---

用户 2026-11-12 原话：“全都默认使用flash”（在返工节点授权后、提交前提出）。视频生成默认用 LibTV 的「Seedance 2.5 Flash」（modelKey star-video2.5-flash），不再默认用 Seedance 2.5 标准版。Flash 支持 videoEdit2video（1 视频 + ≤10 图）、mixed2video 等，分辨率 480p/720p，默认 720p，所以仍要显式设 480p。

**Why:** 用户明确指定，取代 [[seedance-25-default-source-edit]] 里的标准版默认（模式选择 videoEdit2video 仍然适用）。

**How to apply:** 新建视频节点 `-s "model=Seedance 2.5 Flash"`；换模型会改变指纹，已取得的授权随之失效，必须重新展示生成包、重新授权。图片没有 Seedream flash 版，图片模型不受这条影响，除非用户另说。
