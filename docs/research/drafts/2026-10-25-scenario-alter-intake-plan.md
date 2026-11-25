# scenario-alter Skill 引入方案（v3，部分已落地）

状态：用户 2026-10-26 授权按节奏落地。不改变任何规则、门禁或默认值。

## 进度（2026-10-26）

| 项 | 状态 | 文件 |
|---|---|---|
| D0 + D5 方法卡、路由入口、覆盖清单 | 已完成 | `knowledge/replication-library/workflows/10-source-video-edit-method.md`；`09-remake-control-router.md`、`README.md`、`COVERAGE.md` 加入口 |
| 方法台账 | 已完成（21 项） | `docs/research/source-edit-method-ledger.json` + `tests/knowledge/source-edit-method-ledger.test.js` |
| D1 + D2 原片对照自检、差异片段 | 已完成（Node 实现，不引入 Python 依赖） | `src/domain/video-source-diff.js`、`src/adapters/ffmpeg-media.js`、`src/services/video-source-diff-service.js`、`src/commands/video-diff-check.js`；`npm run video:diff-check` |
| D3 多版本对照 | 已完成 | `src/services/video-versions-reel-service.js`、`src/commands/video-versions-reel.js`；`npm run video:versions-reel` |
| D-LibTV 放开 2.0 | **暂缓** | `libtv-video-generation-service.js` 有其他工作的未提交改动，等那部分提交后再做，避免混改 |
| D4 提示词自动检查 | 待 2.0 实测后 | — |
| D6 手机素材预处理 | 低优先级，未做 | — |
| 自检阈值校准 | 待真实项目 | 现阈值来自原 Skill 的 2.5 实测，标"未校准" |

## 来源

| 项 | 值 |
|---|---|
| 文件 | `/Users/wangfan/Downloads/scenario-alter-skill.zip` |
| SHA-256 | `bb956f8df8b306141b996aaf7405ec3fc0a3448ecdd3812e98658056812f1932` |
| 许可 | MIT（引入其代码时保留原作者声明） |
| 证据性质 | 第三方在 Scenario 平台 + Seedance 2.5 上的自述实测，本仓库未复现 |

## 用户已定（2026-10-25）

- **声音永远开启。** 不采纳该 Skill 关闭声音的做法。
- **自检结果只作参考。** 过不过由用户决定，工具不得自动打回或自动通过。
- **480p 就是最终画质。** 不做"低清草稿再升 1080p"。
- **结尾走样不自动裁剪。** 工具把有差异的片段单独截出来给用户看，裁不裁由用户判断。
- **多版本需要。** 包括同一需求的多次重跑（第一遍失败、第二遍成功），以及同一原片换不同内容。
- **不采纳"最多同时 5 个任务"。** 那是 Scenario 平台的限流经验。
- **平台平替为 LibTV。** 默认 Seedance 2.0；2.5 太贵，替换内容、背景时不默认使用。

## 平台平替

该 Skill 在 Scenario 平台上调用了四类模型，逐一对应：

| Skill 里的用途 | Skill 用的模型 | Harness 平替 | 备注 |
|---|---|---|---|
| 视频编辑（拿原片改内容） | Seedance 2.5 编辑模式 | LibTV 官方 CLI，**默认 Seedance 2.0** | 见下方"待核实 1" |
| 草稿升 1080p | Seedance 2.5 Draft Complete | 不需要 | 480p 即最终 |
| 目标帧（在原片一帧上先画好改动） | Gemini 3.0 Pro 图片编辑 | 现有图片路线（P13）执行，方法本身作为可选方法保留 | 见 D0，与现有流程组合使用 |
| 新场景环境声 | ElevenLabs 音效 | 不需要单独做 | 声音永远开启，由视频模型生成 |

视频编辑平替的代码缺口：用户确认（2026-10-26）**Seedance 2.0 在 LibTV 上可以上传原片直接改**。但 Harness 代码把这条路锁死在 2.5 上：

- `src/services/libtv-video-generation-service.js:404`：`videoEdit2video canvas plans require Seedance 2.5`
- `src/services/source-modification-execution-service.js`、`source-modification-canvas-batch-service.js`：`MODEL = 'Seedance 2.5'`

另外，`knowledge/seedance-2.5/harness-routing.md` 中"LibTV 无 2.5 可解析别名"已过时，`src/domain/video-model-profile.js` 已有 `star-video2.5`。

## 要做

| # | 内容 | 落点 | 说明 |
|---|---|---|---|
| D0 | **目标帧方法与现有流程组合**：保留它"在原片一帧上先把改动画好，交给视频模型照着改"的方法，作为可选方法与 Harness 现有的源首帧修复和资产职责绑定并存。按素材条件选用或组合，见下方"目标帧怎么选" | `knowledge/seedance-2.5/prompt-contracts.md` 候选段 + 方法台账 | 不二选一；出图仍走 P13 记录模板与 Skill 来源 |
| D-LibTV | **源片修改放开 Seedance 2.0 并默认使用**，2.5 作为按需升级 | 上述三个文件 + 对应测试 | 改执行代码，需单独做；先用 LibTV CLI 免费读取 2.0 的 schema，确认它对应哪种模式（`videoEdit2video` 或带参考视频的 `mixed2video`），再改；跑相关测试、`npm run test:e2e`、`npm run verify` |
| D1 | **原片对照自检工具**：逐帧比对原片和成片，查帧数、改动有没有生效、动作是否对得上、跳帧、冻结、结尾走样 | 新 Python 脚本（改写自 `alter_check.py`，按 Python 管理政策登记），加 Node 包装服务 | 结果只作参考证据，不写入审核决定；判断标准先标"未校准"，因为原阈值在 2.5 上测得，2.0 需重新校准 |
| D2 | **差异片段截取**：对自检发现的每个可疑区段（含结尾走样），截出原片与成片左右对照的小视频和截图 | 同上工具的输出 | 供用户判断能否接受，不自动裁剪 |
| D3 | **多版本对照合集**：同一原片的多个版本（重跑或不同改法）按同一时间轴排列，带原片做对照 | 改写自 `alter_versions.py` | 只读已有成片，不触发生成 |
| D4 | **提示词自动检查**：三种改法（替换某样东西 / 换人或换场景 / 换画风）各用固定开头；换画风时禁止写"保持光线、场景"；换衣服时人物描述不得带被换的衣服 | `src/services/seedance-prompt-lint-service.js`，新增可选字段，不填就不启用 | 规则来自 2.5 实测，在 2.0 上是否同样成立待验证 |
| D5 | **经验笔记（候选）**：一次只改一样东西；换画风时把背景也写成"画出来的"；目标帧出图后放大到 100% 检查光线和比例，换人时新人穿原片衣服，换场景时人物大小和位置不变 | `knowledge/seedance-2.5/prompt-contracts.md` 候选段；方法台账 `docs/research/realism-method-ledger.json` 登记 | 只是候选，不升级为硬规则 |
| D6 | **手机素材预处理（低优先级）**：HDR 转普通、旋转、帧率不稳 | 改写自 `alter_prep.py`，产物登记为源派生产物 | 用户一般不用手机素材，保留但最后做 |

### 目标帧怎么选

| 素材条件 | 建议 |
|---|---|
| 替换的东西在特写里看得清，如手里的产品、衣服 | 用目标帧：在该物件最大、最少被遮挡的一帧上画好改动。产品结构仍由 Harness 的标准产品图负责，两张图一起绑定（目标帧当 `@image1`，产品图当 `@image2`） |
| 画面小、动作快、运动模糊 | 只给产品图也可能够用；两种都试，留住整段连续性更好的那条 |
| 换人 | 目标帧里的新人要穿原片的衣服，否则参考图的衣服会混进来 |
| 换场景 | 目标帧里人物大小和位置要与原片一致，否则对不齐 |
| 换画风 | 先只用提示词；背景仍是照片感时，再把第一帧重画成该风格，并绑定为"结果的第一帧" |
| 同一产品出现在多个镜头 | 先做一张产品图，每个镜头的目标帧都用它，保证一致 |

每张目标帧出 2 张候选，放大到 100% 检查光线方向、比例、有没有文字，再选 1 张。

## 不做

- 关闭声音，或另外生成环境声后替换。
- Scenario 平台的上传、报价、提交流程。
- 低清草稿升 1080p。
- 自动裁剪结尾。
- "最多同时 5 个任务"和"卡住 15 分钟自动重跑"。
- Harness 已有的功能：保留原片声音选项、先修好源首帧再交给视频模型、过滤不绕过、参考图不放文字、长片分段账本。

## 待核实

1. ~~Seedance 2.0 能不能在 LibTV 上拿原片直接改~~：用户已确认可以（2026-10-26），转为 D-LibTV。
2. **D4 的提示词规则在 2.0 上是否成立**：需在一个用户授权的项目里实测后再决定是否保留。

## 建议顺序

1. D0 + D5 登记（只改文档）。
2. D1 + D2 自检与差异截取（纯本地、不花钱）。
3. D3 多版本合集。
4. D-LibTV 放开 2.0（改执行代码，单独做）。
5. D4 提示词检查（在 2.0 上实测后定）。
6. D6 手机素材预处理。
