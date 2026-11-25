---
name: wan30-simple-segments-720p
description: User wants simple-action segments generated with Wan 3.0 (LibTV modelKey wanx3.0) at 720p; complex ones stay Seedance 2.5 Flash 480p
metadata:
  node_type: memory
  type: feedback
  originSessionId: 63ffc970-f438-4223-83e6-c503ba4af233
  modified: 2026-11-13T06:30:35.424Z
---

User 2026-11-12 (A-type swap of 普通内衣13–17): "一些简单的动作可以用wan3.0去做，跑720p".

**Why:** cheaper/faster for easy segments; Seedance reserved for hard ones (handheld product, touching cups, fast cuts, 1:1 action).

**How to apply:** per segment, classify simple (talking/gesturing, no product in hand, no fast cuts) → Wan 3.0 mixed2video, 720P, sound on, same keyframe + identity + product + original-audio mp3 bindings; else Seedance 2.5 Flash 480p ([[default-seedance-25-flash]]). Wan schema: mixed2video up to 5 video / 10 image / 5 audio, 2–30s, extendPrompt (smart rewrite) default on — may alter verbatim dialogue, so consider off. List which segments go to which model in the confirmation sheet; model change still voids authorization. Unclear whether this is a standing default beyond this batch — confirm on next project.
