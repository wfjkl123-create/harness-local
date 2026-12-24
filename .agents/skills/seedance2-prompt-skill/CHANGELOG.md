# 改动记录

每次改 Skill 记一条：改了什么、为什么、依据哪次成片或哪句用户纠正。

## 2026-12-07 瘦身第一步：新入口 + 两张题材卡

- **改了什么**：SKILL.md 从 61KB、约 600 行的路由页，改成约 15KB、172 行的主写法（合并原 ref 00、ref 49 核心、原 SKILL.md 黄金铁律与 B0 自检、ref 46 正文卫生、ref 52 台词模式）。新增 `genres/dialogue-drama.md`（范例：石狮子第六版 F）和 `genres/explainer.md`（范例：外星人试衣间 v5 B1）。路由改成只深一层：入口 → 一张题材卡 + 一张模型卡（+ 用到时一张操作卡）。
- **默认值变化**：镜头密度不再全局“15 秒 7 到 8 镜”，按题材给默认，有对白的剧情 15 秒 3 到 5 镜、单镜 2.5 到 4 秒；默认模型与分辨率不再在 Skill 里抄数值，以 Harness quick-intake 为准；取消“所有任务先读 ref 27”和 Seedance 2.5 双源验证强制门。
- **为什么**：外星人系列复盘第三节第 7、8 条：1.5 秒一镜做出“太呆、对白僵硬”的片子；Skill 太大，对话里约 48 次被压缩截断，实际只读 ref 00/49/51。方案见 Harness `docs/research/2026-12-07-提示词Skill瘦身方案.md`。
- **没动的**：`references/` 全部原样保留在原位置，旧文件作为资料库按需搜索；完整备份在 `~/.codex/skills/_archive/seedance2-prompt-2026-12-07-full/`（其中 SKILL.md 改名为 SKILL.md.archived，避免被当成第二个 Skill）。
- **还没做**：其余题材卡（UGC、手作快切、特效变身、打斗舞蹈、一镜到底）和模型卡仍指向旧 ref；旧 ref 移入 `library/` 与归档；`evals/` 固定小样。

## 2026-12-07 盲测后补漏

- 一个不带上下文的子代理只读 SKILL.md + dialogue-drama 卡，写了一条外卖员送餐的 15 秒对白段：4 镜（3 / 5.5 / 2 / 4.5 秒），对白和反应时间够，自查完整。它报了 13 处不清楚的地方。
- 据此补了：开写前亲眼看参考图、缺人物图或反打场景图先说；用户在请求里直接给剧情算已确认；视角度数与毫米对照；老人语速、时间按规划速度留；剧情里要说出口的推辞写进台词清单；整体基调可单独成块；Seedance 2.0 在 LibTV/Higgsfield 上不读即梦卡；自查里“痛点物理原因”限带货科普；资料库读取口径统一。

## 2026-12-07 补齐题材卡和模型卡

- **新题材卡**：`talking-ad`（口播带货/UGC，取自 ref 08、09、52 和果冻文胸、1130 批教训）、`replication`（A 类三换/简单复刻，指向 Harness recipe-a 模板和 film 工具，只补工具填不了的字）、`craft-montage`（原 ref 00 的李子柒式快切规则搬到这里）、`vfx-transform`（ref 06 精华 + 状态图/3D 硬控 + 外星人系列接点、追逐、变身教训）、`action-dance`（接触链、追逐前沿、原创不绑宫格）、`long-take`（原 ref 52 §5）。
- **搬家**：ref 53 → `genres/footage-rewrite.md`，ref 54 → `models/happywan.md`，ref 10 → `models/jimeng-web.md`；原位置留一行指路。
- **新模型卡**：`seedance-2.5`（主操作选择、输入快照、30 秒时间轴写法、Flash 和审核的坑）、`magi-2`（第 30、32、41 条）、`wan`（短窗修声音、删台词全文、原创剧情不用）。
- **入口**：第 7 节路由全部改指新卡；操作卡（延长、白模、宫格、编辑）暂时仍指 refs 17–20。
- **范例待补**：talking-ad、craft-montage、vfx-transform、action-dance、long-take 还没有用户认可的成片提示词，卡里标了“待补”，不拿外部模板凑。

## 2026-12-07 第二次盲测后补漏

- 盲测：子代理只读 SKILL.md + vfx-transform + magi-2，写“吸气扣裤子、扣子崩飞打到猫”12 秒 4 镜，因果和审核尺度都守住。
- 补了：题材两种都沾时第二张卡只读“最容易错的事”；看不到图时风格标签按基调卡、没有就不写具名标签；缺动作参考也要先说；瞬间因果事件的短镜写法；密度表按比例折算；动物角色写法；剧情需要衣服敞开时用衣服层叠解决；MAGI-2 的分辨率说明和状态图用法；卡片里的资料路径统一成 `../references/`。

## 2026-12-07 归档与资料库

- **退役 27 个文件**到 `~/.codex/skills/_archive/seedance2-prompt-2026-12-07-retired/`：ref 22–24、27、29–38、48，2.5 覆盖/双源 JSON，8 个 2.5/融合/导入校验脚本及其用例，`backups/`。
- **保留**：叙事表演校验（ref 39 + `validate_narrative_performance*.py` + `verify_narrative_performance_report.py`，Harness P14 规定要跑）、空间光学校验（打包工具要跑）、`commercial-direction/`（Harness knowledge 的镜像，打包工具比对两边一致；顺手把镜像的 README 同步回主档版本）、`seedance20-v67/`、`external-skills/` 等原文目录。
- **资料库**：没有把 `references/` 改名为 `library/`。改名要改几十处链接和 Harness 里的路径，收益只是名字；改为新增 `references/INDEX.md` 当资料库目录，SKILL.md 第 8 节指向它。
- **SKILL.md**：第 6 节加了 Harness P14 的叙事校验一行；第 8 节改为先看 INDEX。
- **Harness 同步**：`tools/prompt-skill-bundle/build.sh` 去掉已退役的 3 个校验调用、更新说明文字；`tools/prompt-skill-bundle/README.md`、`docs/rules/director-intake.md`、`knowledge/cinematic-playbook/README.md` 去掉对 ref 48 的指向。

## 2026-12-08 对白剧情卡加候选写法

- `genres/dialogue-drama.md` 新增“候选写法：极简骨架 + 电影对标”（来源：刺猬星球 super-i.cn/info-3145，只记我们的总结）。用户原话：“让瘦身那个对话把对标写法并进对白剧情卡”。
- 带上已和用户对齐的限制：只用于对白表演段；状态、身体、尺度照旧硬控；点名电影可能被版权审核拦，被拦退回只写特征；片名随基调卡先定、全片统一；不做测试片，下一个真实对白段新旧两版并排给用户选；第一次成片被采用后才转默认。

## 2026-12-10 感觉写成“之前 → 过程 → 余波”

- **改了什么**：SKILL.md 4.2 加一条默认写法，第 6 节自查第 2 条加“余波看得见”。完整对照表在 Harness `knowledge/prompt-writing-direction/README.md`。
- **为什么**：用户学习刺猬星球第 97 节（super-i.cn/info-3146）后要求推广到氛围、情绪、活人感等非打戏场景，原话“写进去”。
- **限制**：没有用我们自己的成片验证过；情绪戏写疏，避免“像执行动作清单”。

## 2026-12-11 Joey 8 个 Skill 消融后只改三句

- **改了什么**：`genres/vfx-transform.md` 三处原句改写：镜子多人改用机位解决；写过仍没做到的换控制、不重复写；比喻名词会被照着画。
- **为什么**：用户要求优中选优。八条候选规则整包盲测没有提升（11.5 对 11.75，满分 28），不合并；这三句来自我们自己的成片，不是照抄外部 Skill。
- **记录**：Harness `docs/retrospectives/2026-12-11-joey-skills-ablation/实验报告.md`。

## 2026-12-16 并入 Seedance 2.5 官方 sd25-pe

- **改了什么**：官方原文（0.1.1）存 `references/external-skills/sd25-pe/SOURCE.md`；`models/seedance-2.5.md` 加“官方写法逐项裁决”和更新方法，30 秒时间轴示例改成整数秒；SKILL.md 第 7 节改为只要是 Seedance 2.5 就读这张卡（原来 15 秒以内不读）。
- **为什么**：用户先要求安装 sd25-pe，随后说“并进去”。单独安装会成为第二个视频提示词入口，而且它每个会话会自动联网更新自己。
- **限制**：裁决表是读官方原文对照我们的规则写的，没有用成片验证；普通生成沿用主写法骨架、没有改用官方模板，是我们的判断。
