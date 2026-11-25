---
name: consistency-over-everything-chain-frames
description: "Multi-segment videos - consistency beats 1:1 motion; chain segments by using the previous segment's actual last frame as the next segment's first frame; one method/model per video"
metadata:
  node_type: memory
  type: feedback
  originSessionId: ccdfeeba-e5dd-4517-932e-8dd9f6a7bb00
  modified: 2026-11-16T01:34:13.726Z
---

User 2026-11-15 after seeing 普通内衣13-17 previews with mixed person/background: "整个视频的一致性大于一切". Tolerable: actions not 1:1. NOT tolerable: (1) hair, background or face changing; (2) jumps/skipped frames inside a shot; (3) visible mismatch or jolt between segments.

**Why:** I generated segments independently and mixed methods/models per video (Wan+source, Seedance storyboard, Wan storyboard, depth), so faces, hair, rooms and lighting changed between segments; the user has flagged this repeatedly.

**How to apply:** build each video as a chain: segment 1 anchors identity/background/light; every next segment binds the previous segment's ACCEPTED output's exact last frame as its first frame (接龙), generated strictly in order, never in parallel. One method and one model for all segments of a video (current default Wan 3.0 Prime + depth + original audio, see [[default-wan30-prime]], [[wan-depth-keeps-original-voice]]); never mix in a segment made another way. Before showing, check every seam (last frame vs next first frame side by side) and scan each segment for hair/face/background drift and frame jumps; reject and redo rather than deliver. Hard cuts in the original still get the previous last frame as identity/room anchor. Supersedes ad-hoc per-segment fixes; related [[segment-continuity-position-frame]].
