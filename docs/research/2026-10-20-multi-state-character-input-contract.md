# 四图同人运行时合同实现证据

范围仅限 `pencil-woman-aging-orbit45-20261019` / `segment-001`。旧 two-age 合同保持原有两张 front 图语义；本合同不修改故事决定，不生成、不上传、不授予付费权限。状态图沿用本轮原始 human review，canonical 沿用原项目真实人审与 pixel PASS，通过新的 system reuse receipt 记录复用事实。

## 官方入口（默认只读）

```bash
node src/cli.js import-reviewed-canonical \
  --project projects/pencil-woman-aging-orbit45-20261019 \
  --source-project projects/pencil-woman-aging-hook-20261019 \
  --sha256 3a928869ee12c0e83865badf6537340f6ccb0e788ba36490153016865df3c2a8

node src/cli.js multi-state-character-input-contract \
  --project projects/pencil-woman-aging-orbit45-20261019 \
  --id multi-state-character-input-v1 --segment segment-001
```

明确执行时加 `--apply`。先 import 后创建合同。已有本项目 `references/identity-young-front.png` 必须同字节；不覆盖冲突文件。apply 使用项目锁、事务、旧状态快照。图片独占发布成功后才登记；中断遗留的同 SHA 文件可复用，不冒充完成。合同 JSON 从当前已验证绑定生成，不接受任意自填 human 批准。结构见 `schemas/multi-state-character-input-contract.schema.json`，角色与 ID 的一一对应由运行时校验。

## 输入权威

| ID | 控制职责 |
|---|---|
| identity-young-front | 唯一脸部身份 |
| state-young-confident-front | 自信表情与正面状态 |
| state-young-confident-45 | 年轻年龄状态与45度角度 |
| state-aged-listless-45 | 老年、灰白发、疲态与45度角度 |

全身比例、服装、场景、运镜、故事时间和文字均不从这些图增授权。状态图禁止控制身份。背景和衣服的故事要求由文本维持。

## 独立反例路径与证据

- source canonical 必须是 source project 中 current locked 原件；verify human 文件 SHA、pixel PASS 文件与描述字段、audit review SHA；拒绝嵌套复用与视觉例外。
- 本项目 canonical 的 provenance 文件 SHA 绑定 source root、project、asset ID/revision/path/SHA/human review SHA、pixel audit 与其 review SHA；system reuse receipt 不能替代或伪装 human review。
- 合同绑定当前 story 与四张图的 ID/revision/SHA/review ID/review文件SHA；每次 compile-assets、manifest evidence、compileSeedancePackage 都重新验证。纯编译入口还需要不可序列化的本轮运行时证明，无法用伪造 context flag 授权。
- 专项测试覆盖额外图、删除合同、改角色/禁止项、改 SHA、伪造运行时证明、source 非 current、source audit 改字节、source 非 human、本轮 review 改 actor、图片改字节、provenance 改来源、状态未锁定、重复合同与错误模式；包含完整 import→contract→compile-assets→manifest evidence→package 主路径。
- 这些是离线结构与证据绑定验证，不能证明四图在视频模型中实际同人连续、45度运镜或年龄变化质量；真实项目与平台没有由本次实现测试写入。

## 实际验证结果（2026-10-20）

- 新专项11项（含7个攻击子测试）与旧two-age 5项通过；随后同时复验 Seedance package 原有测试。
- `npm run test:e2e`：46/46 PASS。
- `npm run verify`：2237/2237 PASS。
- 实际项目只执行 canonical import 默认 dry-run：原件SHA、source current human review、pixel audit及其review均核验通过；未执行实际项目 import/合同 apply，没有平台调用。合同已在隔离临时项目中完整验证。

## next / readiness / reconcile 语义修复

后续真实项目已由主任务执行导入、合同和四图 manifest 审核后，`next` 原来只认 `project_asset`，将三张已 locked 的状态图误报为缺失。修复从当前合同重新验证 source canonical、human reviews、像素 SHA 和当前 locked 分段精确四ID，再给这些 ID 本段专用的 readiness 语义，不改变任何 artifact 类型。

该合同的 manifest 是 story-bound 四图集合；`next` 额外验证正式 manifest 审核、合同与本段集合，避免只因缺少通用 `sourceArtifactIds.segmentation` 元字段而重复要求资产。证据丢失或篡改时，next 返回 `repair_project_evidence`，readiness 返回 `derivedPhase: null`，reconcile 拒绝写入。合同缺失、图片缺失、图片改字节、human review 变更、source 非 current、manifest 篡改、跨项目滥用均有专项反例。

实际项目只读核验：`next` 返回 `prepare_generation_package`；readiness 推导 `generation_preflight`，存储 phase 仍为 `story_plan_review`（PHASE_DRIFT）。本子任务未对实际项目执行 reconcile，未改 state、manifest 或编译包。隔离测试中的 reconcile 回执记录合同 ID 与四个来源 ID，保留 derivation 证据。
