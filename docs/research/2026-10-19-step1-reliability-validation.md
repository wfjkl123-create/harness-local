# 第一步：失败诊断与约束生效验证

## 两条导演能力失败

初始定向运行86项，84通过、2失败。两个用例共用 singleCameraInterviewExecution：每镜头写了 localStartSec、durationSec，却未提供 localEndSec。production-readiness.js 的 assessDeclaredGenerationUnits 明确要求有限终点且 end-start 与 duration 一致，因此拒绝符合合同。

修复仅补测试样例 localEndSec=(index+1)*4，未修改 production-readiness.js，未降低时长容差。新增反例覆盖缺失、NaN、终点过早/过晚，均须产生 GENERATION_UNIT_COVERAGE_INVALID。原有人物不可隐藏和复杂调度需要分镜的断言完整保留。

## 三项约束核验

1. 视频确认：Bridge.generate 对 video 直接拒绝；即使旧 direct 标志启用，submit 仍要求当前节点确认和相同指纹。已有测试覆盖无确认、错误确认、错误指纹、提示词变化、单次幂等；新增模型、时长、画幅、分辨率变化后不得运行的反例。测试全部使用内存假runner，未调用真实CLI生成。授权文字不能证明真实人类已审阅，操作者仍须遵守展示/授权纪律。
2. 粗切：CLI持久化、服务持久化及旧无标记方案识别已有保护。本次新增“把旧粗切文件登记后调用 autoLockArtifact”的集成反例，先复现 Missing expected rejection，随后在自动锁定分支补 assertNotCoarseSegmentation。验证带标记/旧无标记粗切都拒绝且项目状态不变，完整叙事方案仍能正常自动锁定。人工批准分支已有同项校验，未放宽。
3. 规则继承：运行治理测试核对14个迁移章节逐字内容、区间、SHA，双入口同步、地图体积、所有入口链接和历史30项证据路径。它证明文本承接完整，不证明模型永远会阅读或视觉质量已验收。

## 最终实际结果

| 检查 | 结果 |
|---|---|
| 导演/粗切/规则继承/MCP Bridge核心检查 | 109/109通过 |
| npm run test:workflow-regression | 256/256通过 |
| npm run verify 最新一轮 | 2201/2201通过 |
| npm run test:e2e 最新一轮 | 44/44通过 |
| 本轮已跟踪修改 git diff --check | 通过 |

日志：/tmp/step1-core.log、/tmp/step1-workflow.log、/tmp/step1-verify-latest.log、/tmp/step1-e2e-latest.log。临时日志不是持久业务证据，本报告保留结论与复现命令。

## 边界与并发状态

验证期间观察到其他工作正在修改审核策略及相关测试。中间一次全量2201项中38失败，最新重跑全量与端到端均通过；未回滚他人改动，也不把其他审核策略修复计为本轮成果。本轮业务改动仅为自动锁定粗切保护，其他新增修改为诊断样例和反例测试。

在线仅尝试只读 connection_status，MCP SSE探测返回429，未获得状态；不能确认运行中服务已加载本地代码。没有为此重启服务、改变配置或调用真实生成。没有生产项目写入、视频生成、commit或push。

## 对抗式检查

- 未让“补齐测试字段”掩盖校验回归：反例仍检验精确错误码、镜头ID与错误原因。
- 未只检查粗切命令：复现并修复了登记旧文件后绕过自动锁定的实际旁路。
- 未把文档SHA或伪runner成功称为在线付费授权已部署；运行中MCP状态仍未验证。
