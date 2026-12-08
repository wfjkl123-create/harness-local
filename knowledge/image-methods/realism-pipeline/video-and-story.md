# 分层真实感：进视频与剧情写法

静图容易作假，真正的检验是动起来。原作者没有单独的视频 Skill（评论区也有人指出），视频写法散在教程和两份 Skill 的结尾，这里集中整理。视频提示词正文仍由 `seedance2-prompt` 写，导演单仍按[视频提示词写作方向](../../prompt-writing-direction/README.md)确认；本页只提供原作者的写法要点。付费授权、480p、生成时出声音都不变。

## 图进视频时的绑定写法

给视频模型两张图：人物或产品的成图，以及场景图。逐张说清楚取什么。

- **整个场景**：`Use image 1 for the character. From image 2 take only the place.`
- **场景里的一个元素**：`From image 2 take only the exit door with the lamp above it. Isolate the door from everything else in that image: no corridor, walls, floor, ceiling lights, windows or handrails.` 然后写它在新场景里多大、多远。必要时加 `Ignore the door's size and framing in image 2: in this scene it is always a distant object.`
- **人物从自己的成图里保留什么、丢掉什么**（这一句必须写，因为成图是闪光灯拍的）：`Do not take its wall, floor, flash lighting, hard shadow or pose.`
- **原创和模仿剧情绑的是[第六层基调版](README.md#第六层基调定妆)**，不是闪光底稿：它的色调、颗粒和光感要模型继承，所以不再写“不取闪光”，只写不取它的纯色底和姿势。光由场景空景图给，提示词里不写光位。
- **人物要保留的识别点逐项写**，例如：`exactly her face, her skin tone, her full lips, her wet black hair, the purple sea-urchin spine halo around her head, the sea-urchin-shell armour laced with cord and the shark-tooth pendant.`
- **场景只作背景时**写：`In this shot the chamber is only soft, out-of-focus background.`

## 剧情：角色自己带着故事

原作者的“创意”主要在角色设计里，不在情节上：贵片测试（它靠什么干活、经历过什么、属于谁）、一个过去的痕迹、尊严而不是恶心。一个设计好的角色，只要一个动作就能讲出故事。见[设计工具箱](design.md)。

## 按秒写节拍

**用户写需求**（口语，越具体越好；原文：“If you have a specific idea in mind, describe it in as much detail as you can”），**由 AI 翻译成提示词**。用户只给一句话时，由 AI 补全节拍，再交给用户看导演单。

仙女例子：8 秒一镜到底，21:9，用户只说了“她拿着香在祈祷、在哭，一镜到底”。提示词结构：

1. 总述：时长、画幅、`one continuous shot, no cuts, no edits`。
2. 绑定：人物取什么、不取什么；场景只取什么。
3. 构图：景别、镜头焦段、机位高度、脸在画面哪一区、朝向、背景虚化成什么、焦点在哪、主光和轮廓光。
4. 运镜：`one slow, unbroken move`，具体怎么动，`Never cuts, never jumps.`
5. 节拍：0–4 秒低头闭眼，双手捧三根燃着的香在下巴下，烟绕过脸；下巴发抖、眉头皱起、嘴唇张开忍着不哭，呼吸哽了两次，一滴泪从闭着的眼里滑下。4–6.5 秒慢慢抬起湿润的眼睛看向上方的光，泪流到下颌，映着火光。6.5–8 秒又垂下眼，吞咽，抿紧嘴，把哭忍回去。
6. 质感和声音：`Natural skin, real tears, fine film grain. No glow, no beauty lighting. Sound: crackling flames, dripping water, her breath. No music, no dialogue, no text.`

情绪靠**可见的微动作**（下巴抖、呼吸哽、吞咽、抿嘴），不靠“她很悲伤”这类形容词。

外星人例子：25 秒三个镜头，在 6 秒和 13 秒硬切。故事弧线是：远处被发现 → 猛然醒来 → 第一次看自己的手 → 远处一盏灯亮 → 镜头转过去看见门 → 他自己漂出画面。AI 在翻译时补上了这些东西：

- **硬切时间点**和每个镜头的秒段。
- **用画面占比控制大小**：开头占画面高度的 1/8，切镜时不超过 1/6；门和灯合起来不到 1/20。距离写成 30 米、100 米。
- **镜头参数**：35mm 全画幅变形镜头、1.8x、T2.3；焦点从脸拉到近处的手，再拉回脸。
- **光的来源和变化**：环境光恒定、从不变亮；全片只有门上那盏灯会亮，亮了就一直保持。
- **物理状态**：漂浮而不是站着，脚下没有地；姿势放松且左右不对称，一条腿稍后、膝盖微弯，两肩一高一低，手臂不对称地垂着。
- **情绪限定**：`not fear, but confusion`。
- **运镜限定**：`The camera only turns: it does not travel toward the door and it does not zoom.`；结尾 `The camera stays where it is and does not follow.`
- **大量排除项**：没有气泡、没有发光、没有暗角、雾不能是灰的或乳白的。

## 草稿、挑选、定稿

原作者的做法：先出 4 条 480p 草稿（每秒 3 积分，共 96 积分）→ 用户说“第四条” → 把**同一条**定稿成 4K（224 积分），镜头、时间、眼泪、声音都和草稿一样。直接出 4 条 4K 要 896 积分。

在我们这里对应：默认 480p；多条草稿需要节点授权或整条片一次授权；用户从中选一条；升档或超分需要当前的明确要求和授权。不能把“超分”说成“同一条原生重渲”。

## 多角度和一致性

需要从多个方向拍同一个角色时，先出灰泥三视图（正面、背面、脸部特写放在一张图上），再把三视图合成成同一个地方、同一种闪光下的三张真实照片，交给视频模型，让它“从每一面都认得他”。这和我们现有的三视图资产做法一致，见 [character-image-default](../character-image-default.md)。
