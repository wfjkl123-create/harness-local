# 讲戏前置门禁（Shot Narration / Director Gate）设计规格

日期：2026-07-21
状态：已实施（2026-07-22）。讲戏本=独立产物 `shot_narration`；`narration-lint` 机审门 + 人审锁定；`seedance_prompt` 绑定 `narrationSourceId/narrationSha256`，`compile-seedance` 前置校验。机审初版从宽。两条 craft 规则已入 candidate 库。软通道指路已写入 AGENTS.md 与 operator-runbook。

## 决策记录（人工已拍板）

- [DECISION] 讲戏本做成**独立产物** `shot_narration`，不并入 `segment_contract`。理由：可单独审核/返工，并可用 SHA 与 `seedance_prompt` 绑定。
- [DECISION] 审核顺序：**先机审（machine review），再人审（human review）**。机审不过或人审不过，一律**打回，重走该产物的流程**（回到 `rejected → rework`）。
- [DECISION] `followability` 维度默认设为 `critical`（关键最低分，不达标即毙）。
- [DECISION] 采用机审（本规格第 4 节）作为人审前的确定性前置门；语义仍由人工终审锁定。

## 0. 一句话

在写 Seedance 提示词之前，强制先产出一份逐镜「讲戏本」（只写镜头拍得到的物理动作），并把它作为提示词的锁定上游来源与一条质量审核维度。这是从别人「Seedance 分镜师 2.0」工作流里唯一值得借鉴、且本 harness 目前确实缺失的东西。

## 1. 背景与动机

- [KNOWN] 对标文档《Seedance 分镜师工作流 2.0》的核心方法是「讲戏」：每出一个提示词前，先用导演视角把这一镜的具体物理动作讲一遍，提示词是这段讲戏的压缩产物；情绪靠动作托（写「揉太阳穴」而不是「表现疲惫」），光写到具体光源和方位。
- [KNOWN] 该文档其余「亮点」在本 harness 已被降到代码层强制执行，无需借鉴：
  - i2v 只写动、责任分工 → `src/services/seedance-package-service.js` 的 `responsibilityMap`、`DECLARATIONS`、`EXCLUSIVE_CONTROLS`。
  - 一图一责、参考绑定管一致性 → 设计规格 §6 与逐类型 `mustNotControl`。
  - 独立审核、影子预审、规则可进可退 → 已在 `docs/superpowers/plans/2026-07-14-harness-optimization-plan.md` 的 G6/G7 里识别为自有路线。
- [KNOWN] 明确不借鉴：`/goal` 整段自驱跑出图出片（会绕过付费视频的指纹绑定与不确定性门禁）、AI 审核员当终审（违反设计规格 §10 人工终审门禁）、17 个 Skill 的创作编排铺陈（本 harness 是单一收腹裤产品线，资产职责已 codified）。
- [INFERRED] 当前缝隙：`segment.narrativeTask` 只是一句话，`seedance_prompt` 是按 path 注册的自由文本锁定产物，没有任何结构强制「提示词必须源自一份逐镜物理动作讲戏稿」。这正是抽卡回潮的入口——操作者可以只写一句薄的叙事任务就直接跳去写提示词。

## 2. 目标与非目标

### 2.1 目标

- [FRAME] 让「先讲戏、再写提示词」成为可验证的生产步骤，而不是操作者的自觉。
- [FRAME] 讲戏本是人工审核并锁定的独立产物；`seedance_prompt` 必须声明其来源讲戏本，且下游编译要求两者都 `locked`。
- [FRAME] 质量 rubric 增加一条「可跟随性 / 意图是否落成具体物理动作」维度，使讲戏纪律进入终审。
- [FRAME] 把两条纯 craft 纪律作为 candidate 规则沉淀（情绪写动作、留白单独预算），零代码风险。

### 2.2 非目标（明确不做）

- [FRAME] 不新增自驱/自动跑流程，不改动付费视频的指纹绑定、`approve-paid-generation`、不确定性门禁与原子一次性消费。
- [FRAME] 不让模型对讲戏本或提示词做终审；讲戏本审核仍是人工锁定。
- [FRAME] 不改固定边界（9:16 / 720p / ≤15s）与既有责任分工引擎。
- [FRAME] 不为「像对标文档」而拆分多 Skill 或膨胀 AGENTS.md 编排。

## 3. 新增产物类型：`shot_narration`（讲戏本）

- [FRAME] 类型名：`shot_narration`。作用域：段落级（绑定 `segmentId`）。走标准状态机 `draft → awaiting_review → locked`，`locked` 必须绑定 `lockedByReviewId` 与文件 SHA-256（沿用现有 artifact 规则）。
- [FRAME] 结构（拟）：
  - `id` / `segmentId` / `revision` / `status`
  - `sourceSegmentId`：所依据的锁定 segment，编译期校验一致。
  - `shots[]`：逐镜数组，每镜含：
    - `shotId`：与该段 `shotIds` 对齐。
    - `physicalActions[]`：只写镜头拍得到的具体物理动作（纪律：写「揉太阳穴」不写「表现疲惫」）。
    - `cameraMove`：这一镜的运镜描述。
    - `lightSources[]`：具体光源与方位。
    - `emotionThroughAction`：情绪如何靠动作/微表情/环境托出（不得是形容词堆叠）。
  - `narrationDiscipline`：一个布尔或校验字段，供审核确认「只写动、光写方位、情绪落成动作」纪律被遵守。
- [FRAME] 校验纪律（结构层可查的部分）：`shots` 非空；每个 `shot` 的 `physicalActions` 非空；`shotId` 必须落在对应锁定 segment 的 shot 集合内。语义纪律（是否真的「只写动」）留人工审核。

## 3b. 审核链：先机审，再人审，任一不过打回

- [FRAME] 讲戏本产出后先进入**机审门**（`narration-lint`，确定性检查，不用大模型）。机审通过才允许进入**人审**（人工锁定）。
- [FRAME] 机审检查项（全部可由程序判定，任一不满足即判定 `machine_failed`）：
  1. 结构：`shots` 非空；每镜 `physicalActions` 非空；`shotId` 落在对应锁定 segment 的 shot 集合内；`lightSources`、`cameraMove`、`emotionThroughAction` 均非空。
  2. 只写动的启发式：`physicalActions` 每条必须含具体动作动词，且不得是纯抽象情绪词条目（对照「情绪形容词黑名单」如：难过/开心/疲惫/紧张/欣慰/生气 等；命中且该条无动作动词即失败）。
  3. 情绪落成动作：`emotionThroughAction` 必须引用具体身体部位/动作/环境词，不能只堆情绪形容词。
  4. 光写方位：`lightSources` 每条须含方位词（左/右/前/后/上/下/侧 等）。
- [FRAME] 机审失败：讲戏本被打回 `rejected → rework`，附失败项清单作为 `correction`；操作者修完重新产出、重新机审。**不进入人审。**
- [FRAME] 机审通过：讲戏本进入 `awaiting_review`，由人工审核。
- [FRAME] 人审不过：同样 `rejected → rework`，重走流程（先机审再人审）。
- [FRAME] 只有人审通过并 `locked` 的讲戏本，才能被 `seedance_prompt` 引用。
- [INFERRED] 情绪形容词黑名单与方位词表是可维护的常量清单，属「确定性判断」，符合项目「要保证的给程序」的分工。黑名单初版内置，后续误报可通过规则/清单调整。

## 4. `seedance_prompt` 增加来源绑定

- [FRAME] `seedance_prompt` 产物注册时新增必填 `narrationSourceId` + `narrationSha256`，指向一份 `locked` 的 `shot_narration`。
- [FRAME] `compile-seedance`（`src/commands/compile-seedance.js` / `seedance-package-service.js`）在编译前新增门禁：
  - 该段存在 `locked` 的 `shot_narration`；
  - `seedance_prompt.narrationSourceId` 指向它，且 `narrationSha256` 与当前文件校验和一致（讲戏本改动使提示词绑定失效，须重审）。
- [FRAME] 不改变现有责任分工与输入选择逻辑；只在前置加一道「提示词有讲戏来源」的检查。

## 5. 质量 rubric 增维

- [FRAME] 在 `schemas/quality-rubric.schema.json` 允许的通用维度体系下，新增一条推荐维度（不改 schema，靠 rubric 实例配置）：
  - `id: followability`，`label:「可跟随性 / 意图落成物理动作」`，`critical: true`（已拍板，默认开启，不达标即毙）。
- [FRAME] 语义：审核该段成片时确认「提示词表达的是具体物理动作与运镜，而非抽象情绪形容词；参考图负责的外观没有在提示词里被重复描述挤占运动预算」。
- [FRAME] 这一步只需在项目的 rubric 实例里加维度并使权重合计仍为 100，不需要改 `quality-review.js`。

## 6. 两条 craft 规则进候选库（非代码）

- [FRAME] 通过 `rules` 以 `candidate` 落入规则库，遵循现有 candidate→hard 生命周期，不硬编码：
  1. 情绪类镜头写具体动作/微表情，禁止写情绪形容词本身。
  2. 留白与反应停顿单独预算；15 秒是上限不是目标，不能用留白凑时长。
- [FRAME] 触发上下文按现有 `CONTEXT_FIELDS`（product / assetType / shotType / motionType / spaceComplexity）填写，保持「只加载匹配规则」。

## 7. 对现有门禁的影响面（对抗性审查）

- [KNOWN] 不触及 `approve-paid-generation`、`generate-video`、`reconcile-video-submit`、`reconcile-libtv-run`、事务日志与项目锁——付费与不确定性安全网完全不动。
- [INFERRED] 唯一新增的失败模式是「讲戏本缺失/来源不匹配导致 compile 报错」，属于可恢复的上游返工，符合设计规格 §12 的失败分流。
- [FRAME] 新增门禁只会「更严」，不会放宽任何既有约束，符合项目 AGENTS.md「规则只许更精炼/加严，不许降低安全与人工授权底线」。

## 8. 验收测试（实施时必须补齐）

1. [FRAME] 结构测试：`shot_narration` 状态机迁移、人工锁定绑定 `lockedByReviewId` 与 SHA、`shotId` 越界报错、`physicalActions` 为空报错。
2. [FRAME] 绑定测试：`seedance_prompt` 缺 `narrationSourceId` 或指向非 `locked` 讲戏本时 `compile-seedance` 拒绝；讲戏本改动后 `narrationSha256` 不匹配时拒绝。
3. [FRAME] rubric 测试：含 `followability` 维度的 rubric 通过 `assertQualityRubric`（权重合计 100），`critical` 未达标时 `evaluateQualityRubric` 产出 failure。
4. [FRAME] 回归测试：既有 e2e（`npm run test:e2e`）在新增门禁下仍全绿；`npm run verify` 通过。

## 9. 实施顺序（批准后）

1. 加 `shot_narration` schema + domain 校验 + `register-artifact`/`next` 路由识别。
2. `seedance_prompt` 注册与 `compile-seedance` 增来源绑定门禁。
3. 更新项目 rubric 模板增 `followability` 维度。
4. `rules` 落两条 candidate 规则。
5. 补 §8 全部测试，跑 `npm run verify` + `npm run test:e2e`。
6. 更新 `docs/operator-runbook.md` 的操作序列，加入「先产出并锁定讲戏本」这一步。

## 10. 开放项（已收敛）

- [DECISION] `shot_narration` 为独立产物。
- [DECISION] `followability` 设为 `critical`。
- [DECISION] 人审前加一道确定性机审门（本规格 §3b），机审不用大模型；不引入 AI 影子预审这个更大范围。
- [UNKNOWN] 唯一待你最终确认：§3b 的机审判定清单（情绪形容词黑名单、方位词表、"每条动作须含动词"）严到什么程度算合适——太严会误伤正常写法。建议初版从宽，先只挡"结构缺失 + 纯情绪形容词无动作"，跑一段真实项目再收紧。
