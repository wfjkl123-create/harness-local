---
name: no-post-audio-replacement
description: Never backfill/replace/add audio in post; all sound must come from the video generation itself
metadata:
  node_type: memory
  type: feedback
  originSessionId: 00f45713-bcb8-44bc-97f5-b12627158fd8
  modified: 2026-11-12T06:24:11.486Z
---

禁止“原声回填”或任何后期加声音、换音轨、补声音的做法。声音统一在生成视频时完成（生成时开声音，可把原声作为参考音频绑定进生成节点），交付成片直接用生成出来的声音。

适用范围：所有视频制作（不限项目、不限复刻/原创）。用户原话：“以后无论是怎样的视频，只要是我们做视频的……都禁止‘换回原声’这种操作。直接全部在生成视频的时候把声音搞定，禁止在生成视频之后还要去考虑声音的问题”。

**Why:** 用户 2026-11-11 在普通内衣8-11三项替换项目（src08）中明确规定“以后都禁止使用原声回填……禁止后期添加任何声音”。此前项目卡写的“交付时整轨换回原声”被用户否定。

**How to apply:** 原片保声音的需求，用全能参考绑定原声音频作为生成输入；拼接整片只拼生成片段自带的声音，不替换、不混入、不叠加任何后期音频。项目卡里旧的“换回原声”做法视为作废。参考 [[seedance-25-default-source-edit]]。
