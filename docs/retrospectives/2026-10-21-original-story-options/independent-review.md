# 原创剧情可选方案独立审查

审查范围：本次新增domain/command、intake及CLI增量、AGENTS入口增量、knowledge/original-story与templates/original-story，以及两份专项测试。对照本轮before快照；未将已有其他未提交改动归因本轮。未派生任务、未修改代码/规则、未操作生产项目、未生成媒体。

## 结论

**需修复一项范围一致性问题后再交付。** 常规入口可正确排除复刻、源片修改、参考用途未决、机械及bypass；默认全未选、无进度阻塞、建议不作选择、选项计划无状态/生成权限变更。文档把8095具体表演标成案例，也没有把未执行影像A/B宣称已证有效。

## 阻断项：已有项目命令使用旧route覆盖发生冲突的当前request

位置：`src/commands/original-story-options.js`构造context时，根据state.referenceRoleStatus强制传`explicitReferenceIntent`，随后再次以state.routeDecision覆盖重算route。它没有核对`brief/director-intake-v1.json`请求与当前route的绑定/一致性。

独立隔离复现：临时项目state为原创idea_only/not_applicable；将director-intake.requestText设为“改成按原片一比一复刻，保留原视频剧情”。命令仍返回`status:not_selected`、`scope:original_story_only`及3个选项。证据：`independent-conflict-replay.json`。这不是生产项目被修改，而是对“旧route与当前request冲突”的反例重放。

影响：不会自动启用或付费，但在已声明不适用的复刻/待重定向项目仍展示原创方案，不符合“复刻不展示、不加载”的边界。建议核验当前intake与route指纹/来源，发生矛盾或信息不足时拒绝提供；不要通过单纯关键词覆盖已明确的inspiration_only，也不能忽略矛盾用旧route包办。补相应负例。

## 已核对的正向与反方证据

- 对比before文件：intake只新增offer计算和条件性返回字段；没有改变原routeDecision/referenceWorkflow/workflowRecommendation的计算，CLI只新增命令注册；AGENTS只加原创可选入口。
- 独立运行`node --test tests/domain/original-story-options.test.js tests/commands/original-story-options.test.js`：8/8通过，输出`independent-tests.tap`。通过范围为列出的普通/负例，反例复现说明现有通过不代表所有route一致性问题已解决。
- 纯函数默认`selectedModules=[]`且资源为空；任意子集需要user_explicit及原话。命令只读项目、选项文件，保留字节；路径逃逸沿readScopedJson拒绝。
- faithful_remake/source_modification/unknown/mechanical/bypass普通输入不收到offer。选择文件伪造referenceIntent不会覆盖真实复刻route。
- 未直接改复刻专属实现、默认配方或既有资产/付费闸门；新增选项不默认塞入任何媒体。
- 三栏不是强制；有原身份则补覆盖；肤色/布光/年龄/脸型分开；方法不把油光归因模型国别，不把中性身份照与场景调色混同。
- 尾态、示意图、真人站位图职责区分；尾帧非唯一身份/产品权威；高分/法线派生不冒充真实细节；仅文字/抽帧/ASR不足以证明完整音画。
- JSON是草稿参数卡而非可执行prompt/审批/状态记录，文档明确选中后回到image-prompt-plan及审核链。未制造新审核门。

## 非阻断建议与保留限制

- character/scene卡片的templateSource用了简化标题片段，作为人工定位可理解，但不是可靠Markdown锚点；建议用准确标题或文件+section字段，避免将来做自动链接时失效。
- scene模块“先做3/4空场景”应理解为选中此模块后的可调整起点；极端狭窄或正面图才可读的场景仍应按镜头需求选角度，不要把3/4变成所有原创场景的硬要求。
- 此次只验证方法文档、默认隔离和命令行为；没有独立重跑全量verify，也未生成验证真人感/衔接收益，不能宣称降低了返工率或提高成片质量。

此报告保留首次审查结果；修复后请追加复验记录，不覆盖原始反例证据。

## 修复后独立复验

主任务修复后重新读取command/domain与专项负例，独立运行专项及治理测试：12/12通过，结果`independent-retest.tap`。这12项包括8项原普通/边界、1项新增陈旧方向负例及3项治理；不是全量verify结果。

已独立重放相同冲突场景，并提供有效的原始方向/请求指纹：原state为原创，当前request改为按原片复刻；命令现在拒绝，报`current intake and route fingerprints conflict or are missing`。证据`independent-conflict-fixed-replay.json`。旧失败复现保留，未覆盖。

修复机制：直接消费state.referenceWorkflow，不再由旧role强制构造idea_only；核对intake.routeFingerprint、directionRevision.routeFingerprint及request+route的interviewInputFingerprint。缺证据也不误判为原创，而是只拒绝这个新增可选建议命令，未给原有复刻/生成流程增加闸门。另显式排除simple_remake profile。

非阻断项均已落实：模板来源改为path+section，不再使用简化无效锚点；3/4角度明确可试且非硬要求。

**最终结论：本次审查范围内可交付。** 原阻断已修复，普通可选隔离与反例复验通过；无新增剩余阻断。效果仍限方法和离线行为验证，不证明真人感/段间衔接的生成收益，也不代替主任务全量与实际审核页验收。
