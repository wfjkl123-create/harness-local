# Image Gen 资产图提示词实战模板：40+ 生活流短剧 Gate 2 v3

> 状态：`ACCEPTED_WITH_ONE_HUMAN_EXCEPTION`
> 来源项目：`projects/french-mesh-underwear-remake-001`
> Gate 2：15 张资产获用户批准；其中 14 张 clean-zero-context 独立像素审核 PASS，普通女主六区板为已披露且人工接受的例外，禁止作为正向模板。
> 默认生成路线：Codex `image_gen`，每项 1 张。

## 1. 使用边界

本文件用于后续同类人物板、场景九宫格、产品四区板、站位图和调度图。每次使用时必须重新填写当前项目参数，并假定生成式 AI 第一次收到消息。不得使用“上面”“同前”“已列明”“沿用之前”等隐藏上下文。

正向模板只来自本批 14 张独立 PASS 资产。以下资产不进入正向模板：

- `character-woman-lead-42-ordinary-v2r1`：实际六区；两张正面内搭一张露腹、一张覆盖腹部；独立审查 FAIL。只因用户明确要求使用而保留为项目内造型参考，不能作为合格角色板范例。

## 2. 每条最终提示词的固定合同

```text
【任务】写明资产类型、输出用途、画幅和唯一交付物。
【输入绑定】没有输入图就明确写“本任务不使用任何图片作为输入”；有输入图则逐张写 ImageN 只负责什么、禁止迁移什么。
【主体/空间/产品完整定义】把年龄、身份、结构、材质、颜色、固定物和识别点写全。
【输出结构】写死宫格数、每格位置、视角和内容。
【摄影与美术】写物理光源、背景、镜头、真实度和跨格一致性。
【禁止项】人物、文字、水印、品牌、结构错误、输入污染和本类常见失败。
【验收】只写肉眼可确认的硬指标。
```

生成清单同时记录：

```json
{
  "templateSource": "本文件的具体模板章节",
  "skillsApplied": ["实际使用的 skill 名称"],
  "selfContainedContextVersion": "1.0",
  "inputBindings": [],
  "generator": "codex_image_gen",
  "countPerAsset": 1,
  "autoRetry": false,
  "modelFallbackPlan": []
}
```

## 3. 模板 A：真人角色板，严格四区

适用：一个主要人物一张身份板。

```text
【任务】生成一张 4:3 横版、严格 2×2 等尺寸四区的真人角色板。只展示一名[年龄][国籍/地区][性别]原创角色；四区必须是同一身份。

【输入绑定】[写明无输入，或逐张写 ImageN 的身份职责和污染边界。]

【人物完整定义】[脸型、五官、真实年龄痕迹、肤色、发型、体型、服装每一层、鞋履与饰品。]

【输出结构】左上完全正脸近照；右上严格 90 度侧脸近照；左下完整正面服装全身；右下完整背面全身。严格只有四区；禁止第五区、第六区、重复正面、重复背面和同区多个身体。

【摄影与美术】中性浅灰无缝背景；统一中性柔光；真实皮肤纹理；脸、发型、体型、服装和鞋在四区一致。

【禁止】第二身份、年轻化、磨皮、不同内搭长度、腹部覆盖冲突、缺手缺脚、裁头、重复视图、文字、logo、水印、场景、商品。

【验收】严格 2×2 四区；一人一身份；正脸/侧脸/正面全身/背面全身唯一；服装层级和覆盖边界跨区一致；无人外文字。
```

已通过的完整项目实例：

- `projects/french-mesh-underwear-remake-001/workbench/asset-jobs-v2/imagegen-prompts/character-woman-lead-42-refined-imagegen-v3.txt`
- `projects/french-mesh-underwear-remake-001/workbench/asset-jobs-v2/imagegen-prompts/character-man-lead-42-imagegen-v3.txt`
- `projects/french-mesh-underwear-remake-001/workbench/asset-jobs-v2/imagegen-prompts/character-woman-extra-a-43-imagegen-v3.txt`
- `projects/french-mesh-underwear-remake-001/workbench/asset-jobs-v2/imagegen-prompts/character-woman-extra-b-40-imagegen-v3.txt`

## 4. 模板 B：同一场景九宫格，第九格正交顶视

```text
【任务】生成一张 16:9 横版、严格 3×3 等尺寸九宫格的写实空场景参考图。九格必须是同一处[场景名称]；不得出现人物或人形占位。

【输入绑定】[无输入，或逐张绑定场景几何/材质职责与污染边界。]

【统一空间】完整写出固定建筑、入口、出口、家具数量与方向、障碍物、路径、材料、颜色和光源方向。明确要求九格固定物数量和位置一致。

【九格固定机位】
1. 眼平广角正面定场。
2. 反打定场。
3. 左侧中远景。
4. 右侧中远景。
5. 入口方向中远景。
6. 后角广角。
7. 约 45 度高角度斜俯视，保留真实透视。
8. 材质近景。
9. 严格 90 度垂直俯视、正交投影的空间平面图；无透视汇聚、无斜俯视、无等轴测、无三维鸟瞰。

【禁止】九格不同地点、人物、人影、手、脸、人形图标、额外家具、文字、字母、数字、品牌、logo、水印、错误透视。

【验收】16:9；严格九格；同一空间；第九格为 90 度正交顶视；九格无人无字。
```

已通过的完整项目实例：

- `projects/french-mesh-underwear-remake-001/workbench/asset-jobs-v2/imagegen-prompts/scene-a-waterpark-bench-ninegrid-imagegen-v3.txt`
- `projects/french-mesh-underwear-remake-001/workbench/asset-jobs-v2/imagegen-prompts/scene-b-tropical-poolside-ninegrid-imagegen-v3.txt`
- `projects/french-mesh-underwear-remake-001/workbench/asset-jobs-v2/imagegen-prompts/scene-c-warm-product-closeup-ninegrid-imagegen-v3.txt`

## 5. 模板 C：服装产品四区板

```text
【任务】生成一张 16:9 横版、严格四区排版的写实服装产品资产图。画面只展示一件原创无品牌[产品名称]，不使用任何图片作为输入，产品完全由以下文字定义。

【产品完整定义】写明轮廓、腰口、前片、侧片、背片、下部结构、颜色、材质、连接边界、缝线以及明确不存在的结构。

【输出结构】左上完整正面；右上完整侧面；左下完整背面；右下局部细节。四区为同一件产品，比例、颜色、结构和缝线一致；完整入画，不裁切、不重叠。

【摄影与美术】纯白或极浅灰无缝背景，中性柔光，轻微接触阴影；独立平铺或不可见透明支撑；真实商品目录摄影。

【禁止】人物、人体模型、手、脚、穿着状态、衣架、包装、第二件产品、文字、尺码、品牌、logo、吊牌、水印、营销文案、身体效果、功效表达、结构漂移、随机颜色。

【验收】16:9；严格四区；同一产品；正/侧/背/细节完整；关键结构连续；无人无字无品牌。
```

安全措辞经验：产品单独展示时优先使用“服装产品资产图、服装内衬样板、服装配件样板、贴身下装结构样板”，并持续明确“无人、无穿着状态、无身体效果”。这不是规避规则，而是准确限定为中性的商品结构建档。

已通过的完整项目实例：

- `projects/french-mesh-underwear-remake-001/workbench/asset-jobs-v2/imagegen-prompts/product-padded-hip-shorts-imagegen-v3.txt`
- `projects/french-mesh-underwear-remake-001/workbench/asset-jobs-v2/imagegen-prompts/product-black-multihook-waist-trainer-imagegen-v3.txt`
- `projects/french-mesh-underwear-remake-001/workbench/asset-jobs-v2/imagegen-prompts/product-thick-hip-enhancer-imagegen-v3.txt`
- `projects/french-mesh-underwear-remake-001/workbench/asset-jobs-v2/imagegen-prompts/product-thin-unsupported-shaper-imagegen-v3.txt`
- `projects/french-mesh-underwear-remake-001/workbench/asset-jobs-v2/imagegen-prompts/product-french-mesh-garment-imagegen-v3.txt`

## 6. 模板 D：静态站位图

基础模板以 `knowledge/capabilities/overhead-blocking-diagram.md#模板-A-站位图` 为准，并追加本批修正规则：

- 人物圆标中心与家具边缘至少保持半个圆标直径，不能贴边。
- 站位图只允许短朝向三角；禁止任何运动路径或起止点。
- 视锥必须覆盖全部目标人物，不能只碰到编号边缘。
- 家具数量用“只有一张/只有两条”重复写入空间结构和验收条件。

通过实例：`projects/french-mesh-underwear-remake-001/workbench/asset-jobs-v2/imagegen-prompts/scene-a-position-map-imagegen-v3.txt`。

## 7. 模板 E：人物与摄影机调度图

基础模板以 `knowledge/capabilities/overhead-blocking-diagram.md#模板-B-调度图` 为准，并追加本批修正规则：

- 每一段人物路径都重复写“红色实线”，不能只在总则出现一次。
- 每一段摄影机连接都重复写“蓝色虚线”。
- 时间节点放在路径拐点外侧，不能遮住人物编号和家具。
- 对往返路径分别写进入箭头与离开箭头，不能依赖一条双向线。
- 若生成图局部线型偏差但方向仍可读，必须在审核页披露；不得把它写成完全符合。

通过实例：`projects/french-mesh-underwear-remake-001/workbench/asset-jobs-v2/imagegen-prompts/scene-a-blocking-map-imagegen-v3.txt`。

## 8. 复用前检查

1. 本次具体主体、空间和产品是否已经完整写入，而不是只改标题？
2. 输入图是否真实绑定，并逐张写明允许迁移与禁止迁移内容？
3. 宫格数量、每格位置和最后一格视角是否写死？
4. 人物是否只有一个身份，服装覆盖边界是否跨区一致？
5. 产品是否只有一件，且没有人物、品牌、文字和功效表达？
6. 站位图是否完全无运动路径？调度图的红/蓝路径是否逐段写明线型？
7. 验收条件是否能由肉眼逐条确认？
8. 失败或人工例外是否排除在正向模板证据之外？
