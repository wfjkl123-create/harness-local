# AI 图片提示词编译器与原子资产生成设计规格

日期：2026-07-30  
状态：用户已批准推荐方案；Phase 1–4 已于 2026-07-30 全部实施并通过测试

## 1. 目标

本设计为现有视频 Harness 增加一层可执行的“图片提示词编译器”，解决人物图、分镜图、场景图和复杂宫格长期存在的低精度、串脸、版式失控、职责污染和重复返工问题。

目标不是把图片提示词写得更长，而是做到：

1. 从已批准的剧本、Shot 表和 `assetScope` 自动判断真正需要哪些图片资产；
2. 自动选择新建、局部修改、原子图生成、程序拼版或无需生图；
3. 每张参考图只有一个主要职责，并明确允许迁移与禁止迁移的内容；
4. 每条提示词都是零上下文可执行合同，可在提交前由程序检查；
5. 人物四宫格、色板、站位图等适合拆分的复杂版式优先由原子产物确定性拼装；15 秒分镜图首轮默认整板生成；
6. 单格失败只修单格，不推倒已经通过的部分；
7. 所有内部修复在现有五道审核门之间自治完成，不增加门间人工审批次数；
8. 新能力按需加载，不命中时不增加上下文和 Token。

## 2. 不做什么

- 不替换现有项目状态机、locked 规则、SHA 绑定、失败留证和独立审核。
- 不增加“人物母图审核”“要不要转四宫格”等新的人工审核门。
- 不把 Neo Image 2、Nano Pro、Codex `image_gen` 或 LibTV 写成所有任务通用的固定模型。
- 不要求所有图片都必须有用户提供的参考图。
- 不把 31 种图型全部加入默认上下文。
- 不让图片模型负责精确长文字、HEX 标签、箭头、编号和复杂网格排版。
- 不把生成式图片中的文字或 HEX 渲染结果当作结构化真值。
- 不自动付费重试，不复用相同执行指纹伪装成新任务。

## 3. 第一性原理

### 3.1 图片稳定性来自职责收敛

图片模型同时承担的任务越多，结果越容易平均化或随机丢失。身份、服装、姿势、场景、构图、灯光、版式和文字不应默认压在一次生成里。

### 3.2 该拆的拆，该整张做的整张做

人物四宫格同时包含四张人物内容和一次排版，默认拆成四张原子图，逐张审核后由确定性工具拼版。15 秒分镜图不同：它需要模型同时理解前后动作、走位和镜头连续性，因此首轮默认一次生成整张；只有局部格子出错时才拆格修复。

### 3.3 生成模型负责像素，程序负责精确结构

适合生成模型：人物、服装、场景、道具、光影、姿势和质感。  
适合确定性程序：网格、编号、箭头、标题、HEX、图例、边框、裁切和拼版。

### 3.4 参考图不是“整体参考”，而是有边界的输入

每个输入必须声明：

- 它是什么；
- 它允许控制什么；
- 它禁止迁移什么；
- 它绑定哪个项目文件和 SHA；
- 它对应画面中的哪个主体、位置或阶段。

### 3.5 全局规划，局部编译

项目可以一次规划全部图片需求。凡是输入已经齐全、彼此不存在依赖的资产，允许同时编译、生成和机器审核；未来资产不得提前使用尚未产生或尚未审核的结果编译。

## 4. 总体架构

```text
locked 剧本 / Shot 表 / assetScope / 项目视觉基准
  -> Asset Need Classifier        判断需要哪些资产
  -> Image Type Router            选择图型与能力模块
  -> Parallel Task Dispatcher     按人物/场景/道具等类型并行分派子智能体
  -> Build/Edit/Compose Router    选择新建、改单点或程序拼版
  -> Image Prompt IR              建立结构化中间合同
  -> Prompt Compiler              编译模型可执行提示词
  -> Zero-context Linter          提交前硬检查
  -> Immutable Image Request      绑定模板、Skill、输入 SHA 与输出规格
  -> Image Executor               默认 Codex image_gen；其他路由显式选择
  -> Profile Visual Audit         按图型逐项看像素
  -> Targeted Repair              只修失败层级或失败原子图
  -> Deterministic Composer       拼板、编号、图例、箭头、HEX
  -> Composite Audit              检查最终组合资产
  -> 门 3：资产批量审核
```

### 4.1 子智能体并行生产

门 2 的故事与镜头审核通过后，系统根据已锁定 Shotlist 或一镜到底计划自动拆分图片工作，不逐张串行等待：

- 人物图、场景图、产品/道具图、色板、站位图和分镜图可以由不同子智能体同时生产；
- 同一类型存在多个人物、多套服装、多个场景或多个道具时，继续按独立主体拆给多个子智能体；
- 每个子智能体只负责一种图片类型或一个明确主体，必须加载该类型指定的 Skill 与模板，不得自行另写一套风格；
- 所有子智能体共享同一份已锁定的 `globalVisualStyle`、角色身份合同、色彩基准、镜头表和命名规则；
- 调度器只分派输入已齐全且彼此无依赖的任务；依赖人物身份锚、场景母图或上一版结果的任务必须等待对应输入锁定；
- 子智能体完成后先走各自图型的机器审核；通过后汇总到同一个资产包，最终仍只在门 3 交给用户一次审核；
- 任一子任务失败只暂停它自己及依赖它的下游任务，不阻塞其他互不相关的图片任务。

推荐的默认拆分粒度：

| 任务类型 | 子智能体职责 |
|---|---|
| 人物 | 一名主要人物或一套明确服装一个任务；加载人物模板与 `seedance-characters` |
| 场景 | 一个独立场景一个任务；加载场景模板与 `seedance-camera` |
| 产品/道具 | 一个结构独立的产品或道具一个任务；加载对应模板与可用专属 Skill |
| 站位/调度 | 一个复杂镜头关系一个任务；加载站位/调度模板与 `seedance-camera` |
| 15 秒分镜图 | 当前 15 秒完整镜头段一个任务；加载分镜模板、`seedance-sequence` 与 `seedance-camera` |

## 5. 核心数据合同

### 5.1 `image_prompt_ir`

这是提示词编译前的结构化真值，不直接提交给图片模型。

```json
{
  "schemaVersion": 1,
  "id": "image-ir-character-a-front-face-v1",
  "projectId": "project-001",
  "segmentId": null,
  "assetId": "character-a-board-v1",
  "atomicAssetId": "character-a-front-face-v1",
  "assetType": "character_board",
  "profileId": "character_front_face_closeup_v1",
  "operation": "create",
  "purpose": "锁定角色 A 的正脸身份，供四宫格角色板和后续镜头使用",
  "responsibility": "角色 A 的正脸身份、五官、发型、年龄感和肤质",
  "mustNotControl": ["场景", "剧情动作", "镜头运动", "产品结构", "最终调色"],
  "templateSource": "knowledge/image-profiles/character-board.md#front-face",
  "skillsApplied": ["seedance-characters"],
  "selfContainedContextVersion": "1.0",
  "inputBindings": [],
  "subjectContract": {},
  "compositionContract": {},
  "photographyContract": {},
  "preserve": [],
  "constraints": [],
  "avoid": [],
  "acceptanceChecks": [],
  "outputSpec": {},
  "executionProfile": "codex-image-gen-generic-v1",
  "count": 1,
  "autoRetry": false,
  "modelFallbackPlan": []
}
```

### 5.2 `inputBinding`

```json
{
  "tag": "Image1",
  "artifactId": "character-a-identity-anchor-v1",
  "path": "assets/project/character-a-identity-anchor-v1.png",
  "sha256": "<sha256>",
  "primaryRole": "identity",
  "subjectSelector": "画面中唯一女性人物",
  "transfer": ["脸型", "五官", "年龄感", "发型轮廓"],
  "ignore": ["姿势", "背景", "构图", "字幕", "水印", "压缩噪声"]
}
```

硬规则：

- 提示词出现的每个 `ImageN` 必须有且仅有一个绑定；
- 每个绑定必须在提示词中被使用；
- 同一输入不得同时承担相互冲突的主要职责；
- 多人物参考必须用 `subjectSelector` 指定目标人物；
- 输入 SHA 变化后请求立即失效。

### 5.3 `image_composite_plan`

复杂版式资产使用确定性拼版计划：

```json
{
  "id": "composite-character-a-board-v1",
  "assetId": "character-a-board-v1",
  "layoutProfile": "character-board-template-b-v1",
  "canvas": { "aspectRatio": "4:3", "width": 2048, "height": 1536 },
  "panels": [
    { "slot": "top_left", "atomicAssetId": "character-a-front-face-v1" },
    { "slot": "top_right", "atomicAssetId": "character-a-profile-face-v1" },
    { "slot": "bottom_left", "atomicAssetId": "character-a-front-wardrobe-v1" },
    { "slot": "bottom_right", "atomicAssetId": "character-a-full-back-v1" }
  ],
  "labels": [],
  "background": "#D7D7D7",
  "renderer": "deterministic-local-compositor-v1"
}
```

拼版不会调用图片模型，不会重新绘制已通过的原子图。

## 6. 自动路由

### 6.1 资产需求分类器

从已批准 Shot 表反推最小资产集合，不因模板库存在某个图型就自动生成。

分类维度：

- `assetPurpose`：身份、服装、产品、空间、站位、动作、构图、表情、调色、交接；
- `subjectCount`：0、1、2、3+；
- `identityRisk`：none、low、high；
- `geometryRisk`：none、low、high；
- `layoutComplexity`：single、multi_panel、diagram；
- `textPrecision`：none、labels、exact_text；
- `continuityScope`：standalone、scene、project、segment_handoff；
- `sourceMode`：text_only、image_anchored、video_frame_anchored；
- `operationNeed`：create、edit、compose、extract。

### 6.2 Build / Edit / Compose 路由

| 条件 | 路由 |
|---|---|
| 尚无可信底图，或需要换姿势/机位/结构 | `create`，完整提示词合同 |
| 已有合格底图，只改变一个变量 | `edit`，短指令 + preserve list |
| 同时改变三项以上、连续修图开始串脸 | 停止 edit，创建新 revision 重新 `create` |
| 网格、编号、箭头、HEX、图例、标题 | `compose`，确定性程序 |
| 从原视频逐格提取 | `extract`，确定性媒体工具 |

### 6.3 多格路由

默认规则：

- 一个 15 秒镜头段的分镜图：默认一次生成完整分镜板，不预先拆成逐镜单图；
- 完整分镜板出现局部错误：只裁出错误格，单独修复后按原槽位合并回整张分镜板；
- 同一角色不同视角：优先原子生成；只有模型能力档案证明当前模型稳定时才允许一次生成整板；
- 双人对话：生成单独覆盖帧，再按 180°轴线合同拼成 2×3 关系板；
- 三人以上：先建立站位/调度合同，再生成最终机位关键帧；
- 爆款复刻假模宫格：原视频逐格提取，每格单独替换，程序拼回原位置；
- 色板、箭头和编号永远不依赖图片模型渲染。

## 7. 核心图片 Profile

默认只加载以下核心 Profile：

1. `character_identity_anchor`
2. `character_board`
3. `wardrobe_board`
4. `expression_board`
5. `product_reference`
6. `story_prop`
7. `scene_multiview`
8. `scene_overhead`
9. `initial_blocking`
10. `camera_blocking`
11. `dialogue_axis_board`
12. `shot_keyframe`
13. `storyboard_sheet`
14. `director_view_proxy`
15. `mannequin_grid`
16. `color_board`

每个 Profile 独立包含：

- 触发条件；
- 必需输入；
- 提示词槽位；
- 输出规格；
- 已知失败模式；
- 目视审核清单；
- 允许的修复动作；
- 是否允许直接多格生成。

## 8. 人物资产生产规则

### 8.1 身份锚不是新的人工审核门

如果用户提供的清晰人物图已经满足身份锚条件，直接使用，不额外生成。只有以下情况才创建 `character_identity_anchor`：

- 没有人物输入；
- 人脸太小、遮挡或失焦；
- 只有侧脸，缺少正脸结构；
- 输入风格与目标写实角色板冲突；
- 多人物输入无法唯一选择目标身份。

身份锚由机器视觉审核；失败时在预算内创建修订，不单独向用户索要“继续”。最终只在门 3 展示完整人物资产。

### 8.2 人物模板 B 的原子实现

最终角色板仍保持用户已批准的四区结构：

| 区域 | 原子 Profile | 重点 |
|---|---|---|
| 左上 | `character_front_face_closeup` | 正脸、五官、肤质、发型 |
| 右上 | `character_profile_face_closeup` | 纯侧脸、鼻线、下颌、耳部、发型 |
| 左下 | `character_front_wardrobe_no_head` | 肩颈下至鞋底完整，头部完全出框 |
| 右下 | `character_full_body_back` | 后脑、背面发型、服装背面、鞋底完整 |

四张原子图必须绑定同一：

- `characterId`；
- 身份锚 SHA；
- 服装合同版本；
- 身形比例合同；
- 摄影棚背景和光线合同。

四张通过后，由 `character-board-template-b-v1` 确定性拼版。任何单张失败只重做该原子图。

### 8.3 人物视觉审核

除现有审核项外，新增原子级检查：

- `identity_anchor_match`
- `age_and_face_geometry_consistency`
- `hair_silhouette_consistency`
- `body_proportion_consistency`
- `all_required_body_parts_inside_slot`
- `no_duplicate_subject`
- `panel_source_sha_binding`
- `deterministic_layout_match`

## 9. 分镜与关键帧生产规则

### 9.1 Shot 表是真值

每张关键帧必须绑定一个 `shotId`，并从 Shot 合同读取：

- 本镜叙事任务；
- 主体和动作终点；
- 景别、角度、镜头感、机位；
- 人物屏幕方向、视线和遮挡；
- 脆弱锚点：脸、手、产品、文字、道具、接触点；
- 角色、场景、产品、姿势或站位参考；
- 本镜不得执行的未来动作。

### 9.2 15 秒完整分镜板优先

分镜图默认以当前完整 15 秒镜头段为一个生成任务，一次生成整张分镜板。这样模型可以同时理解这 15 秒里的动作连续性、人物走位、镜头变化和前后关系。

完整分镜板必须满足：

- 每一格绑定明确 `shotId` 或时间点；
- 格数、阅读顺序、人物身份、场景、动作阶段和镜头方向在提示词中一次写全；
- 同一份已锁定的全局视觉风格和角色合同覆盖整板；
- 首轮不把分镜拆成一张一张单独生成；
- 若只有一格或少数格错误，裁出错误格并建立局部修复任务；
- 修复提示词必须保留该格的槽位、人物、场景、构图、动作阶段和相邻格连续性；
- 修复完成后由确定性拼版器放回原位置，正确格像素保持不变；
- 只有整板结构大面积错误、连续性整体失效或多数格失败时，才允许重新生成整张分镜板。

### 9.3 双人对话

命中“双人 + 对话 + 正反打”时启用 `dialogue_axis_board`：

- A 固定 screen-left，视线朝右；
- B 固定 screen-right，视线朝左；
- 相机不跨 A—B 轴线；
- 整张 15 秒分镜板一次绑定 A、B 的人物身份、场景和轴线合同；
- 每一格分别声明当前说话人、景别、视线和前后景关系；
- 过肩镜明确前景肩属于谁、位于哪一侧；
- 首轮一次生成完整关系板；某格越轴或人物错误时只修该格，再放回原槽位。

### 9.4 三人以上与复杂动作

- 三人以上先生成或渲染 `initial_blocking`；
- 有人物路径、摄影机路径或复杂接触时启用 `camera_blocking`；
- 站位图、调度图的箭头、编号和图例优先由 SVG/Canvas/HTML 确定性绘制；
- 已锁定的站位和调度合同作为整张 15 秒分镜板的输入；
- 图片模型首轮生成完整分镜板，局部错误再按格修复。

### 9.5 爆款复刻假模宫格

- 原视频时间轴和逐格截图是事实源；
- 每格单独执行人物替换；
- 原场景、机位、景别、姿势、手势、接触和遮挡必须保留；
- 只替换人物为已批准的黏土假模；
- 单格失败只重做该格；
- 拼版严格按原帧顺序和用户批准的格数。

## 10. 提示词编译

### 10.1 编译块

不是所有图片都强制使用同样长度，但编译器按以下槽位组织：

```text
TASK
INPUT BINDINGS
SUBJECT / SPACE / PRODUCT CONTRACT
SHOT OR LAYOUT CONTRACT
OPTIONAL EFFECT LAYER
PRESERVE
CONSTRAINTS
PHOTOGRAPHIC / ART DIRECTION
AVOID
OUTPUT SPEC
ACCEPTANCE CHECKS
```

### 10.2 语言策略

- 只保存一份真正提交模型的 canonical prompt；
- 用户可读说明与模型 prompt 分开保存；
- 不默认生成中英文两套重复文本；
- 使用哪种语言由执行模型能力档案决定；
- 专业术语可以保留英文，但不堆叠无作用的摄影名词。

### 10.3 字数预算

- 简单原子图：目标不超过约 350 英文词等量信息；
- 复杂合成关键帧：目标不超过约 500 英文词等量信息；
- 超预算时优先删除通用风格形容词、重复背景描述和参考图已经携带的信息；
- 参考图职责、当前任务、硬约束和验收条件不得被压缩掉。

### 10.4 风格规则

- 用户明确指定并有权使用的风格参考，可以作为受限输入；
- 默认把风格转换为可观察属性：光源、方向、色温、饱和度、对比度、构图、材质和焦点层级；
- 不依赖在世导演、工作室或受保护 IP 名称作为唯一控制手段；
- 项目使用一份 `project_visual_bible`，镜头只写必要偏差。

## 11. 零上下文 Lint

请求只有通过全部检查才可进入执行：

1. 禁止未解析占位符：`[]`、`{}`、`填写`、`待补`、`TODO`；
2. 禁止隐含指代：`上述`、`前述`、`同上`、`参考前面`、`沿用此前`；
3. 每个 `ImageN` 都有绑定，每个绑定都被使用；
4. 每个输入同时具备 `transfer` 与 `ignore`；
5. `templateSource`、`skillsApplied`、`profileId` 和 `selfContainedContextVersion` 完整；
6. `responsibility` 唯一，`mustNotControl` 非空；
7. `operation` 与输入状态一致；
8. 输出规格由当前模型能力档案支持；
9. 多格请求符合该 Profile 的多格策略，否则必须拆原子图；
10. 需要精确文字、箭头、HEX 或编号时必须存在 `compositePlan`；
11. `count` 固定为 1，`autoRetry` 固定为 false；
12. 不得含作者水印、模板版权声明或会进入画面的无关文字；
13. Prompt 不得把场景参考当身份参考、把姿势参考当服装参考；
14. Prompt、输入 SHA、输出规格和执行档案进入同一请求指纹。

## 12. 模型能力档案

模型名称和能力不得写死在模板里。每个执行面维护可更新档案：

```json
{
  "id": "codex-image-gen-generic-v1",
  "executionSurface": "codex-built-in-image_gen",
  "supportedOperations": ["create", "edit"],
  "preferredPromptLanguage": "auto",
  "supportedAspectRatios": [],
  "ratioPolicy": "verify_before_use",
  "multiPanelReliability": "unverified",
  "textRenderingReliability": "low",
  "exactCountReliability": "low",
  "maxBoundImages": null,
  "verifiedAt": "2026-07-30",
  "evidence": []
}
```

未验证能力按保守路径执行：原子生成、程序拼版、无精确文字渲染。

## 13. 修复策略

### 13.1 失败分层

| 失败 | 回退层级 |
|---|---|
| 脸或身份错误 | 身份锚 / 人物原子图 |
| 服装错误 | wardrobe contract / 服装原子图 |
| 场景结构错误 | scene reference / scene profile |
| 站位、轴线、视线错误 | blocking / dialogue axis contract |
| 姿势或动作错误 | pose binding / shot keyframe |
| 产品结构错误 | product reference / character-product state |
| 网格、编号、文字错误 | deterministic compositor，不重生图 |
| 只有一个局部错误 | edit 新 revision，preserve 其他全部内容 |
| 三项以上同时错误 | 停止 edit，重新 create |

### 13.2 重试与成本

- 相同模型、相同请求指纹不得自动重复提交；
- 每次修复必须改变 Prompt、输入、操作或输出规格之一并产生新指纹；
- 生成失败证据全部保留；
- 免费或已批准批次内的修订可以自治执行；
- 超出已批准图片任务数、付费上限或模型回退范围时才停下询问；
- 不默认“连刷 6–8 个种子”，高风险多变体必须事先进入批次预算。

## 14. 人工审核与自治边界

本设计遵循当前五道门：

- 门 1：用户确认创意、时长、分段依据、执行模式和预估资产组合；
- 门 2：用户确认专业剧本、人物圣经、Shotlist；一镜到底改审连续动作/机位/调度计划；
- 门 3：用户批量审核最终资产图；
- 门 4：用户审核最终提示词包与付费视频生成；
- 门 5：用户审片。

门 2 到门 3 之间，以下均为系统内部步骤：

- 身份锚生成与机审；
- 多子智能体并行生成；
- 人物、场景和道具等可拆资产的原子图生成；
- 15 秒完整分镜板生成；
- 逐原子图视觉审核；
- 局部修改；
- 确定性拼版；
- 最终组合资产机审。

`asset_visual_audit`、原子图检查和组合板机器检查在结构与像素证据通过后使用 `actor: system` 自动锁定；它们是门 3 前的预审证据，不是新增的人工批准。最终组合资产仍由用户在门 3 一次性决定通过或返工。

不得单独询问：

- “人物母图可以吗？”
- “要不要转四宫格？”
- “这张侧脸是否继续？”
- “是否拼成分镜板？”

门 3 只展示最终候选、检查结果、已发生修订数和仍存在的风险；失败中间图保留为证据但不要求用户逐张处理。

## 15. DLC 与摒弃项

### 15.1 既有 DLC Profile 不纳入本次实施阶段

以下能力仍可由 harness 按项目类型加载，但不作为本次图片提示词编译器的独立实施阶段，也不会因为本设计被删除：

- creature sheet；
- vehicle design sheet；
- mechanical creature；
- weapon turnaround；
- scale comparison；
- documentary creature plate；
- knolling prop layout；
- editorial character card；
- poster / title card；
- green-screen / mocap placeholder；
- macro narrative frame；
- VFX color-and-material modules。

### 15.2 明确摒弃

- 强制作者版权水印；
- “所有生成必须由用户提供参考图”；
- 每个地基图和四宫格单独人工确认；
- 固定 Neo Image 2 / Nano Pro 模型分工；
- 每条提示词默认中英双份；
- 默认多种子批量抽卡；
- 把精确 HEX 或长文字交给图片模型绘制；
- 把导演或 IP 名称当作不可替代的风格合同；
- 没有 Shot 表、时间点和连续性合同就直接生成复杂多镜头宫格。

## 16. 状态与文件建议

建议新增：

```text
schemas/image-prompt-ir.schema.json
schemas/image-composite-plan.schema.json
schemas/image-model-profile.schema.json
src/domain/image-prompt-ir.js
src/domain/image-model-profile.js
src/services/image-prompt-compiler-service.js
src/services/image-prompt-lint-service.js
src/services/image-profile-router-service.js
src/services/image-compositor-service.js
src/services/image-repair-service.js
knowledge/image-profiles/
```

已有但尚未落地的 Image Request 设计应复用并更新：

- 不可变请求、指纹、输入/输出 SHA 和 attempt 状态机继续保留；
- 在请求中新增 `profileId`、`templateSource`、`skillsApplied`、`selfContainedContextVersion`、`operation`、`inputBindings` 和可选 `compositePlanId`；
- 旧 `generate-assets` 继续作为显式 LibTV 兼容入口，不承担新编译器职责；
- 默认 Codex `image_gen` 请求由新版不可变 Image Request 承载。

## 17. 实施阶段

### Phase 1：合同与 Lint（已实施）

- 建立 `image_prompt_ir`、模型能力档案和零上下文 Lint；
- 不改变现有生图执行面；
- 先让不合格提示词在提交前失败。

### Phase 2：人物原子图与确定性拼版（已实施）

- 实现人物模板 B 的四张原子图；
- 实现拼版器和原子级视觉审核；
- 实现按人物、场景、道具类型及独立主体分派子智能体的并行调度；
- 所有子智能体强制共享项目视觉合同，并加载对应 Skill 与模板；
- 这是优先级最高、最容易验证收益的阶段。

### Phase 3：分镜关键帧与关系板（已实施）

- 15 秒分镜图默认一次生成完整分镜板；
- 局部错误格裁出后单独修复，再确定性合并回原槽位；
- 双人 180°轴线；
- 三人以上 blocking；
- 完整分镜板与修复格的连续性、槽位和像素来源检查。

已落地：`storyboard_sheet_15s_v1` 整板编译、`storyboard_panel_repair_v1` 单格修复编译、`repair-storyboard-panels` 固定槽位回填，以及全部未修复格逐格像素哈希一致性验证。失败格达到一半时拒绝局部修复。

### Phase 4：场景、道具、色板和假模宫格（已实施）

- 场景多视图原子化；
- 产品/道具原子化；
- 色板、箭头、编号程序化；
- 假模宫格逐格生成与替换。

已落地：场景九视图原子请求（八个明确机位加一个俯视空间图）、故事道具正/侧/背/细节四原子请求、假模按原片帧逐格 edit 请求、七角色色板 SVG 程序渲染，以及 `compose-asset-grid` 对场景九宫格、道具四宫格和 1–16 格假模宫格的固定槽位拼装。拼版前逐格验证真实 SHA 与 locked `clean_zero_context` 视觉 PASS；单格失败只产生该格的新 revision，其他正确格不重新生成。图片模型不负责网格、文字、HEX、编号或整张假模宫格改写。

## 18. 测试策略

必须覆盖：

1. 未解析占位符和隐含指代被 Lint 拒绝；
2. Prompt 出现未绑定 `ImageN` 被拒绝；
3. 输入绑定缺 `transfer` 或 `ignore` 被拒绝；
4. 参考图职责冲突被拒绝；
5. 15 秒完整分镜板缺少 Shot/时间点/格位/连续性合同时被拒绝；
6. 精确文字/HEX/箭头任务缺 composite plan 被拒绝；
7. 四张人物原子图按固定槽位正确拼成四区角色板；
8. 单原子图变化只使对应原子图和组合板审核失效；
9. 组合板不重新绘制原子图，输出像素来源可追溯；
10. 分镜板完整生成后，错误格能被单独修复并放回原槽位，其他格像素不变；
11. 双人正反打 A/B 左右和视线合同可复核；
12. 假模宫格单格替换不改变其他格 SHA；
13. 修复产生新 revision 和新指纹，不覆盖旧失败；
14. 同指纹自动重试被拒绝；
15. 门 2 到门 3 之间不新增人工确认点；
16. 新旧锁定资产继续可读，旧记录不被重写；
17. 人物、场景、道具可被多个子智能体并行处理，且全部使用同一已锁定视觉合同；
18. 每个子智能体都记录实际使用的模板和 Skill，缺失时不得提交；
19. `npm test`、`npm run test:e2e` 和 `npm run verify` 全部通过。

## 19. 验收标准

设计实施完成后，至少用两个真实烟雾项目验证：

### 人物资产烟雾测试

- 一位主要人物；
- 四张原子图全部绑定同一身份锚；
- 最终角色板恰好四区；
- 无第五格、重复人物、缺脚、跨格变脸或服装漂移；
- 单格失败能只修单格；
- 门 3 前无额外人工中断。

### 分镜资产烟雾测试

- 至少一个双人对话场景和一个复杂动作场景；
- 当前 15 秒分镜首轮一次生成完整分镜板；
- 双人轴线和三人站位可复核；
- 人为选定一个错误格后，可只修该格并合并回原板；
- 正确格在局部修复前后像素 SHA 不变；
- 最终资产可被现有 Seedance 包按职责绑定。

## 20. 最终决策摘要

Neo Image Prompt Engine 的核心价值应被吸收为：

- Build/Edit 分工；
- 参考图职责隔离；
- 资产依赖收敛；
- 图型路由；
- 专属校对清单；
- 失败模式定向修复。

但最终 Harness 应采用更稳的实现：

> 多个子智能体按图片类型和主体并行工作并共享统一视觉合同；人物等可拆资产使用原子生成，15 秒分镜首轮整板生成、局部错误单格修复；人只在现有五道门审核最终结果。
