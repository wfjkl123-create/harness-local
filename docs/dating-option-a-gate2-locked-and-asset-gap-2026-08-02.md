# Dating Option A：Gate 2 锁定与素材缺口

日期：2026-08-02  
项目：`dating-wedgie-mens-underwear-ad-final-001`

## 当前结论

- 用户在 Codex 对话明确回复“通过”。
- `story-plan-final-v5-option-a` 已由 Gate 2 人工锁定。
- 正式执行分段为 5 个单元：4 条 4–5 秒因果表演覆盖 + 1 条 1.15 秒本地产品镜头。
- 最终剪辑仍为 11 秒，卧室结尾保留。
- 当前阶段为 `asset_production`。
- 没有提交任何付费图片或视频生成。

## 正式绑定

- 故事计划：`story-plan-final-v5-option-a`
- 当前分段：`segmentation-final-v10-option-a`
- 当前导演能力路由：`capability-story-plan-final-v5-option-a-v2`
- 当前合同：
  - `segment-001-contract-v3-option-a`
  - `segment-002-contract-v2-option-a`
  - `segment-003-contract-v2-option-a`
  - `segment-004-contract-v2-option-a`
  - `segment-005-contract-v2-option-a`

## 本轮修复的 Harness 问题

1. 新分段复用相同 Segment ID 时，旧合同曾被错误视为可继续使用。现在合同必须绑定当前分段 ID、revision 与 SHA-256。
2. Segment 资产曾只按 Segment ID 选择。现在 workflow v2 资产还必须绑定当前分段 ID 与 SHA-256。
3. 分段自动锁定曾只锁外层 artifact，未锁内部 Segment。现在自动锁定会发布内部状态为 `locked` 的 canonical 快照。
4. 没有对白的双人对视曾被误判为必须制作 `dialogue_axis_board`。路由 v2 保留视线表演检查，但不再制造多余的对白轴线资产。
5. 未完成的新资产与旧锁定提示词并存时，阶段曾被误判为 `generation_preflight`。现在优先回到 `asset_production`。
6. Segment 001 v2 合同漏掉“只短促招手一次”。已发布 v3 合同正式修正，v2 仅保留为历史。

## 可以直接复用的已锁定素材

- 男女主独立角色板。
- 商场入口场景多视图。
- 商场走廊场景多视图。
- 卧室 POV 场景多视图。
- 黑色 20 寸行李箱资产。
- 全白腰头男士平角内裤产品结构图。
- 11 秒母音频与参考视频证据。

## 已完成但尚未提交 Gate 3 人审

五条 timing audio v2 已从 11 秒母音频重新切分：

- Segment 001：5 秒上传音频，内容窗 0.300–4.654 秒。
- Segment 002：4 秒上传音频，内容窗 1.000–2.799 秒。
- Segment 003：1.15 秒本地产品镜头内容音频，不进入视频模型。
- Segment 004：4 秒上传音频，内容窗 1.000–2.567 秒。
- Segment 005：4 秒上传音频，内容窗 0.800–2.930 秒。

五条音频均为 48kHz、单声道、16-bit，并完成逐样本 PCM 比对；内容与母音频对应窗口一致。当前保持 `draft`，等其他素材齐全后统一进入 Gate 3。

## 真正缺少的素材

- Segment 001：`initial_blocking`、`director_view_proxy`。
- Segment 002：`director_view_proxy`。
- Segment 003：无新增视觉素材；使用锁定产品图做本地确定性镜头。
- Segment 004：`director_view_proxy`。
- Segment 005：`director_view_proxy`、`mannequin_grid`。

上述视觉素材尚未生成。下一步只能继续做免费提示词、构图规格和机器检查；任何实际图片或视频生成仍需用户单独明确授权。
