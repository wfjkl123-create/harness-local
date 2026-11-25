---
name: libtv-depth-capture-web-permission
description: "User permits Claude to click LibTV web canvas \"深度动作捕捉\" (depth motion capture) to generate depth videos, in all projects"
metadata:
  node_type: memory
  type: feedback
  originSessionId: ccdfeeba-e5dd-4517-932e-8dd9f6a7bb00
  modified: 2026-11-14T09:34:22.852Z
---

User 2026-11-14: “对于深度视频，我以后所有项目都允许你点击生成”. Depth videos should be made on LibTV, not with the local tools/depth-onnx script (“你之后都走libtv去做深度视频”; user stopped the local job).

**Why:** the official CLI has no depth generator (only default and enhance generatorTypes, generatorType not changeable via CLI); the feature is the "深度动作捕捉" button on a video node's toolbar in the web canvas. CLAUDE.md otherwise forbids browser operation of LibTV — this is a user-granted, scoped exception.

**How to apply:** only for the "深度动作捕捉" button on a source-clip video node, via the built-in browser (user is signed in there). Everything else on LibTV (video/image generation nodes, submits) still goes through the official CLI with per-node authorization. After the depth node appears, read it back with the CLI, check it (motion, frames, flicker), then bind. Related: [[wan-depth-keeps-original-voice]].
