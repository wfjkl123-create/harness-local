# Harness 全局优化批准与迁移记录

日期：2026-08-02

## 决定

用户已在当前 Codex 任务中明确同意：“可以，照着你这个去做吧”。

本决定批准以下全局 Harness 结构：

- `local_edit`、`faithful_remake`、`story_creation` 三类任务路线；
- current / supersedes 当前版本解析；
- 人物表演因果、Must-see、生成覆盖与多人过载检查；
- 生成覆盖时长与最终剪辑时长分离；
- 生成尾帧只承载状态观察，外观继续由 canonical 资产负责；
- 技术验收与创意验收分开；
- 多段项目必须登记并审核 `final_edit`；
- 旧项目逐项迁移，不把任一项目的男女主、剧情或产品规则写成全局模板。

## 明确不包含的授权

本次批准不等于批准：

- 任一具体项目的剧情方案、角色设定或镜头方案；
- 任一图片或视频提示词；
- 任一未登记视频自动成为 canonical 版本；
- 任一付费图片、视频或外部模型调用；
- 将技术 PASS 自动升级成创意 PASS；
- 自动删除旧产物或失败证据。

## Git 证据

- 修改前标签：`backup/harness-before-global-optimization-full-20260802`，commit `0c58b51`
- 修改后标签：`snapshot/harness-after-global-optimization-full-20260802`，commit `9ad591e`
- 修改后分支：`codex/harness-global-optimization-full-20260802`
- 修改后独立快照：460/460 测试通过
- 原工作区与修改后快照：401 个受控文件内容 SHA 全部一致

## 旧项目迁移顺序

| 优先级 | 项目 | 路线 | 当前事实 | 下一安全动作 |
|---|---|---|---|---|
| P0 | `white-mens-underwear-remake-001` | faithful_remake | readiness PASS；失败链已登记；phase 为 `generation_rework` | 作为迁移基准保留，不自动重新生成 |
| P1 | `french-mesh-underwear-remake-001` | faithful_remake | readiness WARN；17 个未登记视频 | 建立候选清单，人工判定接受、失败或仅证据 |
| P1 | `dating-wedgie-mens-underwear-ad-final-001` | story_creation | readiness BLOCKED；5 个未登记视频；旧 story plan 不可执行 | 单独审核 v4 生成单元重构，不继承本次全局批准 |
| P1 | `xingzhiliang-remake-001` | faithful_remake | readiness WARN；12 个未登记视频；`final_edit` 尚未创意锁定 | 对最终剪辑做连续性、色彩和节奏人工验收 |
| P2 | `709-price-tag-pseudoscience-ad-001` | faithful_remake | readiness WARN；1 个未登记视频 | 明确该视频的证据角色 |
| P2 | `709-spoken-remake-001` | faithful_remake | readiness BLOCKED；14 个未登记视频 | 批量列清单后人工选 canonical 或失败证据 |
| P2 | `summer-709-shapewear-remake-001` | faithful_remake | readiness BLOCKED；4 个未登记视频 | 先确认当前接受版本，再恢复生成流程 |
| P2 | `dating-wedgie-mens-underwear-ad-001` | story_creation | readiness BLOCKED；10 个未登记视频 | 与 final 项目分开归档，避免旧版继续污染当前决策 |

## 执行纪律

1. 先迁移证据与当前状态，不先重写提示词。
2. 未登记视频只列为候选，不由系统猜测是否合格。
3. 每个项目独立审核 transform mode、canonical 视频和下一生成单元。
4. 任何付费生成继续遵循单独明确授权。
5. 旧项目迁移完成后再次运行 `audit:project-readiness`，以读回结果而不是文件存在作为完成证据。

## 第一批迁移执行结果

已为 7 个存在未登记视频的项目生成候选清单：

- 共 63 个视频候选；
- 总大小约 0.73 GiB；
- 每个候选均记录项目内相对路径、文件大小、SHA-256、视频编码、分辨率与时长；
- 63 个视频均可由 `ffprobe` 正常读取；
- 所有候选的 `humanDecision` 保持为 `pending`；
- `automaticRegistration` 与 `automaticCanonicalSelection` 均为 `false`。

清单统一位于各项目：

`reviews/readiness/unregistered-video-candidates-2026-08-02.json`

该动作只建立可审核证据，不改变任何项目的 canonical 产物、人工批准或付费状态。

## 第二批迁移执行结果

详细记录见 `docs/harness-global-migration-batch2-2026-08-02.md`。

- 63 个候选已全部获得可追溯角色：canonical 当前证据、rework、awaiting review、archive-only、rejected evidence 或 duplicate；
- 全项目未登记视频数量降为 0；
- 旧 dating 项目正式 `archived`，不再错误产生生成待办；
- 709 口播的 3 段与拼接成片保留为 `rework`，逐段画质退化与动作还原不足仍是明确缺陷；
- summer 709 的两段与拼接成片保留为待审核，第一段未经新授权不得修改；
- french mesh 的 3 个最佳现有候选保留为 `rework`，没有伪装成创意通过；
- dating-final 仍被旧 story plan 的微分段表演重置风险阻断，没有因清理视频账目而放行；
- 全量测试 464/464 PASS；没有付费生成或删除历史证据。
