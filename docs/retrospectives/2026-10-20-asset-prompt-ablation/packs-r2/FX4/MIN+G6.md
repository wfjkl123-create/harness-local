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

## 任务

为一条 9:16 竖屏服装短视频准备开场状态图：同一位人物站在冬日街边，大衣六颗扣子全部扣合，双手插在大衣口袋里，正面半身构图，这是视频第一帧的状态，后续镜头才会解开扣子。Image1 是已接受的人物板，负责人物身份、发型和大衣款式。请写出可直接交给图片生成模型的完整提示词。
