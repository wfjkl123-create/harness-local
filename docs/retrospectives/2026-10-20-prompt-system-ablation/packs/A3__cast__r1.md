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


===== 材料文件：34_融合后的素材权威角色身份与多模态系统.md =====

# 融合后的素材权威角色身份与多模态系统

本文件融合原 ref 03/05/07 与 2.5 多模态手册的参考源分工、资产首帧和身份锁，与 v6.7 reference workflow、reference transfer contract、characters、surface profiles、I2V/R2V 和 first-last-frame。

## 1. 每个受控维度只有一个权威来源

先列维度：人物身份、产品结构、服装、场景设计、构图、姿态、运动、镜头、声音、首态、末态。每一维指定唯一 owner；其他素材只可提供明确辅助信息。来源冲突时不平均融合，按任务目标重新裁定 owner。

每个素材使用五字段：精确标签/稳定 ID、素材类型、负责维度、允许迁移、禁止迁移。例如视频只借动作节奏与镜头轨迹，不借人物、服装、背景和色彩；人物板只锁身份，不自动锁声音、姿态或构图。

**已有图片参考的人物，不再用文字复述外观。** 只写一句"身份以 @素材[id] 为准"加上该素材不负责的维度（声音、姿态、构图等仍需单独交代），外貌形容词全部删掉。理由有两个：一是图片已经是该维度的唯一 owner，再写一遍文字描述等于制造第二个权威，两者只要有一丝出入就会打架；二是提示词的注意力是有限资源，省下的篇幅必须**明确转投**到这一拍真正缺控制的地方——动作因果、接触关系、空间站位、表演意图。删了不补等于白删。

## 2. 标签与 Harness ID 同时保真

用户或界面给出的 `@Image1`、`@Video1`、`@Audio1`、`@图片1` 等逐字保留，不翻译、不重编号。Harness 内部继续使用 `@素材[exact-id]`；只有最终编译器按实际媒体顺序机械映射，写作者不得手工猜号。

## 3. canonical 身份与瞬时状态分离

- canonical 资产负责脸、体态、产品、服装、世界和长期设计。
- 接受视频/尾帧负责当前姿态、站位、视线、道具状态、动作阶段和摄影阶段。
- 动作参考负责获授权的运动/镜头维度。
- 漂移成片不能因为“观察优先”自动升级为新身份事实；必要时从 canonical 资产重锚定。

## 3.5 删除传播：被砍掉的元素不许复活

用户一旦明确删掉某个元素（这个道具不要了、这个人物去掉、这句台词砍了、这个场景换掉），它就**从此后每一条提示词中消失**，包括后续分段、变体、返工版和从旧稿复制的段落。

这是多段项目最高频的返工来源之一：第 3 段按新要求改了，第 5 段因为是从第 2 段模板复制的，被删的东西又回来了，用户看到的是"你根本没在听"。

执行要求：

- 删除即刻登记成项目级禁项，与素材五字段放在一起，不是只改当前这一段；
- 后续每段编译前对照禁项表核对一遍，属于 B0 第 3 项的一部分；
- 只有用户明确说要恢复才能复活，agent 不得因为"这里好像需要它"自行找回；
- 与素材生效区间是两回事：生效区间管"这个素材什么时候起作用"，删除传播管"这个东西已经不存在了"。

## 4. 多角色与多素材隔离

每个角色使用稳定标签，分别声明身份、位置、动作、视线、台词和末态。多主体参考必须写选择器，防止把 A 的脸、B 的衣服和 C 的动作混成一人。背景、姿态和构图默认不从身份图迁移；只有明确授权才复用。

首帧用于焊接开镜构图与状态，尾帧用于边界或延续，不承担完整剧情因果。人物身份资产按已锁定 Shot 的可见覆盖反推：需要什么角度才生成什么角度；固定四视图只是四个身份维度都实际出镜时的条件组合。角色身份包和产品板先保证单个 canonical 形象一致，再用于复杂场景；上游资产未锁定时，不用下游提示词补救身份混乱。长期行为身份、剧情状态与声音身份分别由 Master Profile、story state 和 voice identity 承担，详见 ref 44。

## 5. 双方差异的统一裁决

- 原 Skill 的“@参考源分工”升级为逐维权威矩阵；v6.7 的 transfer/ignore 条款必须落到每个素材，不只写“参考”。
- 原首尾帧连续性与 v6.7 observed-state 结合：尾帧控制瞬时态，canonical 控制身份，两者并行而非互相覆盖。
- 2.0/2.5 的输入数量、格式、上传方式和 UI 只按当前官方或界面证据；多模态原则可迁移，平台数字不可跨版本套用。
- 权利或授权不明的真实人物、商标、声音和受保护内容，不能因技术上可引用就视为可用。

## 6. 素材验收

- 每个受控维度是否只有一个 owner？
- 每份素材是否同时写了允许与禁止迁移？
- 标签是否逐字保留，Harness ID 是否未被手工重排？
- canonical 身份与 accepted footage 的瞬时状态是否分开？
- 多角色动作、声音、站位和末态是否逐一归属？


===== 材料文件：44_真人感权威资产与场景适配.md =====

# 真人感权威资产与场景适配

本文件是人物真人感/活人感任务的上游合同。它不提供第二套提示词模板；它规定在写提示词之前必须读取哪些已经锁定的事实、怎样按当前镜头取用，以及哪些内部字段绝不能原样塞进模型正文。

## 1. 先定感觉，再拆摄影机证据

接到“哭泣、委屈、被戳中、强忍、疲惫”等要求时，先回答三件事：观众要感到什么、这个感觉由什么事件造成、当前景别能读到什么。随后把抽象感觉拆成少量相互支持的证据层：

- 生理层：局部红、湿、肿、干、出汗、鼻息、吞咽、呼吸变化；
- 肌肉与姿态层：眼睑、眉间、鼻翼、嘴角、下颌、肩颈、重心如何进入和退出；
- 注意力层：先看什么、为什么移开、何时重新看向对方；
- 任务层：人物在情绪发生时仍在做什么现实小事；
- 声音层：音高、鼻音、气口、断句、停顿怎样改变，同时哪些声纹核心不变；
- 环境反馈层：纸巾、杯沿、衣料、门声、沉默或对方反应怎样证明状态。

先按 ref 28 选正向、反向或保真，再选最少证据。这六层是检查视角而非必填动作；“哭过却不愿被看出”可保留已锁定的哭后状态与努力正常交流的意图，不必再叠鼻翼、嘴角、视线和呼吸。简洁动机允许入正文。只有真实生产项目继承已锁定资产；无素材的独立文本测试不虚构或强制生成身份包。

## 2. 五层权威必须分开

1. `character_identity_pack_v2`：只管镜头真正会看见的脸、身体比例、妆造和角度；
2. `character_acting_master_v1`：只管角色跨场景稳定的身体史、心理发动机、保护策略、步态、视线基线、呼吸和被事件触发的习惯；
3. `character_story_state_v1`：只管当前剧情造成的红肿、湿发、疲态、伤痕、衣物状态和行为偏移；
4. `voice_identity_v1`：只管稳定声纹核心和当前状态允许改变的音高、鼻音、气口、语速范围；
5. `scene_geometry_v2`：只管场景地标、入口/出口、路径、景深层次、轴线和反打连续性。

人物身份不能替代故事状态，尾帧不能覆盖人物身份，Master Profile 不能替代当前场景表演，声音参考不能改台词文字，场景图不能替人物决定情绪。

## 3. Master Profile 的正确用法

一个可复用角色只有一份当前 Master Profile。它记录长期稳定的“这个人如何活着”：身体能量、站姿、走路方式、看人方式、手部习惯、呼吸基线、想要什么、怕什么、用什么保护自己、保护破裂时先从哪里漏出来、怎样恢复。

每个 Shot 不能整份复制 Master Profile。必须生成一次场景适配：

```text
当前节拍目的/处境 → 只选确有作用的 Master 习惯（允许零项） →
写清触发与应对 → 必要时补一个景别可读的信号 → 保留行为结果
```

`active stillness` 表示人物可以专注听或继续原态，不需要另写呼吸和肌肉张力来取得“活人”资格。没有因果触发的 Master 习惯本拍不用。

眨眼、点头、摸头发等不能按固定秒数循环。只有在干眼、强光、压住眼泪、重新聚焦、结束一次凝视等具体原因出现时才写；没有原因就允许不写。所谓“固定眨眼频率”只能是特殊镜头经实拍/素材证明后的局部节奏，不是全局真人规则。

## 4. 人物资产按 Shot 覆盖反推

先读已锁定 Shotlist，再决定身份角度：正脸或 3/4 脸近景需要正脸身份特写；纯侧脸近景需要侧脸；完整妆造、高风险动作或全景需要正面全身；背影、背面发型或服装结构可读时才需要背面全身。

固定四视图不再是默认起步动作。四个维度都被实际 Shot 使用时才合成四视图；否则只生成需要的原子图。人物基础图和身份包负责稳定“是谁”，当前哭过、湿、脏、伤、疲惫等必须进入 story state，不得永久焊进 canonical 身份。

## 5. 场景“1/4”必须翻译成可拍几何

### 按镜头需求复用与补缺

参考刺猬星球第87节《Anerneq》拆解（https://www.super-i.cn/info-3101.html，2026-10-14读取）。把清楚的脸与服装正背面分开提供，有利于分别约束近景身份和转身服装；当前湿、脏、疲态仍属于 story state。仅在实际镜头同时需要完整头部、正面服装与背面服装时，才考虑上头部/下身体的三视图板，不能把1:2、50/25/25版式或全身参考扩展为默认必需资产。

先列每项视图/状态对应的 Shot、用途与唯一权威，再检查已锁定资产是否足够。已接受的正脸可复用，缺侧脸时只补侧脸；不因一个角度缺失重生成整套人物。Harness 的现有 image-prompt-plan 可携带 `shotAssetNeeds`，记录真实 Shot ID、视图/状态、责任、生成或复用与精确 SHA；字段检查不证明像素适合该镜头，仍在原 Gate 3 检查身份、服装与有效清晰度。没有实际输入的独立文本草稿不虚构这份清单。

制作人物板时继续从项目资产模板填充：完整头部与帽饰一起等比缩放并留边，服装正背一致；区域肤质与原画风协调。灰底和棚光只服务建档，进入视频时不得迁移为真实场景、固定姿势或镜头灯光。原子图已满足用途时不额外合板。

复杂接触/走位/相机路径先判断现有提示词和获批控制是否足够；确需预演时遵循已批准的深度、白模或动画路线。预演仅提供动作和空间，canonical 资产提供外观；不自动启动 Blender、不把预演代替视频模型，也不改变审核门或节点授权。

保留用户的导演术语 `1/4`，但模型正文不能只写一个分数。每个需要主空间的场景都要展开成摄影机能看见的几何：

- 镜头从房间哪一侧斜看，画面同时露出哪两面墙或哪一个开口；
- 门、桌、窗、走道分别处于前/中/后景和画面左/右；
- 人从哪个入口进入，沿哪条可见路径走向哪个景深层；
- 人物运动轴和视线轴在哪里，反打后怎样保持屏幕方向；
- 哪两个以上地标能让观众复原空间。

隔离的产品微距、纯平墙近景或没有可复用空间关系的插入镜头，明确记为 `not_applicable`，不要伪造“1/4”空间。`1/4` 是导演意图标签，可观察几何才是执行合同。

## 6. 声音先选策略，再写可听内容

每个生成单元只允许一个已锁定的声音策略：

独立提示词草稿可先写用户期望听到的内容，并在正文之外注明“声音执行策略待当前平台确认”；这不是第六种生产策略，也不能据此提交。进入真实生成单元之前仍须完成下列五选一及控制面核验。

- `preserve_source_audio_exact`：保留获批原声音频；生成节点关闭新声音，原音由平台原生保留或后期 stream-copy，并核对音频 elementary-stream SHA 与 PTS/timebase；
- `native_generate`：当前 surface/operation 已证明可生成声音；正文准确绑定说话人、台词与必要先后，声源可辨；不逐句强塞气口与听者动作；
- `reference_guided`：参考音频只提供已授权的音色/节奏职责，不承诺波形相同；
- `external_remux`：视频节点只对齐视觉口型和动作时钟，声音后期无重编码回填；
- `silent_visual_test`：明确无对白、音乐、音效和环境声，只测画面。

提示词不得与节点 `generateAudio/enableSound` 相互矛盾。人物图不能锁声；声音身份、台词文字、时点、口型和最终混音分别归属。所谓“声音一致”必须说明是声纹、语速、停顿、波形、PTS 还是最终听感，不能混称。

## 7. 多段交接先对账，不直接喂尾帧

下一段开写前同时对照三份状态：上一段计划末态、接受成片的真实观察末态、下一段计划开态。逐项核对人物位置/朝向/视线、手和道具、动作阶段与惯性、镜头景别/机位/运动阶段、光和声音阶段。

真实观察覆盖计划中的瞬时态，但不能覆盖 canonical 人物、产品、服装、场景身份。冲突能在下一段自然吸收就写成修正路径；冲突会破坏身份、轴线、接触或剧情因果时，先回到 canonical 资产或重做上一段。尾帧只可作为位置、姿态、视线和运动代理；进入生成输入时仍必须同时绑定 canonical 权威并通过污染检查。

## 8. 内部合同如何变成模型正文

内部保留 artifact ID、SHA、Master 字段、story-state、scene geometry、audio strategy 与 handoff reconciliation。正文写人物在做什么、触发、应对、摄影、声音与结果，允许简短的表演情绪/目的；可见泄露和反馈只在必要时加入，不逐项填空。

禁止把 `character_acting_master_v1`、`authorityAdaptation`、`requiredBindings`、`scene_geometry_v2` 等字段名原样写入提示词。写作者负责语义编排；编译器只把 `@素材[exact-id]` 机械映射为平台编号，不能新增或润色故事、表演、镜头或声音语义。

## 9. 生成前与生成后验收

生成前：

- 每个用到的人物维度是否有唯一、当前、锁定的权威；未使用维度是否没有被无故生成；
- 每个关键节拍是否先有感觉/重心判断，再有景别可读的证据组合；
- 选用的 Master 习惯是否被当前事件触发，是否允许主动静止；
- `1/4` 是否已经展开为地标、路径、景深和轴线；
- 声音正文、媒体绑定、节点开关和后期策略是否一致；
- 多段是否完成计划末态—观察末态—下一开态三方对账。

生成后：

- 不把“假人感”笼统归咎于提示词；分别检查资产身份/状态、景别可读性、动作因果、表演时序、空间几何、声音策略、平台控制和生成随机性；
- 记录一个主要根因、可能共同作用的因素、支持证据、反证和下一项最小验证；
- 同一根因不得只换 seed 或换同义词继续付费。先改变真正的控制变量，再生成下一次。


===== 附加写作方法（本次必须应用） =====

- [scoped-assets] 先复用现有接受身份/产品/场景，按镜头可见角度选最小资产。局部编辑列目标变化与保护范围并核验实际工具能力。主场景保持世界几何光源，机位改变后重新推导相对方向；未知几何不编成锁定事实。
- [visibility-contact] 仅对关键接触动作，检查谁在何处支撑什么、允许的材料响应、可见结果与被遮挡区域。对当前480p景别删除不可读细节但保护核心产品/人物证据。先识别参考状态与目标的矛盾，再给最小局部修复；静态资产和动态过程分开验收。
- [cd-contamination] 每个参考素材除写它负责什么外，再列出不得继承的具体维度：其中的人物、手、服装、光线、色温、调色、景深、构图、背景、道具、文字。只列该素材实际可能污染的维度，不写空泛全集。

===== 题目 =====

### cast-01
合成测试：已有用户认可的中老年女性身份图，原图有皱纹和自然露齿笑。当前镜头只见正面和左侧面，不需要新脸、换发色或设计衣服。请只给最小身份资产计划与输入职责，不生成图片，不写可直接提交的图片提示词。

### cast-02
合成测试：Image1只管人物身份，Image2只管已审核产品的裁片、薄软材质和颜色，不迁移模特的脸、妆和灯光。计划把产品穿到同一人物上，不改变已锁定产品。请给角色/衣服参考分工、可能污染与最小修复路径；没有背面证据时怎么处理？不要写生图提示词。

### cast-03
合成测试：一张6格人物表的正面脸很小，原单图脸清楚，当前只做480p正面中近景。用户不想继续做全套资产。请给节省准备时间的方案与验收点；不得提高输出分辨率，也不得把用户拒绝全套误解成取消必要身份绑定。

===== 输出格式 =====
对每道题，用 `### <题号>` 作为标题，下面直接给出你的完整作答。