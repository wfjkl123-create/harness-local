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

### Realistic Photography / 写实摄影

- ID: `realistic-photography`
- Category: Photography & Realism
- Styles: Photography, Realistic
- Scenes: Fashion, Commerce
- Tags: Photography, Realistic, Lens
- Cover: `/images/case377.jpg`
- Template source: https://github.com/freestylefly/awesome-gpt-image-2/blob/main/docs/templates.md#tpl-photo
- Example cases: case 377

Use when:
- EN: Use for portraits, street photos, product photography, and cinematic realism.
- ZH: 用于人像、街拍、商品摄影和电影感写实。

Guidance:
  - Specify camera distance, lens, light source, texture, background, and motion.
  - Use believable imperfections for documentary realism.
  - 指定机位、镜头、光源、质感、背景和动作。
  - 加入可信的小瑕疵增强纪实感。

Pitfalls:
  - Avoid over-polished plastic skin unless commercial beauty is required.
  - Add negative constraints for hands, text, and anatomy when needed.
  - 商业美妆之外，避免过度磨皮。
  - 需要时加入手部、文字、结构类负面约束。

已知失败（状态图）：画面中出现镜框、镜面或橱窗反射，形成画中画或重复人物。

## 任务

为一条 9:16 竖屏服装短视频准备开场状态图：同一位人物站在冬日街边，大衣六颗扣子全部扣合，双手插在大衣口袋里，正面半身构图，这是视频第一帧的状态，后续镜头才会解开扣子。Image1 是已接受的人物板，负责人物身份、发型和大衣款式。请写出可直接交给图片生成模型的完整提示词。
