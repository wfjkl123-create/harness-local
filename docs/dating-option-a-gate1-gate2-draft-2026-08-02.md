# dating-final 方案 A：Gate 1 已锁定、Gate 2 待审核

日期：2026-08-02

## 用户决定

用户在当前 Codex 任务中明确选择：“OK、推進方案A”。

该决定批准：

- 保持原来 11 秒故事、人物关系和卧室收束；
- 淘汰 15 秒单条、四硬切、三场景的一次生成路线；
- 使用 4 条单场景因果表演覆盖，加 1 条本地确定性产品镜头；
- 先完成免费 Gate 1 / Gate 2 规划与验证。

该决定不批准任何图片或视频生成。

## Gate 1

- creative brief：`creative-brief-final-v2-option-a`
- 状态：locked
- 人工审核：`review-af8d1a04-cbb4-424b-a27d-38f2825ec49a`
- 最终时长：11 秒
- 执行结构：mixed；4 条 AI 人物覆盖 + 1 条本地产品镜头

## Gate 2

- story plan：`story-plan-final-v5-option-a`
- 状态：awaiting_review
- SHA-256：`926ed004c0c0a3de739c057ec92021c7c5c2fd58f5955169f79e40655b098929`
- Schema：PASS
- 导演意图：PASS
- 生成可执行性：PASS，0 blocker
- 人工 Gate 2：尚未批准

五个最终剪辑单元：

1. 见面到发现：生成 5 秒，剪取 4.354 秒；
2. 拒绝与伙伴反馈：生成 4 秒，剪取 1.799 秒；
3. 产品证据：本地确定性运动 1.15 秒；
4. 挽臂同行：生成 4 秒，剪取 1.567 秒；
5. 卧室双方主动收束：生成 4 秒，剪取 2.13 秒。

## 本轮修复的 Harness 缺陷

1. readiness 现在优先处理重新打开的 Gate 1 / Gate 2；旧提示词不能再把项目错误路由到 generation preflight。
2. creative-brief 和 story-plan 服务会先把项目根解析为绝对路径，避免相对根造成项目内重复目录。
3. 新增相对根事务写入回归测试。

第一次相对路径试运行产生的重复目录和事务记录已移动到可恢复隔离目录：

`/Users/wangfan/Documents/Codex/2026-08-02/mp4-youtube-0-1-idea-1/work/recovery/dating-option-a-relative-root-20260802`

正式项目状态在误写时未被改变。

## 验证与边界

- 全量测试：466/466 PASS；
- 当前项目阶段：`story_plan_review`；
- 未登记视频：0；
- Gate 2 尚未锁定；
- 没有图片或视频生成；
- 没有付费调用。

项目状态回退标签：

- 方案 A 前：`backup/dating-final-project-state-before-option-a-gates-20260802`
- Gate 2 草案后：`snapshot/dating-final-project-state-option-a-gate2-draft-20260802`
