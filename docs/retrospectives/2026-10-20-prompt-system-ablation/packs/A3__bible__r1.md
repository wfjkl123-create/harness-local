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


===== 材料文件：29_融合后的需求访谈与提示词编译系统.md =====

# 融合后的需求访谈与提示词编译系统

本文件深度合并原 Skill 的八要素、控制强度、素材编译、细节导演引擎，与 v6.7 的 interview、interview-short、prompt、prompt-short、Director Formula、intent-vs-precision 和 prompt compiler。目标不是把愿望润色成长提示词，而是把它编译成模型可执行、用户可验收的镜头合同。

## 1. 先识别用户，不先发问卷

- 无明确想法：给 2–4 个完整可选方向或先提一个小方案，允许“你决定”。
- 有粗略想法：只问会改变主体、结局、素材、时长、画幅或 operation 的缺口；已有答案不重问。
- 专业用户：原样保留其镜头、焦段、调度、表演和交付术语，只补遗漏，不把专业决定重新改写成大众选项。
- 单镜快速任务最多追问 3 个关键问题；复杂任务一批不超过 5 个。每问必须有默认值，回答“不知道”不能让流程停住。

## 2. 愿望到任务的统一编译链

```text
用户愿望 → 识别已锁事实与真实未知 → 判版本/surface/operation →
判 narrative/non_narrative → 形成观众会看到的 mini-treatment →
分配素材权威与控制强度 → 建立节拍/镜头合同 → 压成自然生成正文 → 验收合同
```

原 Skill 的八要素用于检查完整性；v6.7 Director Formula 用于排序。统一后先写“主体及本镜唯一变化”，再按风险补环境、摄影、光、声音、素材职责和约束。八项不是八栏表，缺乏作用的字段不硬填。

## 3. 精度由风险决定

- L1 自由生成：单主体、单动作、低连续性风险，写一条连续导演指令。
- L2 顺序导演：顺序重要但落秒不关键；单镜可有简单对白，用自然先后，多镜才用CUT。
- L3 时间轴：精确对白同步、音乐卡点、复杂并发、源时码或转场落点需要校准；人数或一句对白不自动触发。
- 只有用户实测、当前 UI、真实素材时长或必要交接支持的数字才进入正文；其余用可见结果表达，拒绝伪 FOV、速度、色温和百分比。

## 4. 内部合同与模型正文分离

内部保存版本、operation、权威矩阵、预算、状态和验收项。正文允许有助表演的简短情绪/目的，与事件行为结合；不出现 `L1/L2/L3`、长心理分析、审计标签和工作流字段。人物写作先执行 ref 28 的正向/反向/保真选择→事件主干→动机→删减重复微动作，再交 ref 39 检查；不得成稿后粘贴活人感后缀。

短提示词不是删掉因果，而是保留最小充分集：主体、唯一变化、动作终点、一个主摄影策略、动机光或声音、身份锁与最高风险约束。复杂提示词也不得用重复术语冒充控制力。

## 5. 双方差异的统一裁决

- 原 Skill 偏“直接产出最终中文成稿”，v6.7 偏“先访谈后编译”：信息已经充分时直接编译；关键未知会改变结果时才访谈。
- 原八要素强调覆盖，v6.7 强调意图与排序：覆盖服从意图；推进事件、表达目的、安排视听或保护事实都算有效职责，不要求每句另编一个失败风险。
- 原细节引擎允许补足微观导演选择，v6.7 要求不重问已知：不改变故事、品牌和资产事实的摄影/动作细节可自主补；身份、产品结构、权利、时长和素材缺失不得编造。
- 用户原话与平台标签优先保真；内部可以翻译成专业合同，最终不改变其已经明确的创作决定。

## 6. 编译验收

- 是否能用一句话说清开头到结尾“什么变了”？
- 每个问题是否真的改变结果，是否重问了已给信息？
- 每个关键名词是否落成可见动作、空间、声音或材质证据？
- 控制强度是否最低充分，正文是否混入内部字段？
- 去掉“电影感、高级、自然、震撼”等形容词后，任务仍可执行吗？


===== 材料文件：30_融合后的导演预演与故事系统.md =====

# 融合后的导演预演与故事系统

本文件融合原 ref 01 的脑内预演、场面调度、视听签名，ref 05/26 的素材与细节编译，以及 v6.7 Director's Read、directing-engine、storytelling 与 genre guides。它先决定“为什么这样拍”，再决定“怎么写”。

## 1. 先分叙事与非叙事

- narrative：人物选择、关系、信息或价值发生变化，按复杂度完成导演读解；简单单镜遵循 ref 28 最小事件合同，不强制展开所有字段。
- non_narrative：产品展示、材质变化、抽象视觉、环境氛围或功能说明，只记录具体用途、视觉变化与“不虚构人物戏剧”的拒绝项。
- 同一项目可有两种 lane，但每个 clip 只执行自己的 lane；产品英雄镜头不能被强塞心理戏，人物剧情也不能退化为漂亮产品转台。

## 2. 统一导演预演记录

叙事拍摄先内部回答本场目的、事件和结果，再按适用性补价值/权力变化、阻力/策略、潜台词、特有细节与俗套拒绝；没有掩饰需要，不硬造“压住的行为”。空间、轴线、触发、摄影动机和末态按风险取用。

这些字段不是输出模板。正文可以保留“想挽留但不敢说”的简洁目的，配合当前已有活动；不要为翻译心理而凭空增加擦盘两次的动作。权力变化通过确有作用的距离、站位或行为表达。

## 3. 一句意图统领完整设置

每场先写一句内部意图，例如“让观众比她早一秒意识到门不会再开”。镜头、焦段、调度、表演、光、声音、剪辑与时长都必须能回答“因为这个意图”。漂亮但不服务意图的技术删除。

- 亲密对话：减少覆盖与游走，让微行为可读。
- 权力冲突：用高度、距离、遮挡和静止差异编码变化。
- 揭示：先遮后显，让摄影机与人物共同发现。
- 决定：用一个不可逆的动作证明选择。
- 产品/变化：用受控摄影、材质光和明确前后态证明价值，不虚构戏剧。

## 4. 项目声音与戏剧弧线

项目选择一个功能性导演声音：观察自然主义、构成古典、运动直觉、表达风格化、亲密极简或图形形式主义。它约束全片常态的机位、运动、光比、色彩、表演和节奏；只有关键转折可有意打破一次。

多段故事先规划 open → rising → turn → climax → release 的趋势，但只从当前已接受素材编译当前 clip。未来弧线是意图，不得覆盖真实成片状态或授权当前镜头提前完成后续高潮。

## 5. 双方差异的统一裁决

- 空间/轴线与目标/潜台词按当前需求合并。正文可以用简洁目的引导演员，配合可拍事件；没有潜台词或冲突时标不适用，不为旧框架加戏。
- 原 Skill 倾向导演自主补细节；v6.7 要求不可替换细节：优先从用户故事和素材取证，允许创作时才补，并确保该细节改变表演或镜头，而非装饰。
- 类型指南只提供优先级，不提供套话；不得因“恐怖、广告、动漫”自动叠加一套固定镜头包。
- 不模仿在世导演或受保护工作室标签；用可执行的功能性声音描述替代。

## 6. 导演预演验收

- 开头到结尾是否有一个清晰可见变化？
- 每个摄影和光线决定是否有戏剧或展示动机？
- 人物目的、事件和结果是否可理解；阻力/策略仅在适用时核对；非叙事是否避免虚构心理？
- 特有细节是否来自本故事；仅在确有俗套风险时替换，不为验收制造一个被否决方案？
- 末态是否能被下一镜继承，而非在高潮后模糊结束？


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

- [intent-bridge] 在已有事实中提取交流对象、人物此刻目的、观众必须读到的变化及一个最容易误解的反例。逐项指向当前产物或实际媒体；已确认信息不重问，缺少会改变方向的事实才澄清。未锁定导演提议明确标为建议，不升格事实。
- [speech-performance] 台词原文/说话人使用单一来源，读法由当前交流目的与事件决定；反应有可见或可听触发。保留原活动，允许听者静止，不强制每句新增微动作。生成对白与外部原声音轨两种策略分别表达，不推断节点能力。

===== 题目 =====

### bible-01
这是合成测试：为一条家庭内衣剧情建立最小故事与人物资料。已知：女儿发现母亲隐瞒漏尿困扰，母亲怕被当成负担；产品在生活动作中给出可见证据。目标是观众先理解母亲的难堪，再理解女儿的体贴。不要建立长篇世界观，不写完整视频提示词。请明确还缺哪些高影响信息、哪些可以由导演建议，并区分事实与建议。

### bible-02
合成测试：有同一人物的两段。长期设定：母亲言简意赅，不愿显得需要照顾；第1段刚走路气喘，第2段坐稳后放松。人物图只管外貌，原声只管声音。请输出长期角色习惯、当段状态、交流关系的最小资料与取用规则，不写新剧情。

### bible-03
合成测试：已有当前locked人物资料和对白，用户只说‘这段不要过度讲卖点，保留家庭冲突、机位和视觉证明，缩短产品解释’。请先说明需要改什么、保护什么、哪种含糊才要问；不要重写整个故事或增加人物采访。

===== 输出格式 =====
对每道题，用 `### <题号>` 作为标题，下面直接给出你的完整作答。