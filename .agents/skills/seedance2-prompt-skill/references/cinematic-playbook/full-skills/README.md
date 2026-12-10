# 四份完整 Skill：本 Skill 的正文模块

用户于2026-10-26明确要求全部完整合并，不再以摘要融合稿代替。四包共59篇原样文本；方法、定义、流程、模板、正反例、完整案例、目录与配套摘要全部纳入。入口仅从原名SKILL.md改为METHOD.md以免注册第二个自动发现作者，正文逐字节不变；四份原附件另存于original-packages/。对应关系与SHA见[清单](manifest.json)。

METHOD中的原始元数据也按原文保留，作为方法文本读取，不注册独立Skill。Anamorphic原稿description包含未加引号的冒号，不是合法YAML；该原始瑕疵保留，不影响按文本加载。现有唯一SKILL.md的运行元数据独立校验，不靠改写原件来通过。

## 使用顺序与职责

命中下列工作时，先通读对应METHOD.md；将原版完整方法用于该工作，再读取原包规定的必要配套。已有中文专题是导读与接口说明，不得作为跳过原版的理由，不得只抽几个通用词就报告“已完整采用”。相关内容实际读取后，记录Skill相对路径到已有loadedReferencePaths；链接存在不等于运行时已经读取。

| 工作 | 完整主要正文 | 必要配套与原目录 |
|---|---|---|
| 原创剧情写作、审稿、改稿、共写 | [higgsfield-prompt-engine](higgsfield-prompt-engine/METHOD.md) | 单文件；通读五项自定义方法、三模式、输出与剧本示例；不以本模块替代平台参数手册 |
| 人物表演、对白、听者反应、眼神、人物对照 | [higgsfield-acting-skill](higgsfield-acting-skill/METHOD.md) | 单文件；整场与结尾回读、共同方向、每人动机/目标/阻力/策略、逐拍反馈、六项模板、两组案例全部保留 |
| 打斗、训练、动作编排、招式与流派 | [higgsfield-fight-scene](higgsfield-fight-scene/METHOD.md) | 编排先读[jkd-core](higgsfield-fight-scene/references/jkd-core.md)与[choreography-patterns](higgsfield-fight-scene/references/choreography-patterns.md)；指定动作先读[moves-catalog](higgsfield-fight-scene/references/moves-catalog.md)；机制见[techniques](higgsfield-fight-scene/references/techniques.md)；咏春见[wing-chun](higgsfield-fight-scene/references/styles/wing-chun.md)；来源从[INDEX](higgsfield-fight-scene/references/sources/INDEX.md)进入原目录，保留原包的来源优先关系 |
| Anamorphic、电影外观、焦点层次、光斑与相应排错 | [anamorphic-look](anamorphic-look/METHOD.md) | 单文件；八类外观组织、组装顺序、长尾和逐症修复完整保留 |

完整入库不要求每个任务读取全部59篇；当前职责的入口必须完整读，配套按原包目录和本次任务取用。打斗的书籍及35篇视频资料是作者提供的文字摘要，包内没有那些原始书籍或视频。剧情与表演分析由助手完成，用户继续在对话表达意图与反馈，不新增表单或审核门。

## 当前项目接口：保留原文，显式处理适用范围

原版定义按原意理解，方法及案例不裁剪、不改写。当前用户已确定的内容、素材事实、技术入口和授权范围继续有效。存在真实冲突时，说明原版写法、当前条件和采用理由；不能用“适配”静默删除方法。对题材不适用的内容不硬套，且不把一种学派的规定冒充所有创作的规律。

| 原文中的事项 | 本 Skill 的接口 |
|---|---|
| 剧情五项的特殊定义；偏心理剧/惊悚的严格转折要求 | 定义完整保留，用完整方法分析适用的剧情；不能将Value Shift改成一般情绪变化仍声称采用原版。既定故事结构和非剧情产品演示按其任务处理，不强制换题材或改锁定结尾 |
| 表演的共同方向、禁止只报情绪、对照人物与眼神任务 | 原方法和模板完整读取；共同方向与个人目标分清，不给无依据的敌对人物虚构共识；观察对方是否相信是任务，不机械安排左右扫眼。原稿的情绪与用户锁定高潮继续保留，不能以禁形容词为由删掉剧情意图 |
| 打斗默认JKD、指定招式、sources优先、咏春提到替换SKILL清单 | 原包内容全部可查；包内SKILL指本目录METHOD入口，原相对references树保留。逐角色按选定流派与动作执行，普通递物等不加载武术整库。术语歧义与物理错误对照[已有逐项说明](../source-corrections.md)，不当科学计算依据 |
| 英文提示词、2.39:1、禁品牌、固定技术长尾和原作者默认值 | 完整保留其模板及外观方法；真正交付仍接当前模型格式、中文、已定画幅、商品标识及480p/有声合同。不会因模板示例自动改用户参数，精确光学数值也不冒充模型可精确执行的标定 |
| Victor、自动INGEST、save_skill、删除或回滚指令 | 保留为原作者文档和历史，不获得当前用户身份或自动写入/删除权限；无额外生成、付费、发布或审核授权 |
| 已删除impact/anime模块、另属其他Skill的功能与未摄取来源 | 原文版本史保留，当前附件未含的文件不补造；NN-short-name及<ID>等属于模板占位，不冒充缺失原件 |

现有seedance2-prompt负责把完整方法接到当前任务和模型；Harness继续管理素材、版本与已存在的执行流程。改动共享树后，旧来源包重新编译仍按既有指纹机制校验，不修改旧锁定SHA掩盖差异。完整合并与离线装载通过，不等于模型已执行成功或成片已经验收。
