---
name: story-video-character-boards
description: Story videos always need a character board per main character (plus scene and product images) before building video nodes
metadata:
  node_type: memory
  type: feedback
  originSessionId: bc1ae5d4-bdb0-4cc8-b222-72a658438aab
  modified: 2026-11-12T07:32:24.848Z
---

剧情视频每个主要人物都必须先做人物板（三视图），再加背景图和道具/产品图，然后才搭视频节点。人物板固定四格：正脸大头、侧脸大头（上 1/3），无头正面全身、完整背面全身（下 2/3），即 knowledge/asset-prompt-templates.md 模板 B。人物有多种状态（如驼背/挺拔、换装）时每个状态都要有对应身体图。

**Why:** 2026-11-11 矫姿内衣项目里我只给了单张侧身照就搭了视频节点，用户强烈纠正："如果只有侧面拍的一半脸，视频模型怎么知道另一半脸长什么样"，并说以前都做过。

**How to apply:** 剧情/复刻类项目出人物图时，不要只做单张定妆照；直接按四格人物板做。为避免模型多出格子，先分别生成四张单图，再用 `compose-character-board` 拼板。参见 [[seedance-25-default-source-edit]]。
