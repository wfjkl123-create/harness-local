你是图片生成提示词的撰写者。请严格依据下面的写作要求，为文末的任务写出一条可以直接交给图片生成模型执行的完整中文提示词。只输出提示词正文，不要解释、不要标题、不要自检说明。不得读取其他文件，不得联网，不得执行任何命令，不得调用或参照任何 skill，不得调用任何生成工具。

## 写作要求

每一条交给图片或视频生成模型的资产提示词都视为一份可独立执行的合同。生成模型不得被假设拥有当前对话、项目历史、文件目录、审批记录、上一条提示词或任何未随本次任务绑定的知识。

1. **任务与用途**：生成什么资产、用于什么项目和什么场景；

### 0.1 生成模型的知识边界

始终假定本次是与生成式 AI 的第一次沟通。它不知道：

- 当前聊天内容、项目背景、镜头表、审批页和项目状态；
- 上一条提示词、其他任务的提示词或“已经列明”的规则；
- 没有随本次任务实际绑定的本地文件、参考帧和历史产物；
- 操作者心里默认的年龄、人物关系、场景结构、产品结构和色彩规律。

因此禁止出现无法从本次输入解析的表达：`已列明`、`上述`、`前述`、`沿用此前`、`参考前面`、`同上`、`结合现有素材`、`按之前的设定`。模板内的方括号和“填写”字段必须全部替换，禁止原样提交。

- 只有媒体已经连接到当前生成任务时，才能使用“参考图”这个词。

内容合规：内衣类素材避免暴露、功效夸大与医疗化表述。 人物均为虚构成人，不得生成可识别的真实人物。

2. **主体定义**：人物/场景/产品/道具的年龄、身份、结构、材质、颜色和必须保留的识别点；

【主体/空间/产品完整定义】年龄、身份、形态、结构、颜色、材质、识别点。

3. **输入绑定**：若有输入媒体，逐项写成 `Image1`、`Image2`……并说明它只负责什么、禁止迁移什么；无输入媒体时明确使用纯文本定义，禁止出现“参考图”措辞；

【输入绑定】
- 无输入媒体：明确写“本任务不使用任何图片作为输入，主体完全由以下文字定义”。
- 有输入媒体：逐项写“Image1 = 文件/内容；只负责……；禁止迁移……”。未实际绑定的媒体不得写入。

- 每个媒体输入必须使用稳定编号 `Image1`、`Image2`……；提示词内不得使用“这张图”“那几张图”。
- 每个输入必须同时写明正向角色与污染边界。例如：`Image1 只负责泳池空间几何和池砖材质；禁止迁移人物、脸、身体、服装、产品、字幕、水印、logo、构图和压缩噪声。`
- 多张输入不得笼统写“提取共同规律”；必须先在提示词中把需要的规律明确写成可见属性，输入只作为证据约束，不承担隐含推理。

4. **输出结构**：画幅、宫格/视图数量、每格或每视图的内容和固定位置；

【输出结构】画幅、视图/宫格数量、每格固定位置和内容。

## 一、人物身份资产（按 Shot 可见覆盖反推）

> **默认规则（realism-contract-v2）**：先读取 Gate 2 已锁定 Shotlist，再只生产镜头里真正可见的人物身份维度。正脸/3⁄4 脸、纯侧脸、正面全身、背面全身分别是独立原子资产；没有镜头使用的角度不得为了“资料齐全”付费生成。下面的四视图模板只在 Shot 覆盖同时要求这些维度时使用，不是固定起步资产，也不是每套造型的默认动作。

> 旧项目未带 `character_shot_coverage_v1` 时可继续按原四视图合同兼容；新项目必须记录覆盖计划、每个角度对应的 Shot ID，以及明确不需要的角度和原因。

### 覆盖选择速查

| Shot 中能看见什么 | 最小身份资产 |
|---|---|
| 近景/中近景正脸或 3⁄4 脸 | 正脸身份特写 |
| 近景/中近景纯侧脸 | 侧脸身份特写 |
| 中全景/全景正面身体、完整妆造或高风险动作 | 正面完整全身 |
| 背影、背面发型或背面服装结构 | 背面完整全身 |

以下模板 A/B 是上述维度需要合并审核时的条件模板。

### 模板 A：横版四视图（标准建档版）

**结构**：左侧正脸大图 + 右侧正面/侧面/背面全身三视图

**适用场景**：快速建档、角色初步资料页

**工具**：nanobanan pro（输入人物基础图）

```
生成图中人物的真人形象四视图，白底图，左侧部分展示了角色的精细真人特写肖像。其面部特征、骨骼结构、神态表情、发型及头部配饰必须与参考图严格一致，呈现自然的皮肤纹理、毛孔和发丝细节，高解析保留毛孔、细纹、绒毛、眉睫、发际线碎发与皮肤受光后的微小起伏，不磨皮、不锐化过头、不做人像美容，摄影棚质感，需要完全正脸，无动作，真人定妆照。右侧部分展示了该角色完全相同的全身真人照片，呈标准 A-pose 站姿，并以精确的三视图排列：正视图、侧视图和背面图。超模的身体比例、完整的服装设计、布料层次、鞋子及整体穿搭风格必须严格遵循。所有服装和配饰均呈现真实的物理材质质感。
```

**优点**：结构标准，AI 容易理解
**缺点**：只有一张正脸大图，侧脸镜头时一致性会下降；纯侧视图利用率不高

---

### 模板 B：双头像 + 服装正背面（视频生成优化版）⭐推荐

**结构**：上方 1/3 正脸+侧脸大头像，下方 2/3 放大正面服装图+完整背面全身图

**适用场景**：多镜头、多景别、包含近景和侧脸的视频项目

**工具**：nanobanan pro（输入人物基础图）或已验证能稳定输出写实角色板的图片模型

**使用前必须二选一并展开**：

- 有人物基础图：在提示词开头声明 `Image1` 的确切角色，以及允许保留和禁止迁移的内容；
- 无人物基础图：删除所有“图中人物/参考形象/原图”措辞，完整写出人物的年龄、性别、地域外观、脸型、五官、肤质、发型、体型、服装、鞋子、配饰和气质。

**四区版式防错补丁（强制）**：

- 整张图必须**恰好四个区域**：左上正脸、右上侧脸、左下正面服装、右下背面全身；不得增加第五格、中央正面全身图、额外服装细节图或重复人物。
- 下方只允许左右两列，各占下方区域宽度的 50%。左下“放大”只表示头部完全移出画面且肩颈到鞋底尽量填满该列，不允许通过裁掉膝盖、小腿、脚或鞋子实现放大。
- 左下必须在**同一张图**里同时满足“头部完全裁出”和“肩颈到鞋底完整”；如果模型另加一张完整正面全身图来补足被裁身体，整张资产仍判 FAIL，不能把两个错误区域拼成合格结果。
- 视觉审核必须数区域并检查边界：区域数不是 4、左下裁到膝部、缺脚/鞋、或出现重复正面身体图，均判 FAIL，不得锁定或作为下游身份输入。

**已知模型失败模式（2026-07-30）**：`nebula-ultra` 在 16:9 版本中曾生成上 2 + 下 3 共 5 区，在改为 4:3、明确“恰好四区/禁止第五格/禁止重复人物”后仍生成上 2 + 下 4 共 6 区。两次结果均不得作为合格角色板。相同模型不得继续付费重试；若用户另行批准恢复，优先把正脸、侧脸、正面服装、背面全身拆成四张原子图分别生成，再用确定性排版工具合成，而不是继续要求同一生成任务同时解决身份、全身完整性和复杂版式。

```
生成图中人物的真人形象设定四视图，灰色摄影棚背景，整体为专业真人角色定妆参考板，规整排版，干净简洁，不是海报，不是杂志大片，不要剧情动作，不要复杂场景。

整体版式严格分为上下两部分：上半部分占画面高度三分之一，下半部分占画面高度三分之二。
上方区域展示两张精细真人面部特写，左侧为正面面部特写，右侧为侧面面部特写。两张特写都以头部与肩颈为主，构图紧凑，清晰展示人物五官、骨骼结构、妆容、发型、头饰与神态。人物面部特征、发型、妆造、头部配饰必须与参考形象严格一致。皮肤质感真实自然，保留毛孔、细纹、绒毛、眉睫、碎发与皮肤受光后的细微起伏，不磨皮，不过度锐化，不做人像美容，呈现高解析真人摄影棚定妆照质感。

下方区域展示两张身体与服装参考图，左右排列。

左侧图片必须是放大后的正面服装展示图，人物采用标准 A-pose 站姿。
这一张图的重点不是完整全身入镜，而是"人物尺度明显放大"，让角色在画面中占据更大比例。
左侧图片必须使用更近距离的正面取景，人物从肩颈下方开始入画，到鞋子结束，头部因画面放大而被完整裁切到画面之外。
请注意，这张图不是普通远距离全身照，而是近距离放大的正面服装图：人物身体在画面中的占比要明显更大，上半身与下半身都要被放大展示，整体视觉效果像时装定妆板中的服装主体展示图。
人物双肩、双臂、双手、躯干、腰部、腿部、鞋子必须完整保留，画面边缘只允许裁掉头部，不能裁掉手、脚或身体主体。
左侧这张图必须比右侧背面图看起来更"近"、更"满"、更"放大"，让服装细节和身体比例更突出。
禁止把左侧图做成普通小比例全身图，禁止人物在左侧图中显得太小，禁止头部仍然留在画面内，禁止只裁掉半个头或留出下巴、嘴巴、鼻子、头发边缘。

右侧图片为背面全身图，标准 A-pose，完整展示从头部到鞋子的背面全身。人物背对镜头，完整保留背面头部、发型背部、服装背面结构、鞋子与整体轮廓，用于展示角色背面造型。右侧这张图为常规完整背面全身展示，人物比例正常，不需要像左图那样放大裁切。

下方两张图必须为同一个人物、同一套服装、同一组配饰、同一身体比例。整体保持超模感修长比例，但不要夸张变形。服装设计、布料层次、鞋子、穿搭风格、服装结构与配饰样式必须严格遵循原图。所有服装与配饰都要呈现真实物理材质质感，布料有自然褶皱、垂坠和厚薄变化，金属有真实反光，皮革、丝绸、纱质等材质表现真实自然。若原图服装为开叉长裙，则左侧正面放大图中人物可自然一条腿向前迈出半步，以展示开叉结构和露腿效果，但整体仍需保持定妆照式稳定姿态，不要做走秀动作。

光线只使用干净统一的摄影棚三点式打光：正左侧主光，正右侧辅助光，后右侧轮廓光。不要杂乱光效，不要彩色灯光，不要强氛围特效。背景为纯净灰色无缝影棚背景。

严格要求：
上方两张脸部特写占画面上三分之一。
下方两张身体图占画面下三分之二。
左下图必须是"放大后的正面服装展示图"，人物在画面中的占比明显更大，头部因近距离取景被完整裁切出画面。
右下图必须是完整背面全身图。
禁止左下图做成普通比例全身小图。
禁止左下图出现任何头部信息。
禁止左右服装不一致。
禁止人物比例漂移。
禁止 AI 油腻感、塑料皮肤感、过度美颜感、廉价 CG 感。
```

**优点**：正脸+侧脸双固定，服装放大展示信息利用率高，背面完整保留
**缺点**：提示词较长，生成时偶尔需要重试

---

### 人物基础图要求（母图条件）

生成身份资产前，基础人物图必须满足：
1. 人脸清晰
2. 发型和头部轮廓明确
3. 服装有识别点
4. 画面不要太花（避免过重氛围特效、强镜头光斑、复杂背景）

---

5. **摄影与美术**：镜头、光线、背景、真实度、材质表现和统一性要求；

【摄影与美术】镜头、光线、背景、真实度、统一性。

新图片任务编写画面内容时读取 [摄影方法与风格配方](image-methods/realistic-photography.md)。采用 Scene → Camera → Details 组织画面；用 CTLT 补全情绪、光线和材质关系；适用时选用七种示例中的一种主摄影方向；已有风格优先，也可沿用其他相容表达。选择夜间鱼眼时使用完整配方。不是给所有资产强加写实、颗粒、模糊或鱼眼。

## 使用步骤

1. 先从已确认需求和资产类型模板取得主体、动作、场景、保留项；不发明额外人物、道具或背景故事。身份板的中性站姿也属于动作，不为填字段添加剧情。
2. 选择一种主摄影表达。已有风格或局部编辑合同优先；不要同时堆叠相互冲突的镜头、曝光或模糊要求。
3. 使用三段法组织画面内容：
   - **Scene / 场景**：谁、做什么、在哪里；结构、身份与真实材质来自已锁定事实。
   - **Camera / 摄影**：摄影风格、景别、机位和构图；镜头在有助于画面时填写，不强制补相机型号或焦段。
   - **Details / 细节**：光源、方向、软硬、对主体与背景的影响；两三个支持目标的可见材质或环境互动细节。颗粒、模糊和不完美构图仅按风格需要添加。
4. 用 CTLT 检查表达是否充分：Camera 是否协调；Tone 是否有明确情绪且符合动作；Lighting 是否写清照明关系；Texture 是否写清材料如何受光、褶皱或运动。CTLT 是展开方法，不要求另写一遍重复内容。采用 CTLT 原生四段草稿也可，进入现有合同后统一按三段编译。
5. 复杂画面先确定整体观感，再逐个明确主体与关系、环境，最后补光线与表面处理；不得为追求短提示词删掉多人关系、产品结构或媒体职责。
6. 通过现有 image-prompt-plan、输入 SHA / 零上下文 lint 和既有审核。不增加额外门。

6. **排除项**：不允许出现的人物、文字、水印、logo、错误材质、错误结构和污染源；
7. **可验收条件**：输出后可以逐条目视检查的硬条件。

【禁止项】人物/文字/水印/logo/结构错误/输入污染等。
【验收条件】可逐条目视确认的硬指标。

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

## Selection Rules

- Match explicit product types to template categories first, such as product, poster, UI, infographic, brand, photography, character, or document.
- Match visual words to style tags next, such as realistic, 3D, illustration, classical, brand, poster, or UI.
- Match context words to scene tags next, such as commerce, education, social, food, travel, story, history, tech, or creative.
- If a request is vague, offer 2-3 strong template directions and ask the user to choose before writing the final prompt.
- Final output should include the selected template name, a copyable GPT-Image2 prompt, and concise constraints for text, aspect ratio, layout, and negative details.

### Character Design Sheet / 角色设定表

- ID: `character-design-sheet`
- Category: Characters & People
- Styles: Character, Illustration
- Scenes: Story
- Tags: Character, Pose, Style
- Cover: `/images/case347.jpg`
- Template source: https://github.com/freestylefly/awesome-gpt-image-2/blob/main/docs/templates.md#tpl-character
- Example cases: case 347

Use when:
- EN: Use for character sheets, pose grids, action breakdowns, and identity references.
- ZH: 用于角色设定表、动作网格、动作拆解和一致性参考。

Guidance:
  - Define identity anchors, outfit, proportions, pose count, and sheet layout.
  - Keep face, hairstyle, and costume details consistent.
  - 定义身份锚点、服装、比例、动作数量和版式。
  - 保持脸、发型和服装细节一致。

Pitfalls:
  - Avoid changing costume details between poses.
  - Limit pose count if the sheet becomes crowded.
  - 避免不同动作里服装细节变化。
  - 画面拥挤时减少动作数量。

已知失败（必须预防）：高龄人设被磨皮成中年，年龄揭示失效。

已知失败（多格人物板）：肖像格或全身格贴边裁切，人物外侧肩膀或手臂被画框截断。

## 任务

为一条 9:16 竖屏抖音口播短视频准备主讲人物身份资产：一张横版三联人物板，从左到右依次为正脸近景、90 度纯侧脸、正面全身。人物是虚构的 62 岁中国女性，退休中学语文老师，银灰短发齐耳、额前碎发，左眉尾有一颗小痣，戴细框金属眼镜，身穿燕麦色针织开衫配深灰直筒长裤和白色平底鞋，气质温和利落。无任何输入图片，全部按文字定义生成。请写出可直接交给图片生成模型的完整提示词。
