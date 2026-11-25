# 历史审片校准索引

本索引帮助审查者避免重复犯已经有证据的错误，不是新的审核门、自动评分器或素材批准清单。只在对应问题出现时读相关案例，不要求每次审片全量加载。

现有集合：`20260918-cases.json`（4例）。它记录历史的精确文件、SHA、审核范围和未知。两例是静态资产接受；一例是历史资产批准后因范围变化失效；一例仅有复盘记载，不能绑定到特定失败视频。**没有已验收生成成片金标准。**

| 遇到的问题 | 按需读取案例 | 必须保留的范围 |
|---|---|---|
| 把某一属性参考扩为整图权威 | minimizer-approved-target-state-f195 | 用户接受的是静态目标外观，不证明身份/背景/过程或真实功效 |
| 小瑕疵导致重复全量资产制作 | minimizer-approved-existing-sheet-a1 | 本项目已接受的缺图/动作容忍，不能跨项目泛化 |
| 恢复历史批准却忽略新要求 | runwei-br003-historical-control-now-invalidated | 旧控制片批准已失效，不得再作当前素材或付费依据 |
| 把模糊否定批量标到相似视频 | minimizer-opening-rejection-output-unbound | 仅文档层反例，不是带精确失败时码的视觉负例 |

使用顺序：

1. `node src/cli.js verify-review-calibration --input knowledge/review-calibration/20260918-cases.json`。
2. 只读相关案例的原审核记录与精确媒体；结合当前项目要求判断该教训是否适用。
3. 校验发现changed/unavailable时，回读来源确认变更，不自动更新SHA使结果变绿；项目状态变化也可能使旧使用范围失效。
4. 对当前成片继续按原审片流程检查。证据完整不能推出当前片通过，原用户容忍范围不能转为全局豁免。

校验器只检查引用完整性和基础结构；不判断语义、视觉质量、窗口是否覆盖关键动作，也不验证本地actor=human记录是否完整映射到原会话。案例原始取证在 `outputs/workflow-optimization-phase3-20260918/visual-calibration/`。

新增案例须有明确项目/版本/范围、精确来源与SHA、已知时间窗口和限制。若只是用户反馈而没有确切媒体绑定，使用unverified；不要为凑正负样本而补写结论。
