---
name: libtv-audio-format-mp3-wav
description: LibTV/Seedance reference audio must be mp3 or wav; m4a/AAC-in-mp4 is rejected (CLI shows it as a misleading compliance failure)
metadata:
  node_type: memory
  type: feedback
  originSessionId: ea8565a7-32da-4196-992c-6c48c04bc43b
  modified: 2026-11-12T07:16:34.156Z
---

LibTV 参考音频只支持 mp3、wav。从原片导出的 m4a（mp4 容器的 AAC）不被支持：网页提示“音频格式不支持（mp4），仅支持 mp3、wav”，而 CLI `--run` 前置校验只报“素材未通过Seedance的合规检测…请前往角色库进行真人资产录入”，看起来像审核问题，其实是格式问题。

**Why:** 2026-11-11 普通内衣8-11 src09 v2 绑定 m4a 原声被拦，用户在网页看到真实原因后要求“牢牢记住，所有对话都需要”。

**How to apply:** 任何要上传到 LibTV 的音频（原声参考、配音参考等）一律先用 ffmpeg 转成 mp3 或 wav 再 `libtv upload`；遇到音频节点“未通过合规”先查格式。相关：[[no-post-audio-replacement]]、[[seedance-25-default-source-edit]]。
