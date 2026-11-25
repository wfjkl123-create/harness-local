# 合审与资产自动审查（生效）

依据：2026-10-19 用户要求门1/2合并、门3自动、付费授权不变、不提交git。对 reviewPolicyVersion:3 生效，替代 production/P10.md、P11.md 等细则中“门1/2分别人审”“门3必须人审”“门1锁定才可写故事”的要求。其他来源保真、最小资产、预审、480p、声音和付费规则保留。旧细则原文保留用于追溯，不表示旧人工节点仍适用于策略3。

## 三个人工触点

1. 立项合审：先澄清需求，AI完成创意草稿及完整剧本/人物/镜头/最终执行决策。故事可以读取当前创意草稿，仅限共同规划，不能凭草稿进入正式资产或付费视频。一次提交绑定两份ID、revision和SHA；一次批准在一个事务里锁定两份，退回同时退回未锁定部分。原片源对照、能力编译和规范分段预检保留。
2. 门4生成前审核：仍默认准备LibTV画布由用户点击。助手代提交仍必须展示当前节点完整提示词、全部媒体、模型、时长、画幅、480p及指纹，再获该节点明确授权，且只提交一次；变更使授权失效。立项或资产PASS不授权付费。
3. 门5人工审片：原有正常速度有声观看、rubric、veto、根因修复和不自动付费重试均保留。

## 资产机审不是放行

- 立项两份锁定后，project_asset、segment_asset、spatial_control_model 必须有独立clean_zero_context的精确revision/SHA PASS，审查文件本身也须通过SHA及锁定记录核验。缺失、FAIL、必需项NA、媒体或审查文件变更不能锁定。
- 图像用multimodal_pixels，音频用multimodal_audio，不伪造像素听审。空间模型检查源机位、调度、接触遮挡、动作时序、外观权限，并复核工程、动态预览与导出SHA。
- PASS自动写actor:system、machineReviewed、reviewPolicyVersion:3及审查ID，不伪造人工采用。失败只回修相应资产，不增常规人工门、不删失败证据、不自动重试付费。
- human_visual_exception 保留为用户明确例外，不自动批准；自动锁定不允许FAIL加例外替代PASS。
- 机械资产提示词快路径保留原合同，不新增立项或语义审查，仍只准备画布。

## 版本与命令

- 默认init和首次新项目intake采用策略3。显式旧 --workflow-version 2 保留策略2兼容；可加 --review-policy-version 3 指定新版。现有项目不批量修改。
- 指定旧项目用 `node src/cli.js review-policy --project <目录>` 升级，只变策略并保存快照，不改产物、历史审核或付费授权；不自动升级workflowVersion:1。
- creative-brief后即可story-plan；submit-review提交任一规划ID即提交两份；checkpoint-approve --checkpoint checkpoint_planning一次合审。旧creative/story checkpoint名在策略3映射到同一合审，不能绕过另一份。
- asset-visual-audit --input <项目内审查JSON>的PASS自动锁定审查和对应资产。恢复已完成PASS可用auto-lock-artifact，仍需全部证据。
- Studio显示合审两份内容及三个人工步骤；图片独立审查沿用现有入口。音频/空间模型证据仍需CLI辅助，不宣称完整全网页无人值守。

## 验证边界

结构化PASS依赖真实独立审查，测试只证明执行约束，不证明真实画面/声音合格。历史已锁定创意可保留，但尚未批准的故事必须完成当前合审。未完成事务从journal恢复，本地回滚不是外部取消。
