# Harness 入口地图

本文件是入口，不是规则删减。按下列触发条件读取细则；细则仍有约束力。
仅在当前明确授权范围内执行，普通问答/纯研究不启动制作。

当前沟通、顺序制作、对话内审核与跨对话复用，优先按 [对话协作约定](docs/rules/conversation-production-contract.md)；该文替代旧审核界面要求，保留节点单次授权和安全边界。

## 不可绕过的底线

- 视频默认只准备 LibTV 画布，由用户点击生成；代提交必须先展示当前节点完整提示词、全部媒体绑定、模型、时长、画幅、480p和指纹，再取得该节点明确授权；一次授权只提交一次，输入变化即失效。看完全部节点后可 [整条片或简单复刻一次授权](docs/rules/batch-authorization.md)，每节点仍只提交一次。图片不重复索取生成授权，但不取消既有资产审核和路由要求。
- 默认输出480p、生成声音开启；升档或关闭声音须有当前 scope 的用户明确要求。声音只在生成时完成，禁止换回原声或任何后期加声音，见 [声音只在生成时完成](docs/rules/audio-at-generation.md)。
- 不自动付费重试；SUBMITTING 无 taskId 时禁止重提和新批准，人工核实后 reconcile；已有 taskId 只续跑，不提交替代任务。
- 不泄露秘密到聊天、日志、文件、运行记录、环境转储或报错；下游只消费 locked 产物；不得手改项目状态、伪造审核或复用旧批准；保留失败证据。
- LibTV 只走官方 CLI，禁止自构 HTTP、浏览器代操作或伪造集成。MCP 包装也必须守同一视频授权边界。
- 新增或改变的动态画面由视频模型生成；原片分析参考不自动获得生成输入授权。例外：自有原片换人物/产品/背景 [默认在原片上改](docs/rules/quick-intake.md#默认在原片上改)。
- 策略 `reviewPolicyVersion: 3` 将门1/2合并为立项人审，门3改精确版本自动审查；门4节点授权、门5人审不变。未升级的旧项目保留原门。修改审核或准备审核产物时必须读 [合审与资产机审](docs/rules/review-workflow-v3.md)，该文仅替代旧人工节点要求，不改变付费、来源保真和审片要求。

## 开工路由

- 开始或调整视频需求：先按 [一页需求表与默认设置](docs/rules/quick-intake.md) 分类；原片三换、模仿剧情、模板卡点由助手填 [一页表](templates/quick-intake.md) 并回确认单；全新原创仍按 [填表提醒约定](docs/rules/conversation-production-contract.md#视频需求填表提醒) 预填 [完整需求表](templates/original-story/conversation-requirements.md)，只补缺项与变化。
- 视频制作/续接：先运行 `node src/cli.js shared-requirements`，有项目时运行 `resume-context --project <目录>`；新任务使用 `intake-video`，持久化路由，按 `next` 恢复。
- 修改 Harness：先看 `docs/rules/engineering.md` 与 `docs/operator-runbook.md`；只读检查当前差异，保留已有工作。
- 处理历史失败/规则维护：先定向查 `docs/research/rule-governance-report.md` 与相关项目证据；不能从摘要猜测批准。

## 按任务读取（必须命中全部相关分支）

| 触发条件 | 细则 |
|---|---|
| 创建、恢复或交付 Lavish 审核页 | [P01 Lavish 审核页默认在 Codex 侧边栏打开（2026-10-13 用户要求）](docs/rules/production/P01.md) |
| 选择参考片、复刻或编辑的生成输入 | [P02 参考视频输入边界（从全局规则迁入）](docs/rules/production/P02.md) |
| 实际视频制作与跨对话续接 | [P03 视频制作共同要求（2026-10-14，从全局规则迁入）](docs/rules/production/P03.md) |
| 设置视频生成、合成或导出分辨率 | [P04 项目级视频分辨率总规则（2026-10-01 用户明确要求）](docs/rules/production/P04.md) |
| 选择视频制作方式、本地处理或深度路线 | [P05 视频内容必须经视频模型生成（2026-10-13 用户明确要求）](docs/rules/production/P05.md) |
| 恢复操作规格、局部修改或复盘 | [P06 最小规格交接与按需复盘（2026-10-02）](docs/rules/production/P06.md) |
| 简化流程、系列资产、失败与采用记录 | [P07 本轮执行精简（2026-10-14）](docs/rules/production/P07.md) |
| 新视频入场、机械快路径或可编辑复刻 | [P08 视频任务统一入口](docs/rules/production/P08.md) |
| 判断参考视频角色、控制路线或 KOC 复刻 | [P09 视觉控制方式默认选择](docs/rules/production/P09.md) |
| 需求澄清、任何门审核、授权、重试与禁止行为 | [P10 ⚡ 行为合约（每次对话首先读这里）](docs/rules/production/P10.md) |
| 准备门1至门5产物和审片 | [P11 5 道门（唯一停车点）](docs/rules/production/P11.md) |
| 选择串行、并行或批次执行模式 | [P12 执行模式与并行](docs/rules/production/P12.md) |
| 任何图片提示词、模板、资产规划与图片生成 | [P13 资产提示词首轮上下文契约](docs/rules/production/P13.md) |
| 选择能力、提示词、模型、执行命令或验证方式 | [P14 项目参考（按需查阅，不每轮加载）](docs/rules/production/P14.md) |
| 剧情分镜、资产与衔接 | [P15 剧情导演标准](docs/rules/production/P15.md) |
| 完整剧情打法、整场人物对照、打斗/流派、电影外观、动态人物/选片/接段工具，或维护这些方法与Skill | [电影方法工具](knowledge/cinematic-playbook/README.md)，只读命中专题，沿用现有入口与审核 |
| 剧情视频制作、续接、赶进度或“别再核实” | [项目卡、固定六步与创作快速模式](docs/rules/video-project-workflow.md)，不放宽付费授权 |
| 拆对标、写导演单、写或改剧情视频提示词 | [视频提示词写作方向](knowledge/prompt-writing-direction/README.md)，先于整读 Skill，不改变付费授权与底线 |
| 不确定该用哪个 Skill，或要新装、合并 Skill | [Skill 分工表](docs/rules/skill-map.md) |
| 工程、恢复、存储、密钥、平台接入、规则学习 | [恢复的工程底线](docs/rules/engineering.md) |
| 新增或修改 Python 辅助工具 | [Python 管理政策](docs/rules/env/python-policy.md) |
| 查看旧规则保留、改写、取代与代码/测试证据 | [30条承接清单](docs/rules/legacy-coverage.md) |

## 原创剧情可选方法

原创剧情入场时将 [真实感资产与衔接方案](knowledge/original-story/README.md) 作为可不选、可组合的选项在既有立项交流中展示；未选择不启用、不阻塞。只有用户选中对应模块才读取其细则。复刻、源片修改和机械替换不展示、不加载本方案。

## 架构地图

`src/cli.js → commands/ → services/`；纯校验在 `domain/`；持久化在 `storage/`；外部访问在 `adapters/`。
`schemas/` 是产物 schema；`templates/project/` 是项目模板；`tests/` 镜像源码。
配方、偏好与产品卡在 `knowledge/recipes/`、`knowledge/profile/`；不得把候选经验自动升级为硬规则。
当前项目 `project-state.json` 和锁定产物是状态权威；旧设计和历史记录冲突时采用当前用户明确决定，不复活720p默认、禁Python或视频直接生成。

## 验证和变更

- 规则迁移必须运行 `node --test tests/rule-governance.test.js`：核对迁移逐字完整、入口同步、链接有效、历史30项承接。
- 改编排、门禁、adapter或恢复：运行相关测试与 `npm run test:e2e`；共享状态/授权/提交或宣称整体就绪前运行 `npm run verify`。
- 已批准分段自动锁定保留；粗切仅作 nonCanonical 参考，不得持久化为正式分段或自动定稿。
- 不覆盖、删除旧约束来精简入口。维护细则时同步承接清单；更改强度/范围需明确授权与理由，不得称为仅精简。
- 备份在 `docs/rules/archive/2026-10-19/`，仅供恢复，非当前执行规则；逐段迁移指纹在 `docs/rules/migration.json`。
- 具体业务规则放细则；入口只留底线与触发路由，不追加日期式长段落。
