---
name: harness-feedback-loop
description: 复盘Harness项目、整理跨对话错误和有效做法、验证待推广方法时使用。不作为每次生产的固定前置流程。单条视频的审片和返工用 libtv-review-and-rewrite；评估外部教程或方法用 ai-filmmaking-tutorial-analysis。
---

恢复当前项目规格和已验收产物，读取 `node src/cli.js learning digest --project <项目>`。只补本次要判断的证据，不通读全部历史。

把同项目同版本的返工串成事件链；区分模型失败、执行失误、需求变化、平台限制、正确拦截和归因争议。证据用项目相对路径与SHA，不复制原始日志或秘密。可用 `learning record --project <项目> --input <项目相对JSON>` 记录；分类为 failure / accepted_result / scope_change / platform_limit / protection / disputed。

成功做法须有精确版本的真实人工批准；一次采用仅证明该版本被采用。无复发不证明有效，统计时保留适用任务数、返工、误拦、首个可用结果时间与费用的缺口。

候选方法说明适用条件、最小变化、原失败回放、成功对照、邻近简单任务反例、验证状态和退回条件。用项目既有 `rules` 候选与验证机制，不自动把每个案例升为全局规则或新Skill。已有付费边界不变，模拟测试不代表成片质量。

每日归并新增证据和做得好的方法，每周汇总重复问题、已改但未验证项及需要用户取舍的推广建议。既有自动复盘只在 error-review 中写报告/候选，不自行修改全局规则。
