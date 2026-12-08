# 电影方法工具：按当前问题取用

本库承接用户于2026-10-26选定的12项方法和D1–D12处理。后续用户明确要求四份Skill全部完整合并、不是摘要融合：剧情、表演、打斗、Anamorphic已作为[完整正文模块](~/.codex/skills/seedance2-prompt-skill/references/cinematic-playbook/full-skills/README.md)进入我们现有Skill，59篇全文及4份原附件完整保留。命中对应工作时通读原版入口和必要配套，既有中文专题作导读，不取代原版方法。

视频正文仍由现有 `seedance2-prompt` 编写，图片正文仍按P13及现有模板/风格入口编写。完整模块位于canonical Skill内部，进入已有引用与树指纹；本页只路由，不另存一套正文。完整纳入不要求每个任务读取全部59篇；专业方法的选择与使用由助手完成。

原创剧情的台词改写、人物表演或“真人感／活人感”优化，结合[已确认的用户偏好与案例](user-calibration.md)处理；当前项目的明确要求与锁定内容优先。

| 当前需要 | 读取位置 |
|---|---|
| 原创剧情结构、审稿、写稿、共写 | [剧情完整METHOD](~/.codex/skills/seedance2-prompt-skill/references/cinematic-playbook/full-skills/higgsfield-prompt-engine/METHOD.md)，ref30接现有执行 |
| 人物表演、对白、眼神、人物目的与听者反应 | [表演完整METHOD](~/.codex/skills/seedance2-prompt-skill/references/cinematic-playbook/full-skills/higgsfield-acting-skill/METHOD.md)，refs28/39/44接现有执行 |
| 打斗编排、招式名翻译、截拳道或咏春 | [打斗完整METHOD及56篇原目录](~/.codex/skills/seedance2-prompt-skill/references/cinematic-playbook/full-skills/higgsfield-fight-scene/METHOD.md)，ref32接现有执行 |
| 人物选角、造型比较、按需身份视图 | 所有人物图先按[现行默认方法](../image-methods/character-image-default.md)，视图按用途选择；原创可选增强仍按需选择 |
| 发丝/皮肤/衣料分别给参考、局部改图、重打光或换机位 | [现有图片方法](../image-methods/scene-coverage-and-local-edit.md) |
| 人物图、产品图的默认做法（形状、身份、材质样片、平淡闪光照）、原创生物、七段式空场景、视频绑定的职责隔离与按秒节拍（2026-11-22 用户采用为默认） | [分层真实感](../image-methods/realism-pipeline/README.md)；图片正文仍走P13 |
| 生成前置（道具分状态、文字与屏幕内容做成图片、站位坐标图、服装独立资产）、物理因果段、动物动作组合、四拍与短剧结构（2026-11-17 候选方法，未验证） | [13 号补充卡第二部分](../replication-library/workflows/13-frame-lock-rewrite-and-preproduction.md#第二部分生成前置原创广告可选)；原片改写写法见同卡第一部分 |
| 剧情带货短片：资产编号与引用、抽象词改物理描述、提示词不放例句、段间衔接（截图站位、去人留景）、台词密度、同类道具错开、身高与尺寸表、运镜起止点；人物一致性补充（剧情状态做成图、文字只做索引、说话方式、场景坐标物、表情资产）（2026-11-17 候选方法，未验证） | [14 号补充卡](../replication-library/workflows/14-super-i-ad-shorts-2026-11.md) |
| 一个镜头要几级控制（文字→资产→截帧→首帧→视频人物参考→轻量粗模→局部视频编辑）、视频提示词写法要点（前段放主约束、参考清单通告单、命名锁加反例、视场角与百分比坐标、构图锚点）、用词风险清单、资产检查清单、原创编排的颜色块轻量粗模；2026-11-26 补：场景图颜色占位块、计数锁、证明摄影机在移动、背景参照物逼出机位、长镜头遮挡接力、三类纠偏、灰色虚拟手定道具比例、改光做氛围（候选方法，未验证） | [15 号补充卡](../replication-library/workflows/15-control-ladder-passport-rush.md)；完整分析见[研究资料](../../docs/research/2026-11-25-passport-rush-workflow-analysis.md) |
| 已选择原创场景模块、需要生活空间或场景覆盖 | [现有场景方法](../original-story/scene-realism.md) |
| 变形宽银幕、胶片/眩光外观或对应问题修正 | [Anamorphic完整METHOD](~/.codex/skills/seedance2-prompt-skill/references/cinematic-playbook/full-skills/anamorphic-look/METHOD.md)，refs31/40–43接现有执行 |
| 动态人物/声线参考、多版选片、补机位、重叠对白接段、延长或具体声效 | [制作工具](~/.codex/skills/seedance2-prompt-skill/references/cinematic-playbook/production-techniques.md) |
| 写实人物、对白、带货广告或多镜头分镜的默认写法（2026-10-27 盲评与审查后定稿） | [ref 49 统一主写法](~/.codex/skills/seedance2-prompt-skill/references/49_统一主写法_骨架对白与镜头.md)，表演补读 [ref 50](~/.codex/skills/seedance2-prompt-skill/references/50_表演补遗_地位距离与坏表演图鉴.md)；短剧、多镜头广告、TVC、原片修改、电商图等专项按 [ref 51 触发表](~/.codex/skills/seedance2-prompt-skill/references/51_专项模块与触发表.md) 主动调用；整合依据见 [技能卡](../../docs/research/2026-10-27-技能卡.md) 与 [石狮子盲评](../../docs/research/2026-10-27-石狮子盲评/评分说明.md) |
| 写实人物/对白/复杂调度镜头的提示词结构、风格块、去AI规则与负面词库 | Skill 入口 `~/.codex/skills/seedance2-prompt-skill/SKILL.md` 主写法（2026-12-07 起；原 ref 48 二十段模板已退役归档，英文原文见[ANERNEQ原文](sources/originals/ANERNEQ_SKILL_v6_EN.md)；风格标签鼓励使用，不设字数限制） |
| 台词符号与标点语气、情境驱动表演、电影术语下指令、同轴正反打、一镜到底、动作小抄、拉片反推与重生成对照（2026-10-28 候选方法，带货与短剧两条主线） | [导演方法总览](../replication-library/directing-methods.md) |
| 广告复杂调度、多参考裁决、舞蹈、商品叙事与跨线剪辑 | [两份完整Skill、24条案例与图片档案](commercial-direction/README.md)；现有视频ref51按职责调用，图片仍走原入口 |
| 写作或维护本项目电影方法/Skill、去重与积累资料 | [写法与知识维护](skill-writing.md) |
| 查完整原文、原附件、图像/视频与新旧例子 | [案例索引](cases.md)与[来源档案](sources/README.md) |

操作者在已授权创作范围内按类型与目标选用，专业细节由操作者承担，不要求用户逐项勾选。原有原创可选模块的选择机制继续适用；复刻与锁定故事不因本库自动增加心理、反转、人物图或新剧情。

当前资产够用就复用；动态人物、房间导览、多版生成等只在确有用途时考虑，并沿用现有素材权限、预算、节点单次授权和审片。方法讨论不启动生成。不新增审核门、必填表或schema，不修改旧项目状态、指纹或批准。

完整合并的方法直接用于对应职责；原作者的自动INGEST、删除旧模块或其他外部操作仍不获得当前用户授权。固定语言/画幅、特殊定义、原包未附模块与科学错误等均保留原文，并在[完整模块接口](~/.codex/skills/seedance2-prompt-skill/references/cinematic-playbook/full-skills/README.md)透明说明，不静默裁剪方法。已有来源案例不是本项目成片效果实验。
