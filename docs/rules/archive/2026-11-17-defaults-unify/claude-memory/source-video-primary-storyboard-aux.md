---
name: source-video-primary-storyboard-aux
description: A-type swaps - bind the original video cut as the primary reference; storyboard frames only as a supplement on complex segments; self-check anatomy before showing images
metadata:
  node_type: memory
  type: feedback
  originSessionId: 63ffc970-f438-4223-83e6-c503ba4af233
  modified: 2026-11-13T08:46:11.969Z
---

User 2026-11-13 (普通内衣13-17), after I sent effect boards with a 180° head twist (back-view body, face toward camera) that I had not caught: "最好的方式还是直接上传原视频，然后直接跟 AI 说改里面的背景、产品、人物" — simple segments: original video only; complex segments: original video primary, storyboard frames secondary. Prompts must not restate or reinterpret the actions differently from the source (conflicts cause action drift); describe only what to replace. "这种问题不应该出现，而且你应该自己先发现的".

**Why:** storyboard-only nodes let the image model invent poses; prompt-described actions can contradict the bound source.

**How to apply:** per segment bind source cut + original audio mp3 + person board + product + background (+2–3 key swapped frames when handheld product / back views / fast cuts). Keep action text minimal ("动作、镜头、剪切点、口型完全跟原片"). Before sending any generated image, check anatomy explicitly: head vs body direction on back/side views, hand/finger count, extra people, product on wrong layer. Moderation may block real-person source cuts — fall back to storyboard-only then, and say so. Supersedes the storyboard-first default in [[storyboard-keyframe-method]] for A-type jobs; relates to [[seedance-25-default-source-edit]].

2026-11-13 update: Seedance 2.5 Flash blocked the real-person source cut at pre-submit compliance (message mentions 角色库). User clarified: Seedance does support real-person video and no character-library registration is needed — it just moderates real people more strictly because it is the stronger model; Wan (open-source) is more lenient. Same cut passed on Wan 3.0 480P (src14 seg1). When Seedance blocks a source cut, offer Wan instead; do not tell the user registration is required.
