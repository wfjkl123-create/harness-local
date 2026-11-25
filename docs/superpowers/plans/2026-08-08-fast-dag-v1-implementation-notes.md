# fast_dag_v1 实施记录

日期：2026-08-08  
状态：Phase 0–4 的安全代码范围已接入；免费准备可执行，视频 live 仍禁用；60 秒以上真实项目的 1–2 小时目标尚未证明

## 回滚基线

- 存档：`/Volumes/WD_BLACK/AI学习文件/Harness回滚存档/20260808-110346-before-fast-dag-v1`
- SHA-256：`aaa22e7218c42dce9f0c87780d96346cd3dc1bbd94286cc6bff11ef33bb7bd1c`
- 已完成解包逐文件比对。
- 自动清理任务：`harness-b`，计划在 2026-09-07 11:04（Asia/Shanghai）执行；存在 `KEEP_ARCHIVE` 或 `ROLLBACK_REQUESTED` 时必须保留。
- 存档不含 `.git`、`projects` 与大体积运行媒体；本轮实现没有修改这些排除目录中的既有项目事实。

## 已接入

1. 确定性入口：新项目默认 workflow v2；`intake-video` 持久化 `routeDecision`，复制、校验并自动锁定参考视频；问答/研究/解释/明确 opt-out 旁路且不改项目。
2. 可恢复 `next`：依次处理 intake route、视频角色、参考视频登记、Gate 1；authority 路线在 Gate 1 后要求 source fact，再允许 Gate 2。
3. 执行 trace：父子 span、等待构成、缓存、错误和关键路径报告；记录失败 fail-open。
4. 原片事实基础：普通区间低频、强动作 4–8fps、无缝 `[0,T]`、观察/解释/未知分层、内容指纹版本复用，并绑定真实 locked reference SHA。
5. `fast_dag_v1` 影子 planner：一次返回所有 ready/waiting/blocked 分支；独立段可 wavefront，连续段等待紧邻前段 Gate 5；任何质量 FAIL 全局停止。
6. 受控图片并行：执行器最多 2 路，默认仍为 1；共享上传先完成，分支内命令保持顺序。
7. 指纹复用：相同视频包指纹复用已有 READY preflight，输入变化才创建新记录。
8. 上下文降噪：Gate 5 锁定分段视频后自动写 segment summary，失败不回滚 Gate 5；后续可用 segment context 轻量恢复。
9. source comparator：authority 路线的故事计划在进入门2人工审核队列前，必须获得绑定精确 source/story revision 与 SHA 的 PASS；观察、解释和不确定项分别校验。
10. 节点 checkpoint：task key 覆盖任务类型、标准化输入、依赖、source/story、模板/Skill、模型参数与代码版本；原子 claim、输出 SHA 复验、免费幂等有界重试，付费/非幂等禁止重复 claim。
11. 免费 DAG 执行：`batch-run --fast-dag-v1 --execute-free-prep` 仅执行本地 preflight 与 audit brief，受控并发、FAIL-fast，并写 trace/checkpoint；外部审核、画布和视频节点保持不可触达。
12. 连续性显式化：workflow v2 的故事计划强制每段填写 `continuityStrategy`，首段必须 `canonical_open`；旧 v1 仍可读取但不会被静默升级。

## 尚未完成或尚未证明

- `fast_dag_v1 --live` 明确禁用；现有 60 秒以上样本缺少经门2审核的显式连续性策略，不能据此做有效 legacy/fast 同样本验收。
- source comparator 已实现结构、绑定、逐项 coverage 与事实类别阻断，但事实内容本身是否符合原片仍需要人审；它不能取代门2。
- checkpoint 已覆盖 fast DAG 的本地免费准备节点；外部审核、图片生成、视频生成等全链任务尚未全部迁移到统一 checkpoint 执行器。
- 没有做付费图片或视频测试；无需为结构改造消耗额度。
- 1–2 小时目标仍是验收目标，不是当前已证明结果。

## 验证记录

- 新增/相关定向测试：98/98 PASS，覆盖入口、trace、source fact、source comparator、DAG、免费准备、task checkpoint、受控并行、preflight 复用、Gate 5 摘要。
- 全量 `npm run verify`：588 项中 587 PASS、1 FAIL。
- 唯一 FAIL 在修改前基线已存在：`tests/commands/depth-plan.test.js` 期待“近处为白，远处为黑”，当前锁定模板写“近处白色，远处黑色”；与本轮优化无关，未通过改断言掩盖。
- CLI smoke：默认 v2 初始化 → intake-video → reference auto-lock → next=prepare_creative_brief → trace-report，全部成功。

## 《吃排骨》只读样本结论

- 当前 canonical segmentation 为 12 段、151 秒，12 段都没有显式 `continuityStrategy`。
- 按现有 fail-safe 规则，除首段外 11 段都会要求 observed handoff；在视频准备边界，legacy 与 fast DAG 都只能安全推进首段，预期加速为 0%，未达到 30% 切换阈值。
- 项目没有当前 `batch_generation_approval` 记录，只有旧版 `project_generation_policy`，不能伪造成新批次批准做 live/付费回放。
- 决策：不对该项目打开 `fast_dag_v1 --live`。未来项目必须在 Gate 2 明确区分 `canonical_open`、`editorial_cut` 与 `continuous_proxy_handoff`；旧项目只有经过用户复核的策略迁移后才可解除默认串行。
- 即便视频段必须连续，canonical 人物/产品/场景、独立资产和不依赖尾帧的图片任务仍可使用最多 2 路的受控并行；当前样本已完成，无法从历史日志可靠反推真实节省时间。

## 下一验收动作

在下一个 60 秒以上、门2已明确审核 `continuityStrategy` 的项目上做对照验收，不改旧项目 canonical artifact：

1. 先跑 legacy planner 并记录 ready/action 数、目录读取数和 trace；
2. 再跑 `batch-next --fast-dag-v1`，比较可并行 wave、重复 preflight 和连续依赖；
3. Gate 合规必须 100%，成功节点重复数必须 0，质量合同不得下降；
4. 改善不足 30% 或出现错误依赖时保持 shadow，不切 live；
5. 免费准备节点现已可在 flag 下执行；通过对照验收后再决定是否把它设为默认，视频 live 始终保留 Gate 4 用户点击。
