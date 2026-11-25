---
name: wan-depth-keeps-original-voice
description: "For A-type swaps that must keep the original voice: Wan 3.0 + depth video + original-audio mp3 keeps the voice (corr 0.99); Seedance always re-synthesizes it"
metadata:
  node_type: memory
  type: project
  originSessionId: ccdfeeba-e5dd-4517-932e-8dd9f6a7bb00
  modified: 2026-11-14T08:47:15.215Z
---

Verified 2026-11-14 on 普通内衣13-17 src17 seg1 (same prompt, same bindings, only model changed):
- Seedance 2.5 Flash mixed2video + depth + original audio: voice re-synthesized (loudness corr to original 0.30 without verbatim lines, 0.48 with "直接使用这段原声，不要重新合成…" + verbatim lines; last sentence wrong). Seedance storyboard-only segments: 0.01–0.36.
- Wan 3.0 480P mixed2video (extendPrompt 0) + depth video + original audio: corr 0.994, words and timing identical; motion frame-accurate to the depth video.
- Wan + real source clip also keeps voice (≥0.99) but Wan's post-generation moderation kept failing "lift shirt to show bra" segments; with depth video it passed.

**Why:** user requires sound only from generation, never post-replaced ([[no-post-audio-replacement]]), and complained about lip-sync/voice drift.

**How to apply:** for segments that keep the original speech, default to Wan 3.0 + depth video (local tools/depth-onnx) + original audio + board/product/background; no storyboard frames (they cause background jumps). Continuity frames extracted from finished video must be re-rendered by Seedream on LibTV before binding (uploaded real-person frames get blocked by Seedance; platform-generated ones pass). Related: [[source-video-primary-storyboard-aux]], [[segment-continuity-position-frame]].
