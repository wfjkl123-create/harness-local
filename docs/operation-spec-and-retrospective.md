# 项目规格与按需复盘

## 实际入口

`AGENTS.md` 接入本合同；`resume-context` 自动返回 `brief/operation-spec.json` 的最新内容与 SHA，不选历史副本。已有项目没有此文件仍按原流程恢复，不自动填默认值或改项目。开始制作/局部修改时，AI 从当前请求、恢复包、当前锁定合同与已有交接补齐模板，保存唯一 `brief/operation-spec.json`；不要创建第二份“最新规格”。这里是操作范围索引，不替代状态机、当前 canonical 产物或原付费授权。

AI 先补已知，只问会改变方向的未知。用户决定用途、正式采用版本、优先级与取舍；AI负责工具能力、实际参数、参考媒体绑定与输出验收。规格只记录相关已知项：用途与探索/生产模式、唯一底稿来源、允许变更、不变项、参考职责/禁止迁移、分辨率/比例/时长/工具等。未知不靠默认值补全；关键缺口只暂停依赖动作。每次改变规格增加 revision，并在 source 记录变更来源与原因；旧版本留项目既有历史，不充当 current。

`templates/project/operation-spec-input.json` 是待填写模板。`parameters` 不带480P或模型默认值；具体项目已确认480P才填写 `resolution: "480p"`，不因原片、平台默认值或“继续”升级720P。仓库 `AGENTS.md` 第5–11行、`docs/480p-default-policy-20261001.md` 第3行已记录10月1日用户对整个Harness的统一480P要求，`src/config/defaults.js` 以 `VIDEO_DEFAULT_RESOLUTION` 实现。本轮不撤销这项既有政策，也不将它推广至其他仓库；本次未独立核对当时用户原对话，模板不能重新授权或改写既有政策。

`references` 每项填 `id/purpose/forbiddenTransfer/bindingStatus`；`unbound` 表示未有执行绑定记录，`recorded` 只表示已有绑定记录，绝不等于工具实际绑定已验证。记录实际素材路径/SHA、工具回执路径、节点/平台编号等已有证据字段；原素材、提示词文字或“肩带参考已上传”不能冒充实际输入。AI仍须用现有编译器/官方工具读取媒体绑定和真实参数，对照当前SHA与节点。无法做到时报告阻塞，不猜结构。

## 最小离线检查

保存项目内候选操作（可使用 `templates/project/operation-proposal-input.json`），执行：

```bash
node src/cli.js resume-context --project "$PROJECT"
node src/cli.js check-operation-spec --project "$PROJECT" --proposal brief/operation-proposal.json
```

检查最新 revision、允许变更、已知参数与参考记录；不一致CLI退出1。仅改画质不得改变身份，局部换色不得改商品结构。偏好探索、新增范围、平台限制与修错分别写 `changeCategory`：`preference_exploration/new_scope/platform_limit/correction`。分类不自动证明归因，也不授权越界；探索方向变化先更新获准规格，不能算执行错误。

稳定、明确、低风险的小任务直接做，不强制小样。关键动作/结构不确定或昂贵批量，先验证最小代表样本再扩量；复杂集成先跑真实小闭环。沿用安全必需审批，不加固定多道门。实际状态报告进行/暂停/阻塞/完成，并附范围、当前版本、证据与下一步；检查 `consistent`、测试通过、准备画布或技术预览均不等于最终完成。规格检查不会验证视觉、真实绑定、工具兼容，目前LibTV的 `prepareLibTvVideoCanvas` 在上传前、`executeLibTvVideo` 在认领付费批准前自动检查已有规格中的分辨率、比例、时长、模型、工具，以及输入媒体ID/可选SHA。无规格的旧项目不新增闸门；不自动改变任何参数。未知参数列为未检查，画质/身份等语义范围仍由操作检查与实际验收核实。RunningHub、机械专用画布、KOC等独立入口尚未自动接入，不代表所有生成器已有强制闸。

## 按需7–15天跨对话复盘

用户要求复盘时读取 `templates/project/cross-dialogue-retrospective.md`。先列可访问对话/委派记录及项目清单、时间窗、覆盖缺口；按确切项目ID拼接最新版本链，不能按相似标题合并。已有 `historical-replay-baseline` 可补本地证据，但不能代替跨对话清单，也不证明全量访问。失败、中断、成功但返复修改均保留；证据不够标未知，分别归因用户取舍、AI执行、共同规格缺口、平台限制或未定。

不自动运行历史批量回填、修改业务项目或生成付费小样。复盘只提炼有证据的SOP与指标，不能用测试通过率替代视觉合格率。
