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

## 五、场景资产（九宫格多角度）

### 结构

前 8 张：场景不同角度（正面、反打、左侧、右侧、入口、角落、俯视局部、关键道具近景）
第 9 张：平面布局图（门/窗/桌/人物动线）

### 步骤 1：描述场景需求

先告诉 AI 你要什么场景，例如：

```
我要一个旧公寓室内空场景，用于悬疑短片。场景要真实、安静、压抑，不要恐怖片式夸张布景。空间里需要有客厅、玄关、旧沙发、茶几、窗帘、半开的房门、散落文件、老照片、台灯、鞋柜和一些生活痕迹。整体感觉像一个人刚刚离开不久。
```

### 步骤 2：接上场景模板

下面是编译模板，不是第二轮对话指令。必须把第一步的场景想法完整填入所有字段，逐格写清 1–9 格内容，再把得到的单条完整提示词提交给生成模型。

```
按照以下模板结合我想法给我一套场景提示词。
[场景名称]空场景：《[项目名]》
生成一套 [场景类型]空场景设计参考图，整体采用[风格]电影美术风格与影视级场景设计语言，建筑可视化与短剧场景设计结合，完整展示[空间元素列表]。画面中不要出现任何人物、路人、人影、背影、人体剪影、手、脸。
场景设定为[剧情背景描述]。整体气质[气质关键词]。以[视觉核心]作为视觉核心，重点展示[关键细节]。场景采用[空间类型]设计，[材质/灯光/色调描述]。空间包含[功能区域列表]。整体空间真实合理，不要[排除项]。时间设定为[时间]，[光线描述]。画面具有 [胶片/色彩风格]，[色调关键词]，[质感关键词]。
采用 3×3 九宫格布局：
[视角1描述]
[视角2描述]
[视角3描述]
[视角4描述]
[视角5描述]
[视角6描述]
[视角7描述]
[视角8描述]
场景平面布局图，标注[所有功能区域和动线]
[英文风格标签列表]

Negative Prompt：人物、路人、人影、背影、人体剪影、手、脸、[其他排除项]、卡通、二次元、游戏场景、过度梦幻、廉价影楼、塑料质感、文字错误、水印、logo、字幕、高饱和霓虹、赛博朋克。
```

### 步骤 3：让 AI 输出完整场景提示词 → 用 image2.0 生成

**生成工具**：image2.0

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

### Architecture & Space / 建筑与空间

- ID: `architecture-space`
- Category: Architecture & Spaces
- Styles: Architecture
- Scenes: Travel, Commerce
- Tags: Architecture, Interior, Map
- Cover: `/images/case331.png`
- Template source: https://github.com/freestylefly/awesome-gpt-image-2/blob/main/docs/templates.md#tpl-architecture
- Example cases: case 331, case 11

Use when:
- EN: Use for interiors, architecture renders, city maps, spatial plans, and environment concepts.
- ZH: 用于室内、建筑表现、城市地图、空间规划和环境概念图。

Guidance:
  - Define viewpoint, scale, material, lighting, and spatial function.
  - For maps, specify landmarks, labels, border decoration, and visual accuracy level.
  - 定义视角、尺度、材质、光线和空间功能。
  - 地图需要指定地标、标签、边框装饰和准确度。

Pitfalls:
  - Avoid impossible perspectives unless the output is conceptual.
  - Lock map label language and relative placement.
  - 概念图之外要避免不合理透视。
  - 锁定地图标签语言和相对位置。

## 任务

为一条 9:16 竖屏生活方式短视频准备场景资产：一张 2×2 四宫格，展示同一间客厅的四个视角（从入口看向窗户、从窗户看向入口、从沙发看向电视墙、从电视墙看向沙发）。客厅约 20 平方米，南向一扇落地窗，下午 4 点暖色斜阳从窗户射入；浅灰布艺三人沙发靠北墙，原木色圆形茶几位于沙发正前方，电视墙在南侧窗户东边，地面为浅橡木地板。画面中没有人。无任何输入图片。请写出可直接交给图片生成模型的完整提示词。
