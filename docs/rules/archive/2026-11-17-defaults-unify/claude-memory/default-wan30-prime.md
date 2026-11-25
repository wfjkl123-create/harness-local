---
name: default-wan30-prime
description: "User 2026-11-14: default video model is Wan 3.0 Prime (modelKey wanx3.0-prime) from now on"
metadata:
  node_type: memory
  type: feedback
  originSessionId: ccdfeeba-e5dd-4517-932e-8dd9f6a7bb00
  modified: 2026-11-14T11:05:12.402Z
---

User 2026-11-14 (普通内衣13-17): “默认都用wan3.0prime”.

**Why:** user preference after comparing models; supersedes Wan 3.0 / Seedance Flash defaults for video nodes.

**How to apply:** create video nodes with `-s model=Wan 3.0 Prime` (modelKey wanx3.0-prime): mixed2video 1–20 refs (video ≤5, image ≤10, audio ≤5, audio-only allowed), 2–30 s, 480P/720P/1080P, enableSound, extendPrompt (set 0 to keep verbatim lines). Keep 480P unless asked. A model change voids any earlier node authorization — rebuild and re-show. Supersedes [[default-seedance-25-flash]] and [[wan30-simple-segments-720p]]; same depth+original-audio recipe as [[wan-depth-keeps-original-voice]] (not yet verified on Prime).
