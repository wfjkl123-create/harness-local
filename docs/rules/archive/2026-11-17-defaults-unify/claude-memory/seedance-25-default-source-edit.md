---
name: seedance-25-default-source-edit
description: "For source-video replacement jobs (swap person/product on an uploaded clip), default to Seedance 2.5 videoEdit2video, not 2.0 VIP"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 4dd50f84-bae7-4002-b750-86ae0d018cb8
  modified: 2026-11-12T02:01:08.309Z
---

The user said on 2026-11-10 in the 风扇换装 project: “用 2.5 吧，不要用 2.0 VIP 了。以后这种视频都默认使用 2.5” and “都默认在原视频上直接编辑修改，不要再去做各种图片”.

**Why:** 2.0 VIP mixed2video leaked the source creator's face and drifted between segments (红唇 UGC 口播, 2026-11-11 reviewer: “人物不太一致…穿戴会有点穿帮”). 2.5 videoEdit2video holds up to 30s per clip, so there are fewer seams.

**How to apply:** For source-modification product/person swaps, prepare Seedance 2.5, modeType videoEdit2video (1 video, ≤30s), 480p unless the user asks otherwise. Bind identity crops from the user's character sheet, not frames from earlier generated output. Paid submits still need per-node authorization. Related: [[libtv-video-hd-upscale]]
