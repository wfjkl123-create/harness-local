# 资料库索引

`references/` 现在是资料库：写提示词时不整读，只在题材卡、模型卡指名，或遇到 SKILL.md 和卡片都没覆盖的具体问题时，用 Grep 定位一段读。和 SKILL.md 冲突时一律以 SKILL.md 为准。退役文件见本页末尾。

## 编号文件

| 文件 | 讲什么 | 什么时候值得搜 |
|---|---|---|
| 00 使用者偏好与项目底线 | 旧入口偏好（已并入 SKILL.md） | 查某条偏好的原话出处 |
| 01 导演脑内预演与场面调度 | 世界、关系、轴线、第一落点的预演法 | 复杂多人调度先想清空间时 |
| 02 镜头光影表演活人感词库 | 景别、运镜、光影、表演词库 | 找某个镜头或光线的说法 |
| 03 空间连续性 Frame Map 多段 | 文本站位图、硬切重锚、段尾状态卡 | 多段接续的站位交接 |
| 04 防污染与失败诊断 | 参考图污染、抽象词转可见、失败分层 | 参考图把不想要的东西带进来时 |
| 05 素材编译与电影化质感 | 故事/剧本转提示词、风格块、@音频 | 把长剧本拆成提示词时 |
| 06 特效粒子巨物能量形态 | VFX 词条库、能量时间轴、多层声场 | 特效卡不够细时 |
| 07 资产首帧上游 | 锁脸锁产品、四视图收敛 | 图生视频的资产准备（图片 Skill 优先） |
| 08 业务附录 内衣塑身 | 各品类硬约束、合规替代词 | 内衣塑身带货 |
| 09 UGC 真实感 | 介质缺陷参数包、非完美事件库、氛围词翻译 | UGC 手机感 |
| 11–21 Seedance 2.5 | 官方路由、公式、延长、编辑、白模、宫格、案例与验收 | 模型卡 seedance-2.5 指名时 |
| 25 自适应控制与 30 秒对白密度 | 控制等级、台词试读 | 30 秒多人对白 |
| 26 案例库蒸馏 细节导演引擎 | 模糊梗概补细节 | 用户只给一句话梗概时 |
| 28 融合后的活人感与表演系统 | 目标、阻力、策略、压住的行为 | 表演卡不够细时 |
| 39 叙事表演语义硬门 | 人物、对白、关系镜头的语义检查 | Harness P14 要求：新写或改变人物情绪、对白、关系时完整读，并跑 `scripts/validate_narrative_performance.py` |
| 40–42 空间光学、FOV、机位物理化 | 焦段与画框占比、机位高度侧别 | 精确焦段、狭小空间（机位设计优先用 cinematography） |
| 43 创意镜头装置 | dolly zoom、摄影机绑道具等装置的翻译和修复 | 题材卡里有创意装置时 |
| 44 真人感权威资产与场景适配 | 人物资产上游合同 | 资产准备（图片 Skill 优先） |
| 45 用户口语反馈修复对照表 | “很假、太飘”→ 原因 → 修法 | 返工（libtv-review-and-rewrite 优先） |
| 46 整合预演清单与正文卫生 | 读点、贯穿小任务、正文卫生 | 产品操作、多素材任务 |
| 47 电影方法专题路由 | 四份完整方法的入口 | 剧情写作、表演、打斗、Anamorphic 外观 |
| 49 统一主写法 | 旧主写法全文（核心已并入 SKILL.md） | 查旧规则出处、新旧冲突裁决表 |
| 50 表演补遗 | 地位、距离、坏表演图鉴（精华已进对白剧情卡） | 表演细节 |
| 51 专项模块与触发表 | 旧题材路由（已被 SKILL.md 第 7 节取代） | 找外部 Skill 原文对应哪种场景 |
| 52 导演方法执行版 | 台词标点、同轴正反打、一镜到底、动作小抄、拉片反推 | 台词语气设计、拉片复刻 |
| 10、53、54 | 已搬到 `models/jimeng-web.md`、`genres/footage-rewrite.md`、`models/happywan.md`，这里只留指路 | — |

## 目录

| 目录 | 内容 |
|---|---|
| `cinematic-playbook/` | 剧情写作、人物表演、打斗、Anamorphic 四份完整方法（`full-skills/`）和中文导读 |
| `commercial-direction/` | 广告导演与舞蹈完整原文、案例图；是 Harness `knowledge/cinematic-playbook/commercial-direction/` 的镜像，打包工具会比对两边一致，改时两边一起改 |
| `external-skills/` | 21 个外部 Skill 原文存档（含 HappyWan 官方 happywan-pe、Seedance 2.5 官方 sd25-pe） |
| `seedance20-v67/` | 上游 seedance-20 v6.7 全量快照 |
| `harness-knowledge/` | 打包时从 Harness 复制的知识副本 |
| `seedance25-official-*.jsonl` | Seedance 2.5 官方案例目录（按关键词 Grep） |
| `spatial-optics-contract.schema.json` | 空间光学校验用 schema（`scripts/validate_spatial_optics_*.py`） |

## 已退役（2026-12-07）

移到 `~/.codex/skills/_archive/seedance2-prompt-2026-12-07-retired/`，原样保留可找回：

- ref 22–24（2.5 官方目录覆盖矩阵、14 字段合同、双源验证）及覆盖/双源 JSON 与校验脚本：审计材料，日常写作从未执行。
- ref 27、29–38（v6.7 融合稿）：二次转述，内容在 01–10、28、49 和 `seedance20-v67/` 原文里都有。
- ref 48（ANERNEQ 二十段模板）：消融实验显示长结构化模板降分；英文原文仍在 Harness `knowledge/cinematic-playbook/sources/originals/ANERNEQ_SKILL_v6_EN.md`。
- `scripts/` 中 seedance20 导入、融合路由、2.5 覆盖/双源/执行合同/结构检查脚本，`backups/`。

整个瘦身前的完整 Skill 在 `~/.codex/skills/_archive/seedance2-prompt-2026-12-07-full/`。
