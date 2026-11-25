# 跨对话恢复与错误复发防线

本文件只描述当前实现与验证边界，不新增用户审核门。项目事实仍由原有状态、artifact/review/run和账本保存；不创建第二套记忆或状态机。

## 1. 续做先读同一入口

在仓库根目录运行：

```bash
node src/cli.js resume-context --project projects/<exact-project-id>
node src/cli.js resume-context --project projects/<exact-project-id> --segment segment-001
```

命令固定只读，不支持 `--live`、不创建项目、不认领任务、不恢复事务、不对账平台、不提交生成。报告写到 stdout；如需保存派生报告，请放在项目外的输出目录。

返回内容：

- `project`：项目身份、路线、方向revision、工作流和已记录控制选择。缺失值保持null，不由相似项目补齐。
- `projectArtifacts/segment`：通过原有current lineage解析器筛选的当前引用；排除superseded和scope-invalidated条目。current可能仍是draft，不等于locked。
- `interview`：访谈与项目、路由、请求、方向的指纹绑定状态；失效时不返回旧答案。完整确认内容在所指文件中，助手按需读，不重新让用户复述。
- `checkpoints`：任务状态、次数、付费属性、证据路径与SHA；不输出原始请求参数、claim token、错误内容。成功检查点仍需精确输入身份和输出SHA验证后才能复用；running必须查原执行者，不开第二份任务。没有检查点表示未记录，不能据此断言没做过。
- `previousSegmentSummary`：仅在当前分段及前段视频/审核/字节核对后，返回前段视频引用。缓存里的旧提示词和PASS不继续传播；尾段只能辅助观察连续性，不成为身份或产品权威。
- `next`：复用既有下一动作判断，包括未解失败、事务、返工和生成对账。额外证据问题显式列在`issues`，不得忽略后盲目继续。

限制：这是非事务性本地观察，不是外部平台实时状态。读取前后registry变化会拒绝快照；对其他文件的并发改动仍依赖实际操作服务的锁与二次验证。普通产物引用不全量重读媒体，避免为续做重复扫描所有视频；使用前的原有校验不能省。旧项目如有模糊lineage/损坏文件，命令报出缺口，不自动修复或重建已接受资产。

## 2. 不重复问的判断顺序

1. 当前用户明确指令优先；从精确项目恢复已有决定，核对是否仍是current。
2. 未变化的目标、素材、首帧策略和已授权范围直接继承；真正的新范围走既有scope revision。
3. `planDirectorQuestions`只是中文启发式的问题建议器。零建议问题仍为`awaiting_answers/evidenceReviewRequired`，不能自动证明充分信息、确认方向或生成Gate1批准。
4. 助手回读原请求和锁定证据，确实充分时通过既有`director-interview --project <项目目录> --answers <回答JSON绝对路径>`服务保存证据；这一步不要求用户再说一遍。仍有关键缺口时只问该缺口，不因流程习惯强加方向确认。

## 3. 已知纠正如何进入防线

| 错误/纠正 | 检查位置 | 当前验证层级 | 尚不能保证的部分 |
|---|---|---|---|
| 已选原视频/KOC还问选什么；完整输入仍强塞确认 | director-interview-service | 明确选择、否定/待定反例，scope写前校验 | 不能把正则当完整自然语言理解；零问题需证据核验 |
| 恢复时使用旧方向、旧提示词、旧分段 | segment-context、resume-context、current-artifact | 失效/替代版本过滤、歧义拒绝、分段SHA与审核验证 | 任意平台绕过本地入口的行为不受该读入口强制控制 |
| 前段缓存“complete”被当作现在可用 | segment-context | 仅回传经验证的当前前段视频，去掉缓存审查声称 | 正常播放、口型、用户接受仍按原Gate5执行 |
| 执行过的素材准备跨对话重复做 | task-checkpoint、resume-context | 原有内容身份、输出SHA、running与paid retry规则回归 | 未接入checkpoint的手工工具调用仍需查实际资产；本次未宣称全平台去重 |
| 只改提示词或seed就重付费 | generation-failure、next、审片Skill | 现有失败闸回归；Skill显式遵循同根因修复边界 | 视觉根因仍需看片；不得只从错误关键词自动归因 |
| “原声恢复”误当“口型已正确” | 原片事实/审片流程 | 已有方法保留；作为人工反例 | 音轨相同不能证明嘴部同步；未新增视觉检测器 |
| 拼图顶部写首帧就当硬首帧绑定 | 控制读回/审片 | 保留要求、绑定当前节点证据 | 本次没有运行真实平台控件测试，不能宣称已自动识别所有模式 |
| 1秒图已终态却要求1–2秒继续变化 | edited-storyboard-remake reference | 输入状态/统一时间线的人工审查案例 | 本次没有把图像语义伪装成机器lint通过 |
| 为简单机械准备生产无关资产/新剧情 | video-intake、mechanical-asset-prompt | 现有机械快路径回归 | “简单”一词不足以满足快路径，缺完整输入仍不能降级 |
| 工程check/plan、预览或文件存在冒充交付 | Hypit说明、原delivery verifier | 不修改现有验收；恢复包明确非批准 | 本次不证明任何新成片合格或平台交付 |

相关一手复盘：`docs/retrospectives/2026-09-15-storyboard-remake/复盘.md`。原案例留原项目作用域，不把用户对某次小瑕疵的容忍扩成所有项目的豁免。

## 4. 下一次收到纠正时

先保留用户原意与证据位置，判断是项目特例、重复缺陷还是外部能力限制。对可确定性判断的缺陷：构造最小反例→确认失败点→改执行入口→跑相关回归→独立检查最终diff。不能确定根因时记录未知与最小辨别实验，不能凭一次改词成功归因。

视觉/创意纠正保留源时码、区域、目标和失败成片SHA，纳入审片校准；不能靠字符串测试声称视觉质量改善。稳定规则只在既有入口更新一次，专项细节在本文件或原reference，不复制到每个Skill、每条提示词与所有记忆文件。

## 5. 回归入口与验收

```bash
npm run test:workflow-regression
```

这是隔离临时数据的本地测试集合，不访问生产项目或模型API。覆盖恢复、方向、当前版本、耐久任务、机械快路径与失败阻断。实际测试数量以本次输出为准，不能把代码通过率当用户错误复发率。

验证顺序：相关最小测试→上述回归→独立代码复核；只有新改动、失败或依赖风险再扩大。真实项目只做只读演练，不为了让恢复报告变绿而改写历史项目状态。

现有功能是否被每个外部工作入口使用，仍是后续覆盖工作。AGENTS与通用资产Skill已指定恢复入口，但这不等于所有未来模型行为都可被技术上强制保证；后续按真实任务审计未调用入口与绕过路径。

## 6. Skill 路由漂移检查（按需，不是每次续做的必经步骤）

仅在 Skill 更新、迁移、同名多副本或“新对话读到旧规则”疑似问题时运行：

```bash
node src/cli.js audit-workflow-skills
node src/cli.js audit-workflow-skills --baseline outputs/workflow-optimization-phase2-20260918/evidence/skill-routing-baseline.json
```

该入口只读项目约定的8个核心Skill，在用户 `.codex/skills`、`.agents/skills` 及仓库对应目录检查入口文件实际路径与SHA，不读取全部参考库，不输出Skill正文，不安装或同步。`selected`表示本项目配置的优先路径，不证明Agent实际使用过该文件。共享链接显示真实目标；不同内容副本只要求复核作用域，不能自动覆盖。基线内容变化也可能是合理修订，不是失败判决。插件目录及未列入的Skill不在覆盖范围内。

机械快路径不需要导演访谈；`resume-context`对当前workflow v2机械路线返回 `interview.status=not_applicable`，不解析或继承历史访谈。它不会忽略其他检查点、失败、未知提交或当前产物缺口；回到创意路线后访谈校验恢复适用。

## 7. 本地预检耗时的观测边界

LibTV免费画布准备在本地检查、已存审核核验及plan编译结束后，复用原trace与账本记录 `stage=prompt` 的 `machineExecutionMs`。该数值是本地预检墙钟时间（含文件I/O），不是CPU时间、模型生成时间或平台队列时间；不包含上传、转码、下载、人审及观测自身写入开销。记录失败不得改变原操作结果。真实平台费用仍须来源回执，缺失保持未知。
