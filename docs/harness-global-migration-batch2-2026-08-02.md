# Harness 全局迁移第二批结果

日期：2026-08-02

## 结果

第二批将候选清单转成可追溯的项目状态，没有删除视频，也没有触发任何图片、视频或外部模型付费调用。

| 项目 | 处理结果 | Readiness |
|---|---|---|
| `white-mens-underwear-remake-001` | rebuild-v5 镜头叙述明确替代 rebuild-v2；仅修复 lineage 元数据 | PASS |
| `french-mesh-underwear-remake-001` | 3 个最佳现有候选登记为 `rework`；14 个历史候选保留为非 canonical 证据 | PASS |
| `dating-wedgie-mens-underwear-ad-001` | 10 个旧路线视频归档；项目正式标为 `archived`，不再产生下一步生成动作 | PASS |
| `dating-wedgie-mens-underwear-ad-final-001` | 5 个旧多段视频归档；阶段校正为 `generation_preflight` | BLOCKED：旧 6 段 story plan 不可执行，且与当前 single-clip 路线未正式交接 |
| `709-spoken-remake-001` | 3 段当前视频和 1 条拼接成片登记为 `rework`；10 个实验版本归档 | PASS |
| `summer-709-shapewear-remake-001` | 2 段视频和 1 条拼接成片登记为 `awaiting_review`；旧 v7 归档 | PASS |

第一批已完成的项目保持不变：

- `709-price-tag-pseudoscience-ad-001`：PASS，重复视频已按 SHA 绑定为 duplicate；
- `xingzhiliang-remake-001`：WARN，仅剩历史产物数量过多提示，0 个未登记视频。

## 新增的全局能力

- checksum 绑定的 `rejected_evidence`、`archive_only`、`duplicate` 可以被 readiness 正确识别；文件字节变化后旧决定立即失效；
- 新增 `archived` 项目阶段：明确退役的旧项目不会再被错误路由回生成前，也不会出现在下一步待办中；
- 同一项目的历史文件仍全部保留，`archived` 只改变路由，不删除证据；
- `PASS` 仅表示状态、校验和和路由一致，不等于视频创意或商业质量通过。

## Git 回退证据

系统代码继续保存在独立分支 `codex/harness-global-optimization-full-20260802`。

以下未被仓库常规跟踪的项目状态文件，使用 Git blob 标签分别保存修改前后完整内容：

- `backup/white-project-state-before-lineage-fix-20260802` → `snapshot/white-project-state-after-lineage-fix-20260802`
- `backup/dating-old-project-state-before-archive-20260802` → `snapshot/dating-old-project-state-archived-20260802`
- `backup/dating-final-project-state-before-readiness-reconcile-20260802` → `snapshot/dating-final-project-state-after-readiness-reconcile-20260802`
- `backup/709-spoken-project-state-before-video-registration-20260802` → `snapshot/709-spoken-project-state-after-video-registration-20260802`
- `backup/summer-709-project-state-before-video-registration-20260802` → `snapshot/summer-709-project-state-after-video-registration-20260802`
- `backup/french-mesh-project-state-before-candidate-registration-20260802` → `snapshot/french-mesh-project-state-after-candidate-registration-20260802`

## 验证

- 全量测试：464/464 PASS；
- 所有登记为 canonical 当前证据的视频都重新读取了实际 SHA-256，并与项目状态逐项一致；
- 所有项目 fleet audit：0 个未登记视频；
- 未执行任何付费生成；
- 未删除或覆盖任何历史视频。
