---
name: libtv-video-hd-upscale
description: "LibTV upscaling is `libtv video hd` (not in model list or skill docs); it submits immediately and is paid"
metadata:
  node_type: memory
  type: reference
  originSessionId: 4dd50f84-bae7-4002-b750-86ae0d018cb8
  modified: 2026-11-12T02:01:11.582Z
---

LibTV video upscaling is `libtv video hd -n <videoNode> --model <name>`. `libtv video hd list` shows Topazlabs (default) and HuoShan-画质增强. The command creates an enhance node and submits right away, so there is no prepare-then-review step: get the user's authorization before running it. Output keeps audio. HuoShan scales by the source aspect ratio (496×864 → 1080×1880). The user chose HuoShan on 2026-11-11 for that day's finished videos. Related: [[seedance-25-default-source-edit]]
