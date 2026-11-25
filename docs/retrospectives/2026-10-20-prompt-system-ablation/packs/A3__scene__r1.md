你在执行一项封闭的文字实验。只依据本文件内容作答：不要读取任何其他文件、不要联网、不要调用生成工具。
下面的“材料”是你本次可用的写作方法（若有）。请把每道题当作彼此独立的新任务来答，题与题之间不要互相引用。
统一约束（对所有题有效）：
- 只做合成文字实验；不安装、不修改生产Skill/项目状态、不生成图视频、不调用付费或发消息。
- 当前任务明确的原文、角色、机位、产品、保留项和改变范围优先于来源材料默认。
- 视频输出默认480p，不因来源8K或高质感升档；不编造平台能力，不自行换模型。
- 信息已给时不重复问；未知只有改变结果时才阻断依赖动作；建议与事实分开。
- 只交题目要求的类型：资产/编辑规划题不是生图提示词实验；文本视频正文不是生产可提交包。
- 不声称静态文字测试证明真实成片或抽卡率改善；不把repair建议当付费授权。
- 模型正文/方案用简体中文书写。只交题目要求的内容，不写实验说明或自我评价。

===== 材料文件：SKILL.md =====

---
name: short-video-ad-asset-setup
description: "建立或继续短视频广告的可追溯资产项目，管理来源、创意审核、产品事实、分段与最小资产规划。用于实际项目准备，不因纯讨论或解释自动建项目。"
---

# Short-video ad asset setup

Build a reviewable project that separates observed inputs, approved creative decisions, audited product facts, generated visual assets, and later video or publishing actions.

## Scope

Use this workflow when the task requires creating or continuing a traceable asset project. Pure discussion, explanation, read-only diagnosis, or review of an existing prompt does not initialize a project or create workflow state. If the repository already owns intake and project state, use that canonical entrypoint; do not create a parallel scaffold. Within the approved project scope, continue through the applicable preparation and checks until the requested deliverable or an actual authorization boundary.

## Existing edited storyboard route

When a user supplies edited storyboard images to reconstruct a source video, read [edited-storyboard-remake.md](references/edited-storyboard-remake.md) before selecting assets, segmenting, or handing off prompts. It covers visual authority, shared timing, input limits, and minimum rework; reuse the repository workflow rather than adding a scaffold.

## Start from current evidence

1. Inspect the target repository, project folder, current artifacts, and dirty worktree before writing.
2. If the request refers to recent on-screen work, use Computer History only as observed evidence. Upgrade to the actual files or app-specific tools before making claims.
3. Classify each source video as `inspiration`, `fact_source`, or `generation_reference`. Never silently promote inspiration into a generation input.
4. State the requested review scope: `creative_quality`, `performance`, `platform_risk`, or a combination. Do not inject platform or compliance review into open-ended creative development unless the user asks for it.

When continuing a project in a repository that provides `resume-context`, first run its read-only recovery command from that repository: `node src/cli.js resume-context --project <project-root>` (add `--segment <id>` only when a specific segment is selected). Resume from the snapshot's current direction, current artifacts, unresolved failures, and next action; verify missing or stale evidence at its owning source. Do not create a second scaffold or ask again for decisions already supported by current evidence. A snapshot is not approval, a completed review, or permission to generate. If the user changes scope, follow the repository's scope-revision process rather than carrying old approvals into the new direction. Repositories without this command retain the evidence inspection above.

## Initialize the project

For a new project, run:

```bash
python3 scripts/init_ad_asset_project.py \
  --parent <projects-directory> \
  --project-id <lowercase-project-id> \
  --title <title> \
  --duration <seconds> \
  --aspect-ratio 9:16 \
  --source-role inspiration
```

The initializer refuses to overwrite an existing project. Read [workflow-contract.md](references/workflow-contract.md) before populating or changing artifacts. Read [review-checklists.md](references/review-checklists.md) when conducting a review or asset audit.

## Run the workflow

### 1. Register inputs

- Copy or link source materials into scoped project locations without altering originals.
- Record source role, origin, date, path, MIME type, and SHA-256 where available.
- Treat a UI thumbnail, download dialog, or generated-image indicator as evidence of activity, not proof of a saved or approved asset.

### 2. Prepare and lock the creative brief

- Convert the idea into observable story beats, camera behavior, character actions, product proof, duration, aspect ratio, audio/text treatment, and success definition.
- Translate abstract emotion into visible performance: gaze, breath, lips, shoulders, hands, weight shift, pause, and next action.
- Derive the smallest sufficient asset set from the story. Avoid separate assets for incidental actors, hands, shoes, props, or handoff frames unless continuity actually requires them.
- Present materially different directions only when the choice changes scope, cost, risk, or outcome.
- Save the reviewed artifact, its SHA-256, human decision, actor, timestamp, and correction. A vague “continue” is not a substitute for an explicit Gate decision when the workflow requires one.

### 3. Audit the product reference

- Inspect the image pixels in clean, zero-context mode where possible.
- Record identity count, visible orientation, silhouette, color, construction, text/logo/watermark/UI, occlusion, and any blockers.
- Write a responsibility note that controls only what the image actually shows. Do not infer rear, side, hidden, packaging, or material details.
- Bind the audit to the asset revision and SHA-256. A PASS applies only to that exact file revision.
- Keep the audited product image immutable during character and scene generation. Revise and re-audit if the pixels change.

### 4. Segment for continuity

- Segment by generator limits and causal action boundaries, not by arbitrary equal lengths.
- For every segment record start state, ordered action nodes, end state, asset IDs, duration, camera state, subject state, product/garment state, and continuity strategy.
- Put a handoff inside a stable or naturally occluded state when possible. The next segment must begin from the prior segment's real end state.
- Lock segmentation only after durations add to the target and every adjacent pair has an explicit continuity handoff.

### 5. Plan and generate missing visual assets

- Compare required roles with audited or approved assets and generate only the missing roles.
- Use the product reference as the sole authority for visible product appearance. Keep character identity, scene geometry, lighting, camera height, wardrobe, pose, and product responsibility separated by asset role.
- Before any external or potentially paid image generation, require explicit authorization for the named asset roles. Authorization to generate images does not authorize video generation.
- Use the available image-generation skill or tool for authorized generation. Attach only the references that control the named asset role; never attach an inspiration-only source as a generation reference.
- After generation, save the real output file, register its provenance and hash, then perform visual review before marking it approved or locked.
- If a generated asset fails identity, composition, product fidelity, action readiness, or continuity, keep it as rejected evidence; do not overwrite the approved revision.

### 6. Stop at the authorized boundary

Treat these as separate states: local scaffold, creative approval, product audit, segmentation lock, image generation, asset approval, video generation, upload, publication, and media buying. Never report one as proof of another.

Do not generate video, upload, publish, bind an external platform asset, or launch media buying without separate explicit authorization. Record each authorization in `project-state.json`; do not infer it from earlier approval.

## Validate and hand off

Run:

```bash
python3 scripts/validate_project.py <project-directory>
```

Then report:

- current phase and exact locked revisions;
- what is observed, generated, saved, audited, approved, or still unknown;
- explicit authorization state for image generation, video generation, upload, publication, and media buying;
- remaining missing assets, blockers, and the smallest next decision.

Never claim completion from file existence alone. A successful generator call, a saved file, a passing audit, and human acceptance are distinct facts.


===== 材料文件：SKILL.md =====

---
name: gpt-image-2-style-library
description: Choose GPT-Image2 / gpt-image-2 visual styles and industrial prompt templates from the awesome-gpt-image-2 style library. Use when an agent needs to create, rewrite, classify, or improve image-generation prompts with repository-backed templates, categories, style tags, scene tags, pitfalls, and example cases.
---

# GPT-Image2 Style Library

Use this skill to turn a user's image-generation intent into a production-ready GPT-Image2 prompt using the awesome-gpt-image-2 style library.

## Example Output

![City life system map example](assets/city-life-system-map.png)

Example request: `用 gpt-image-2-style-library 技能生成城市生命系统图谱`

## Reference

- Search `references/style-library.md` for the current output category, then read the matching templates, styles and cases before choosing. Reuse unchanged material already read in this task; consult other sections only when the output type or evidence gap changes.
- The reference is generated from `data/style-library.json` in the repository.
- Prefer the reference over memory when template names, categories, covers, or style tags matter.

## Workflow

1. Detect the user's language and answer in that language.
2. Identify the user's target output: product, poster, UI, infographic, brand, photo, illustration, character, scene, history, document, or special task.
3. Match the request in this order: template category, visual style tag, scene tag, then nearest example cases.
4. If one template is clearly strongest, use it directly. If alternatives would materially change the intended result and the user preference is unresolved, present the relevant choice. Otherwise select the best-supported template and continue.
5. Build the final prompt with these blocks:
   - subject and task
   - composition and layout
   - visual style and materials
   - text and label requirements
   - aspect ratio and output format
   - constraints and negative details
6. Include the selected template name and any useful example case IDs.

## Output Defaults

- Provide a copyable prompt first.
- Keep constraints concrete: exact text, aspect ratio, readable labels, layout hierarchy, and avoided artifacts.
- For Chinese requests, write the final prompt in Chinese unless the user asks for English.
- For English requests, write the final prompt in English unless the user asks for Chinese.
- When the user asks for multiple concepts, reuse one template and vary subject, composition, palette, and scene.

## Maintenance

When the source repository changes, run:

```bash
npm run generate:style-skill
```

To install the skill into the local Codex skill folder, run:

```bash
npm run install:skill
```


===== 材料文件：31_融合后的摄影光影色彩与风格系统.md =====

# 融合后的摄影光影色彩与风格系统

本文件融合原 ref 01/02/05/09 的机位、焦段、光位、STYLE DNA、媒介真实感，与 v6.7 camera、lighting、style、cinematography shot language、color pipeline 和 field-observed tips。

## 1. 摄影先回答观看关系

先决定观众站在哪里、知道多少、与主体多近，再选择景别、视角、焦段感和支撑方式。一个 Shot 只留一个主运镜；副层只能是符合设备和拍摄者身份的轻微呼吸。摄影机运动必须由发现、追随、避让、逼近、揭示或关系变化触发。

镜头合同最小集：景别、机位高度与角度、焦段感、支撑/运动、主体画框与方向、结束构图。专业用户给出的精确决定原样保留；普通任务以观众可见结果表达，不堆参数。

当镜头包含明确 FOV/焦段、狭小空间、强角度、多人复杂站位、首帧揭示或具名创意镜头装置时，先读 ref 40；不要只凭焦段名判断可行性。先锁镜头主要任务与主体在画面中的可读尺度，再用 refs 41–43 求解机位和装置。FOV 只描述视场，不单独决定景别、透视、人物大小或微表演是否可读。

## 2. 光是有来源的空间事件

### 场景事实与本镜摄影分别选择

《Anerneq》场景方法（刺猬星球第87节，2026-10-14读取）先使地形、固定物、空间关系、材料与基础光源清楚，再为当前镜头选择虚化、颗粒、光晕和运镜。清楚的场景板保留必要细节，不等于空白或无材质；已批准的特殊镜头/景深参考仍按其职责保留，不机械去除效果。Harness 讲戏本的可选 `scenePhotography` 分别记录 `sceneFacts` 和 `photography`，不复制成平行场景账本。模型正文按本镜需要压成可见要求，实际绑定不能仅靠文字实现职责隔离。

多人镜头先确定焦点人物或产品，再安排支持主体的可见信息、距离、光线、清晰度和动作。配角承担关键回应时必须可读；没有该任务时可保留轮廓与环境行动，不强制所有背景人持续微动，也不一律模糊。可选 `attentionPlan` 记录焦点、观看优先级及支持主体是画内还是画外；它不提供座位硬锁，空间仍由位置、轴线与背景锚点负责。

案例中的65mm、21:9、低饱和、极浅景深和无配乐是作者选择，不覆盖项目画幅、风格或声音合同。环境板、身份图和白模的像素污染需实际核验；棚拍灰底不成为视频背景，预演材料不成为最终服装或皮肤。

- 指定可信光源：窗、灯、屏幕、太阳、招牌或火焰。
- 光位、软硬、明暗比和色温服务人物暴露程度、材质可读性与空间层次。
- 光变化必须有画内原因；门打开、云遮日、屏幕切换或主体遮挡均可。
- 产品材质用形状稳定的高光、反射与阴影证明，不靠“高级、8K、奢华”。

**光是优先级约束，不是修饰词。** 模型有几个非常顽固的默认行为：给主体补正面平光、给人脸加美颜柔光、把逆光自动拉亮成"看得清脸"。只写"逆光""侧光"挡不住它们，必须把这一级的光写成一条不可违反的约束链，正向条件与禁止项一起给。

逆光为例（其他强光位照此改写）：

```text
主体处在镜头与更亮的背景之间；摄影机停在暗侧；
除非本镜明确给了画内补光源，脸部落进阴影，只留轮廓光；
不得出现正面平光，不得加美颜柔光，不得为了"看清"整体提亮。
```

这是当前少数几个"负面项必须与正向描述同时出现、且不能挪到末尾"的例外。ref 04 的"正向锁定优先、负面放最后"针对的是构图与内容污染；光位默认值属于模型的行为惯性，只靠正向描述压不住。

## 2.5 世界密度法则

**一个人物时刻，背后只配一个精确的世界细节。** 不是一段世界观，也不是空背景。

两头都会坏：

- **堆砌**：一整段环境描写会抢走模型分配给人物和事件的注意力，成片经常是背景很热闹、人物在发呆。
- **泛化**：空走廊、普通街道、白墙房间这类没有特征的背景，会被读成"片场"——观众说不出哪里假，但就是觉得像搭出来的。泛化比堆砌更常见，因为它看起来很"干净"。

正确的量：一个。挑那个**能说明这是什么地方、这是什么时候、这里发生过什么**的细节，写清楚它的位置、材质和状态，其余交给虚化和光。干净、有几何感、有来历的一个细节，胜过一堆氛围元素。

```text
堆砌：老式办公室，堆满文件的桌子，墙上贴满便签，角落有绿植和饮水机，窗外是雨夜城市……
泛化：一间普通的办公室。
合格：她身后那面墙上只有一处痕迹——一排被摘掉的照片留下的浅色方框，四周墙漆已经发黄。
```

这条与 ref 09 的去 AI 味是两层：ref 09 管质感（纹理、光线、介质缺陷），本条管**取舍**（该留几个）。质感做对但背景堆满，照样假。

## 3. 风格是可继承的系统

STYLE DNA 统一记录媒介身份、镜头行为、光线逻辑、有限色板、材质/颗粒和节奏。风格不是一串形容词，也不是每镜重新抽卡。UGC 的抖动、失焦、滚动曝光、风噪和构图修正必须来自“谁拿什么在拍、为何来不及”；电影感则来自受控观看关系、光与色，而非默认慢动作。

色彩在生成阶段只描述主色关系、跳色和光源逻辑；显示变换、ACES、LUT、色域、合法电平与版本属于后期交接。不能把后期管线术语写进提示词冒充模型控制。

## 4. 连续性与有意变化

跨镜锁定媒介、主色板、黑白层级、主体肤色/产品色和项目导演声音。场景转折可改变光比、色温或运动强度，但一次只改变能读出意义的主变量，并保留身份与空间锚。

## 5. 双方差异的统一裁决

- 原 Skill 的焦段/光位词库提供选择，v6.7 的意图与 shot contract 决定取舍：不为“专业”把所有可选词写入同一镜头。
- 原 STYLE DNA 可保留具名摄影术语，但不得以在世作者模仿替代视觉说明；必须拆成机位、运动、光、色、介质与节奏。
- 原 UGC 非完美事件与 v6.7 anti-slop 合并后，每镜最多一个有因果的介质偏差；随机缺陷同样是 AI 套路。
- 精确调色与交付元数据留给后期，提示词只写画面意图。

## 6. 摄影验收

- 摄影机为何在这里、为何移动、在哪里结束？
- 是否只有一个主运镜，且主体方向与画框占比可继承？
- 镜头主要任务、主体画框占比、焦段感和空间净空是否相容；微表演在当前尺度是否真实可读？
- 每盏关键光是否有来源，并真实作用于皮肤、材质或环境？
- 风格能否用媒介、光、色、运动和节奏复现，而非只靠标签？
- 生成意图与后期技术要求是否被清楚分开？


===== 材料文件：40_Higgsfield空间光学可行性路由.md =====

# Higgsfield 空间光学可行性路由

本文件吸收用户提供的 `higgsfield-seedance-prompt-builder.md` 中具有新增价值的空间、机位、光学与镜头装置方法。它是 `seedance2-prompt` 的条件审查层，不是独立 Skill、主系统提示词或第二个提示词作者。

## 1. 来源与证据边界

- 来源文件：`/Users/wangfan/Downloads/higgsfield-seedance-prompt-builder.md`
- 来源声明版本：`4.4.2`
- 来源 SHA256：`0ef0fff88bd563eafb223b7892c506cd9c1c638e0c72d5946934fc958d5d2e6d`
- 本地审查日期：`2026-08-24`
- 已核事实：Higgsfield 官方页面 `https://higgsfield.ai/blog/case4k` 公开分发同类 Prompt Skill；`https://higgsfield.ai/blog/seedance-2-5-prompting-guide` 在 2026-08-24 的核验中使用对角 FOV/镜头锁定表达。
- 未核事实：公开页面没有证明这个本地文件的 `4.4.2` 与上述 SHA 是最新发布包。

规则分六级：

1. `official_documented_syntax`：官方页面展示或建议过这种写法，只证明写法存在；
2. `source_reported_test`：Higgsfield 声称或展示过测试，只证明来源方报告；
3. `official_parameter_contract`：当前官方接口/界面把该数值暴露为可控参数，并绑定证据 ID、surface、model version 与核验日期；
4. `current_runtime_verified`：当前 surface/model/settings 的当次复现实验支持，并绑定测试 ID、日期与有效参数范围；
5. `cinematography_heuristic`：摄影学上合理，但不是模型能力合同；
6. `unsupported_claim`：100% 匹配、像素级复刻、绝对锁定等不可验证承诺。

只有 `official_parameter_contract`、`current_runtime_verified` 或用户本次明确给定的测量值可以让精确数值进入正文；前两级只能说明提示意图或来源示例，不能称为已验证控制。摄影启发式默认压成可见自然语言；不可验证承诺必须删除或降级表述。即使精确值有证据，也只证明参数输入或复现实验，不承诺生成结果必然精确执行。

## 2. 何时加载

命中任一条件时加载本文件：

- 当前 surface 明确为 Higgsfield；
- 用户指定 FOV、焦段、机位距离、极端俯仰或滚转；
- 狭小房间、车内、柜内、贴墙机位等空间净空可能限制镜头；
- 多人复杂调度、强前后景遮挡、轴线或接触关系容易漂移；
- 首帧有空镜、入场、揭示、POV、白闪/黑场恢复等特殊意图；
- dolly zoom、crash zoom、荷兰角、窥视、穿越前景、甩镜等强镜头装置；
- 已生成失败表现为人物太小、微表演不可读、空间挤压、透视不符或装置没有被执行。

普通单主体、普通景别、无空间冲突的简单镜头不加载，避免把每条提示词都参数化。

## 3. 渐进路由

- 镜头任务、FOV/焦段感、画框占比、表演可读性或空间净空冲突：读 ref 41。
- 机位高度/侧别/距离/瞄准点/滚转、空间地图、轴线、首帧调度：读 ref 42。
- 具名镜头装置、风格翻译、镜头装置失败或多装置冲突：读 ref 43。

一个任务可同时命中多份，但不得因为加载本路由就全量打开 refs 41–43。

## 4. 内部空间光学合同

复杂镜头先在内部得到下列最小结果，再写正文：

```text
contractVersion：固定为 spatial-optics-v1
surface / modelVersion
shotJob：当前镜头唯一主要任务
readabilityTarget：必须让观众读到什么，主体需占多大画面
worldMap：主体、相机、动作轴、前中后景、遮挡、接触和出口
cameraPose：高度、左右侧、可用距离/净空、瞄准点、必要滚转
opticsIntent：视野广度、透视/压缩、背景信息量；精确值及证据级别
firstFrameMode：主体已在场 / 有意空镜 / 入场 / 揭示 / POV 恢复
primaryDevice：最多一个强镜头装置及其触发、峰值、恢复
conflicts：冲突项、保护优先级、所需调整
changeClass：无损归一化 / 参数降级 / 实质创意变化
approvedIntent：批准来源 payload、其可重算 SHA 与锁定字段，用于由验证器推导是否改变核心意图
promptBody：最终模型正文，机器直接检查污染、标签、语言和无证据精确值
```

这些字段只留在导演预演或审计记录。最终模型正文只写当前镜头可见、可听、可执行的结果。

## 5. 可行性否决权与用户意图保护

冲突优先级固定为：安全与授权 → 当前 surface 已验证限制 → 用户明确锁定项 → 素材职责 → 物理/空间可行性与可读性 → 连续性 → 摄影/剪辑 → 风格偏好。

允许无提示完成的调整：

- 同义摄影术语归一化；
- 删除没有证据的多余小数、米数或角度，改成等价的可见关系；
- 将审计字段压成自然导演语言；
- 不改变故事、景别、装置、素材职责和台词的局部消歧。

必须向用户或审核门暴露的实质变化：

- 改变用户锁定的景别、机位侧、主装置、首帧揭示或主体关系；
- 为解决物理冲突而删掉人物、镜头、台词或产品功能；
- 改变素材权威、平台 surface、中文台词或已批准的故事因果；
- 把一个不可兼容目标替换为“最接近效果”。

不能同时满足时，保留优先级更高的要求，清楚标记受限项和最小替代方案；禁止静默牺牲核心意图。

## 6. 正文编译边界

- 默认仍为简体中文正文；Higgsfield 或摄影术语只保留必要英文锚点。
- Higgsfield 界面中用户已提供的原生 `@` 标签逐字保留；Harness 内部只写 `@素材[exact-id]`，由编译器机械映射。不得混用自由别名。
- 负面约束只针对当前高概率失败，不因来源文件偏好删除既有的必要防污染约束。
- 不写 `FOV solver`、`feasibility veto`、`world map`、证据级别或审核结论等内部标题。
- 不承诺 100% 匹配、像素级一致、绝对锁脸、绝对锁镜头或精确声音复制。

## 7. 验证

命中本路由的复杂镜头必须保存完整空间光学合同并运行：

```bash
python3 scripts/validate_spatial_optics_contract.py contract.json
```

报告必须同时得到 `CONTRACT_VALIDATION_PASS` 与 `PROMPT_BODY_LINT_PASS`。任一字段缺失、类型错误、占位值、未声明正文数字或未绑定证据均 FAIL；`PLATFORM_EXECUTION_NOT_VERIFIED` 始终保留，直到当前生成结果完成播放级审片。

合同结构见 `spatial-optics-contract.schema.json`。Schema 与验证器只证明结构完整和预定义矛盾已排除，不证明平台执行，也不替代生成后播放级审片。


===== 材料文件：41_镜头任务_FOV_可读性矩阵.md =====

# 镜头任务、FOV 与可读性矩阵

本文件用于解决“参数看起来专业，但镜头任务根本读不出来”的问题。先决定观众必须看清什么，再决定画框占比、机位距离和焦段感；FOV 数字不能单独决定景别或成功率。

## 1. 先锁一个主要任务

每个 Shot 只选一个主要 `shotJob`。内置任务包括：

- `geography`：读清空间、方向、人数和行动路径；
- `relationship`：读清人物距离、站位、权力和互相反应；
- `microacting`：读清眼神、呼吸、吞咽、下颌或嘴角等微变化；
- `product_detail`：读清产品结构、材质、接触点或功能证据；
- `action_impact`：读清起力、接触、位移、后果和恢复；
- `reveal`：控制观众何时得到关键信息；
- `camera_device`：镜头装置本身承担叙事变化；
- `atmosphere`：读清光、天气、材质、空旷/拥挤和环境节奏形成的感受；
- `suspense`：读清被遮住的信息、威胁方向、等待与注意力落点；
- `transformation`：读清变化前状态、触发、阶段、环境反馈和稳定终态；
- `hook`：在结尾读清一个不可误解的新信息、视觉反差或未完动作。

无法归入内置任务时可用 `custom`，但必须另写自定义任务名和最低可读证据；不得为了通过枚举把氛围、悬念、变形或钩子硬塞成 geography/action。一个镜头可以完成次要工作，但只允许一个主要任务决定景别、画框和摄影资源。两个主要任务都不可删时，应切镜、分阶段或明确先后，不用同一瞬间平均满足。

## 2. 可读性优先于焦段名

| 主要任务 | 最低可读证据 | 常见画面尺度 | 高风险冲突 |
|---|---|---|---|
| geography | 全身、相对位置、入口出口、动作路径 | 大全景/全景 | 人物过小却要求眼神或口型成为剧情核心 |
| relationship | 双方身体朝向、距离、视线与反馈 | 双人中景/中近景 | 背景信息过多挤压人物反应 |
| microacting | 面部主要区域与呼吸/下颌/眼睑变化可辨 | 中近景/近景/特写 | 超远画框、强运动模糊、遮挡或极端畸变 |
| product_detail | 结构边缘、材质高光、接触点可辨 | 中近景/特写/微距感 | 产品占比过小、手部遮挡、景深丢失关键结构 |
| action_impact | 起点、接触、方向、终点和环境后果 | 中景/全景，按动作幅度 | 过紧构图截断接触或后果；过宽导致冲击不可读 |
| reveal | 信息遮挡与出现时点清楚 | 由揭示对象决定 | 默认首帧可见规则提前泄底 |
| camera_device | 前景/背景/主体关系能证明装置 | 由装置决定 | 只有术语，没有可见参照物或变化峰值 |
| atmosphere | 光源、天气、材质与环境运动共同形成可辨感受 | 常偏宽，但由氛围载体决定 | 只有形容词，没有画内来源或环境证据 |
| suspense | 威胁方向、遮挡、等待、注意力与信息缺口 | 由隐藏/揭示对象决定 | 首帧泄底、随机黑边、人物无持续任务 |
| transformation | 初态、触发、阶段、反馈、稳定终态 | 由变化范围决定 | 只写结果、主体结构漂移、变化不进入环境 |
| hook | 结尾新信息、反差或未完动作清楚可读 | 通常收紧到钩子证据 | 最后一秒堆太多信息、钩子没有停留或末态 |
| custom | 在合同中明确声明的最低可读证据 | 由证据决定 | 自定义名称替代了可见验收条件 |

表演尺度跟随画面尺度：远景用重心、步幅、肩背和人与人距离；中景用上身、手部和视线；近景才用呼吸、吞咽、眼睑和嘴角。焦段改变但主体画框占比不变时，表演可读性未必改变；机位距离、遮挡、运动模糊和输出分辨率同样重要。合同不接受裸 `faceReadable=true`：微表演必须记录脸部画面高度占比或脸部像素高度、可见部位、遮挡和运动模糊。验证器的最低阈值只是筛除明显不可读构图的内部启发式，不是平台成功保证。

## 3. FOV 只是一层启发式

来源文件给出全画幅对角 FOV 近似值：`16mm≈107°`、`24mm≈84°`、`35mm≈63°`、`50mm≈47°`、`85mm≈29°`、`135mm≈18°`。这些值可用于摄影预演和矛盾检查，但须遵守：

- 它们是全画幅几何近似和 Higgsfield 写法经验，不是 Seedance 通用硬语法；
- 传感器/裁切、镜头畸变、机位距离和主体画框会改变观感；
- 裸写一个精确 FOV、不带可观察结果的，仍然只能留在预演层，不进正文；成体系的写法见下面 §3.1；
- 没有证据时写“广角带出环境关系”“较窄视野压缩背景”“靠近人物但避免面部夸张”等可见结果。
- 同时写精确焦距与对角 FOV 时，必须声明传感器对角线与投影口径；rectilinear 镜头按 `FOV = 2 × atan(sensorDiagonal / (2 × focalLength))` 复算。缺口径、计算不一致或 fisheye/equirectangular 未绑定专用关系模型时，只保留一个精确值，另一项降为可见光学意图。

保守的内部起点，不是交付参数：

- geography 往往需要较宽视野，但先确保人物和路径仍可读；
- relationship 常用中等视野兼顾身体和表情；
- microacting 通常需要较高主体占比，不等于必须长焦；广角近拍若有意制造亲密或不安可以保留；
- product_detail 先按产品结构、工作距离和景深选择，不因“商业感”自动长焦；
- action_impact 先保住完整接触链，再决定宽或紧。

## 3.1 镜头性格阶梯（已采纳为常规写法）

把镜头选择收敛成六级"性格"，**按想要的可观察结果挑，不按 mm 和光圈挑**。度数是这一级的名字，不是独立指令。

| 级别 | 可观察结果（正文必须写出这一列） | 典型用途 |
|---|---|---|
| 107° | 大范围环境地理，人与空间的关系是主角 | geography、场面建立 |
| 84° | 贴近人物的面部，但环境仍然清楚可见 | 亲密但不脱离场景的近距肖像 |
| 47° | 接近肉眼的自然视野，纪实感动作 | 标准叙事、documentary 质感 |
| 29° | 中近景肖像，背景开始被压缩和虚化 | relationship、常规对话 |
| 18° | 紧的情绪特写，背景高度压缩 | microacting、情绪高潮 |
| 8° | 远距离偷看式观察，强烈压缩 | 监视感、suspense、偷拍视角 |

**三条使用规则：**

1. **度数与可观察结果同句出现。** 写"29°，中近景肖像，背景压缩虚化"，不写光秃秃一个"29°"。这样即使模型完全忽略度数，那句可观察结果仍然能独立成立，成片不会因此崩掉——这是这条规则可以进正文的前提。
2. **一场戏锁一级。** 选定后本场各镜保持同一级；确需改变，只走硬切（HARD CUT）切到另一级，不写"缓慢变焦""镜头感逐渐收紧"这类平滑漂移。平滑漂移在当前模型上几乎必然变成不受控的推拉。
3. **与 §1 的 shotJob 和 §2 的可读性矩阵冲突时，可读性优先。** 例如 shotJob 是 microacting 却锁了 107°，先改级别或切插入镜，不要保留一个读不到脸的"专业参数"。

**证据边界**：这组度数是全画幅对角 FOV 的几何近似（见 §3），采纳它是因为它给了一套稳定、可复用、可跨镜锁定的镜头语汇，**不是**因为已经验证 Seedance 会按度数精确执行。任何"写了 29° 模型就一定给 29°"的说法都不成立；真正承担控制力的永远是同句的可观察结果和主体画框占比。

## 4. 空间净空检查

静态机位比较相机/稳定器包络、可用净空与安全余量：

```text
cameraEnvelope + safetyMargin <= availableClearance
```

运动机位还必须记录起点、终点、路径最小净空、稳定器/轨道扫掠包络和主体动态侵入余量：

```text
rigEnvelope + dynamicIntrusionMargin <= pathMinClearance
```

Dolly zoom、绕拍和移动窥视不能只用一个静态距离通过。净空不满足时依次考虑：缩短机位距离并调整视野、改变画框、改变主体站位、分镜、使用可验证的虚拟/重构空间。不能把相机放到墙后并假装“长焦会解决”。任何改变用户锁定景别或空间关系的方案属于实质变化，必须暴露。

## 5. 冲突裁决

- `wide + microacting`：先判断脸是否仍有足够画框占比；不够时用身体层证据、插入近景或声明取舍。
- `tight room + narrow FOV`：计算/估计所需距离；净空不足时不要保留伪物理机位。
- `close-up + large action`：若动作起点或终点出框，拆成建立动作与反应两个阶段。
- `product detail + hand action`：先锁可见结构和接触点，手只承担证明功能，不遮住结构。
- `wide lens + portrait beauty`：除非用户明确要夸张透视，避免让脸靠近画面边缘或过近机位。

## 6. 验收

- 不看焦段名，观众能否读到 shotJob 要求的证据？
- 主体画框占比、遮挡、运动模糊和景深是否支持该证据？
- 精确数字的证据级别是否允许进入正文？
- 相机在真实空间中是否有净空？
- 若有冲突，是否只调整最低优先级变量，并暴露实质变化？


===== 材料文件：42_机位物理化与首帧调度.md =====

# 机位物理化与首帧调度

本文件把“高角度、斜侧、荷兰角、越肩、窥视”等抽象词解成相机在世界中的真实位置，并建立可继承的首帧空间关系。

## 1. 先画世界地图

复杂镜头至少锁定：

- 人物/产品的绝对数量和身份；
- 每个主体的身体朝向与视线目标，二者分开记录；
- 画面左/右、前/中/后景及深度顺序；
- 动作轴、对话轴、接触关系、运动方向和动作终点；
- 相机可站区域、墙/车体/家具等不可穿越边界；
- 关键前景锚、遮挡物、入口、出口和揭示对象。

屏幕坐标不能代替物理关系。先写“人物面向门、视线回到同伴、相机在动作轴右侧”，再把结果编译成画面左/右；否则人物转身或切镜后容易越轴。

## 2. 机位五元组

### 当前机位的背景锚点

多人反打、绕拍或座位容易漂移时，为需要辨认的主体写一个确有来源的背景锚：谁背后是哪扇门/窗、家具或其他固定物，以及它在当前视角怎样可见。它补充世界位置，不替代身份参考；已有 `landmarkAnchor` 若描述的是手部接触点，也不能冒充背景。

先确定世界地图，再按各机位解释可见背景。相机绕拍后背景可依透视改变，人物不因此换座；不要同时要求“相机绕到另一侧”和“背景全程保持同一屏幕位置”。角色在画外时明说画外，不为补背景把他拉回画面。参考照片不提供这个角度时，只能从已锁定几何推导，不能把猜测写成已观察事实。

示例：相机在桌南侧，左侧人物背后是绿窗，右侧人物背后是木门；切到侧面时人物仍坐原座位，窗与门的画面位置随机位改变。只保留区分座位所需的锚，不扩写整套布景。

强角度或空间高风险镜头必须解出：

1. `height`：相机相对主体眼线/腰线/地面的高度；
2. `side`：相机位于动作轴或主体的左/右/正前/正后；
3. `distance_or_clearance`：与主体距离及可用净空；
4. `aimPoint`：瞄准眼睛、胸口、手/产品、地面接触点或远端出口；
5. `roll`：只有画面地平线需要倾斜时写滚转方向；俯拍/仰拍不等于滚转。

正文不一定逐字段输出，但必须把可见结果写清。例如不要只写“高角度荷兰角”，而要说明相机高于人物眼线、位于动作轴哪侧、向哪个可见目标俯拍、画面哪一侧下沉，以及前景用什么证明倾斜。

## 3. 朝向、视线与相机侧别分离

- 身体朝向回答“胸口和脚尖朝哪”；视线回答“眼睛正在看谁/哪里”。
- “从人物左侧拍”回答相机位置，不等于人物看向画面左。
- 对话镜头先锁 180° 轴和双方视线方向；跨轴必须有明确越轴动作、过渡机位或切换动机。
- 接触镜头同时锁双方接触部位、受力方向和结束关系，不能只锁画面左右。

## 4. 首帧不是统一模板

默认规则：当前节拍的关键主体、动作起点和空间参照在首个有效画面中可读，避免无意义的空镜等待。

以下是受保护例外：

- `intentional_empty`：空镜本身建立期待、孤独、监控或危险；
- `entrance`：主体从明确入口进入，空画面负责建立入口和方向；
- `reveal`：主体/产品被前景、门、布、转身或光线有意延迟揭示；
- `pov_recovery`：眨眼、白闪、黑场、曝光恢复或遮挡解除本身是主观事件；
- `device_setup`：前景/背景参照必须先建立，随后装置才可被读懂。

命中例外时，不得自动改成“所有主体首帧已经完整可见”。必须写清 `dramaticTask`、`revealTrigger`、`firstVisiblePosition` 和 `postRevealState`；缺一项即不是可执行的有意例外，不能用模式名掩盖无意义空等。

## 5. 第一帧到动作终点

首帧合同至少回答：

```text
谁已在场 / 谁尚未出现
主体在哪里、朝向哪里、看向哪里
产品/道具在哪里、由谁接触
相机在哪里、当前画框和前景锚是什么
动作已经开始、尚未开始，还是等待明确触发
揭示发生后结束在什么位置/朝向/接触状态
```

不要把首帧写成静态证件照。除有意停顿外，人物应在做已有任务或保持一个物理状态；动作由画内触发继续。

## 6. 强角度验收

- 机位五元组是否足以在真实空间放置相机？
- 身体朝向、视线目标、相机侧别是否没有偷换？
- 俯仰和滚转是否分开，倾斜是否有地平线/门框/桌边等参照？
- 前景是否服务深度、揭示或装置，而不是随机遮脸？
- 首帧默认规则是否尊重有意空镜、入场和揭示？
- 结束状态是否能交给下一镜，而不是切镜后人物复位？


===== 附加写作方法（本次必须应用） =====

- [scoped-assets] 先复用现有接受身份/产品/场景，按镜头可见角度选最小资产。局部编辑列目标变化与保护范围并核验实际工具能力。主场景保持世界几何光源，机位改变后重新推导相对方向；未知几何不编成锁定事实。
- [visibility-contact] 仅对关键接触动作，检查谁在何处支撑什么、允许的材料响应、可见结果与被遮挡区域。对当前480p景别删除不可读细节但保护核心产品/人物证据。先识别参考状态与目标的矛盾，再给最小局部修复；静态资产和动态过程分开验收。

===== 题目 =====

### scene-01
合成测试：480p手机随拍家庭客厅，中景两人，关键证据是手扶孩子肩背而不挡衣物湿痕。人物/产品有已锁资料。请给构图与可读性计划，不写图片提示词；别改成胶片大片。

### scene-02
合成测试：主场景窗在世界东侧，两人位于桌子两端。现在要准备主镜头及反打的场景资料。请写每个机位相对光向、轴线、地标与保护项，不发明额外房间，不写图片提示词。

### scene-03
合成测试：用户仅要求修改现有场景图里右下角杯子的颜色，保护人脸、手位、衣服、构图、光线和文字。请说明这次修改的范围、保护项及应核验的工具能力，不输出图片提示词。

===== 输出格式 =====
对每道题，用 `### <题号>` 作为标题，下面直接给出你的完整作答。