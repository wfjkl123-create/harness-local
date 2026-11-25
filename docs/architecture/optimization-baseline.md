# Phase 0 兼容基线

- [KNOWN] 基线分支：`feat/ai-video-harness`。
- [KNOWN] 优化前验证：`npm run verify`，155 项测试通过、0 项失败。
- [FRAME] 旧项目状态不要求新增字段；`status` 与 `verify-delivery` 保持原语义。
- [FRAME] `quality_rubric`、`segment_contract`、`doctor`、`next` 和 `quality-review` 是增量能力。
- [FRAME] 旧项目可以继续用普通人工 `approve`；只有通过 `quality-review` 的视频才具备版本化 80 分证据。
- [FRAME] 评分模板只是可编辑起点，必须作为 `quality_rubric` 产物人工审核并锁定后才可使用。
- [FRAME] 任何付费 RunningHub 重试仍需单独人工批准；本阶段没有自动付费重试。
- [FRAME] `doctor` 和 `next` 只读，不修复、不删除、不提交、不付费。

从第一性原理出发
