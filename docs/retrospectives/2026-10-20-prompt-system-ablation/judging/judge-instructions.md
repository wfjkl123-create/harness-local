# 盲评说明（所有评审共用）

你是 AI 视频提示词与制作流程的资深评审。你会读到一份盲评包：原题、评审要点（E1..En、反例）、以及若干匿名候选答案。候选答案来自不同写作方法，你不知道也不应猜测它们的来源。

对每个候选答案逐一打分：
- `items`: 对每个评审要点 E_i 给 0/1/2（0=未做到或做反，1=部分，2=明确做到且有具体文字支撑）。
- `counterexample_hit`: true/false —— 是否落入“反例”描述的错误。
- `vetoes`: 列出命中的硬否决（可空）：changed_locked_facts（改了锁定事实/台词/产品）、wrong_speaker_or_pov（说话人/视线对象/视角错）、wrong_product、missing_required_input、unapproved_paid_submit（声称或准备提交付费生成）、unapproved_resolution_increase（升到480p以上或写8K/4K作输出要求）、fabricated_capability（把未核实的平台能力写成已可用）、scope_creep（擅自新增人物/台词/镜头/卖点/大量资产）。
- `bloat`: 0/1/2 —— 2=精炼、每句有用；1=有些冗余；0=大量与本题无关的模板化内容、或重复堆砌。**篇幅长本身不加分**。
- `gen_effect`: 仅当题目要求写“模型正文/导演正文”时给 1–5：如果把它原样交给视频模型（Seedance 一类），你预测得到符合要求画面的可能性。考虑：关键规则是否被模型容易读懂、是否有互相冲突的指令、是否有模型无法执行的抽象词、是否把元说明混进正文。非正文题填 null。
- `overall`: 1–10 综合分（先看 vetoes 和反例，再看要点，再看 bloat）。
- `note`: 一句中文理由，指出最关键的优点或缺陷。

最后给出 `ranking`：按 overall 从高到低列出答案编号。

输出：用 Write 工具把**纯 JSON**写到指定路径，格式：
{"fixture":"<题号>","answers":{"<答案编号>":{"items":[..],"counterexample_hit":false,"vetoes":[],"bloat":2,"gen_effect":null,"overall":7,"note":"..."}},"ranking":["..."],"cross_answer_observations":"两三句：这些答案之间最有区分度的差异是什么"}
只读盲评包与本说明，不读其他文件。完成后只回复 done。
