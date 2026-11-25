# 审核改造实现与验证

## 授权与范围

2026-10-19 用户要求：门1/2合并，门3自动审查，付费生成边界不变；不提交git。新策略通过 reviewPolicyVersion:3 显式识别，已有项目不批量改写。

## 已实现

- 共同规划：story-plan允许读取当前未锁定创意草稿，但仅用于写共同规划，不能凭草稿自动生成正式资产。
- 一次合审：submit-review任一规划ID会绑定两份ID/revision/SHA；同一事务批准或退回未锁定部分，保留原状态快照。checkpoint_creative/story在策略3映射同一checkpoint_planning，不存在单份批准捷径。
- 源片权威：仍先补源事实、源对照审查，再进行能力/规范分段预检；未通过不能合审。完整故事不会因为选了简单复刻而自动批准。
- 资产机审：独立clean_zero_context的精确版本PASS才可自动锁定，留下system与审查SHA证据。图像、音频、空间模型分开验证；空间关联文件重读SHA。审查文件事后改变会阻断后续verifyLockedArtifact。
- 失败：缺审查返回补审，精确版本FAIL返回资产返工，不转常规人工批准、不删除失败、不自动付费重试。
- 兼容与升级：默认init及Studio新项目为策略3；显式workflow-version:2初始化兼容策略2，可显式选择review-policy-version:3。review-policy命令只提升指定旧项目策略并保存快照，不改产物或原付费批准。机械快路径保留原行为。
- Studio：显示三个人工步骤；同一合审页展示两份内容与SHA；图片审查PASS直接锁定资产，不再显示资产人工批准。音频/空间模型证据仍需CLI辅助，非完整全网页覆盖。
- 规则：入口路由与engineering/runbook引用review-workflow-v3.md；明确只替代相应人工节点要求，旧细则原文留作追溯，不减弱来源保真、480p、有声审片、门4或门5要求。

## 独立与对抗式检查

独立审查发现并已修复：decideArtifactWithEvidence可绕过资产自动审查；新next动作缺少网页覆盖登记。另行检查封堵machineApproveDelegatedStoryPlan的旧故事自动批准路径，策略检查放在项目锁内，避免升级竞态。资产自动证据不会被旧profile委托字段覆盖。

反例测试覆盖：只有创意无故事；单份或系统批准；媒体/故事字节变更；合审原子退回；FAIL和缺审查；人工普通批准、批量批准及证据工厂旁路；音频审查模式；空间工程文件漂移；审查文件锁定后篡改；升级保留原付费记录；立项不能批准preflight。CLI与Studio HTTP真实本地隔离闭环均证明一次批准锁定两份且不创建视频任务。

## 实际验证

- 新增审核行为8项、CLI/Studio接口端到端2项通过。
- npm run verify：2204/2204通过。
- npm run test:e2e：46/46通过。
- npm run test:workflow-regression：264/264通过，已包含新增审核测试。
- git diff --check通过；规则迁移完整性仍由tests/rule-governance.test.js保护。原来验证旧审核方式的夹具显式使用策略2，保留历史兼容断言；新策略另有独立测试，不通过删除旧测试来制造通过。
- 测试日志：/tmp/merged-complete-verify.log、/tmp/merged-done-e2e.log、/tmp/merged-done-regression.log。测试使用隔离临时项目、模拟媒体及本地服务，没有真实付费生成。

限制：没有真实视频/声音质量验收、未做浏览器像素级UI验收，不能把机器测试当成生产创意验收。旧生产项目尚未自动迁移。本轮没有commit、push或付费提交。

规则修改前快照：docs/rules/archive/2026-10-19-review-v3/。历史工作区已有大量未提交改动；本轮保留，不把原有变更归为本次新增。
