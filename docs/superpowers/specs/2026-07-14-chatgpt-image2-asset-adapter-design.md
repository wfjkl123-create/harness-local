# ChatGPT Image 2 资产适配器设计规格

日期：2026-07-14  
状态：已完成对话确认，等待书面规格审阅

## 1. 目标与边界

- [KNOWN] 资产图默认由当前 Codex 对话通过内置图片生成工具执行，请求引擎记为 `chatgpt-image2`。
- [KNOWN] LibTV 保留为人工明确选择的备用生图引擎，不再是默认路径。
- [FRAME] 本地 Harness 不伪装成能够直接调用 Codex 内置生图工具；它负责编译不可变请求、验证输入和输出证据、持久化运行记录及执行人工审核门禁。
- [FRAME] 本次不增加 OpenAI Images API、`OPENAI_API_KEY` 或无人值守图片生成。
- [FRAME] RunningHub 视频生成、精确指纹付费批准及视频恢复机制不受本设计改变。

## 2. 执行面与证据真实性

- [KNOWN] 默认执行面为 `codex-built-in-image_gen`，不需要用户另行配置 `OPENAI_API_KEY`。
- [FRAME] 运行证据必须区分用户请求的引擎与工具实际报告的模型。
- [FRAME] `requestedEngine` 固定记录为 `chatgpt-image2`；只有工具返回可核验模型标识时才填写 `reportedModel`。
- [FRAME] 工具未报告模型标识时，`reportedModel` 必须为 `null`，禁止伪造为 `gpt-image-2`。
- [FRAME] Codex 生成的项目资产必须复制到当前项目目录，不能只保留在 Codex 默认生成目录或临时位置。

## 3. 总体数据流

```text
已锁定剧本与分镜
-> 编译资产清单
-> 人工批准资产清单
-> Harness 创建不可变 Image 2 请求
-> Codex 读取请求并逐张调用内置生图工具
-> 成图复制到项目暂存目录
-> Harness 验证请求指纹、输入 SHA 和输出 SHA
-> 登记为 draft 资产
-> 人工审核
-> 通过后 locked；不通过则保留失败图并创建新 revision
```

- [FRAME] 每张图绑定一个引擎和一个请求。
- [FRAME] Image 2 与 LibTV 不能在同一个请求中混用。
- [FRAME] 切换引擎必须创建新请求和新 revision，旧请求、旧图片和旧运行证据全部保留。
- [FRAME] Image 2 请求失败后不得自动改用 LibTV，也不得自动重复生成。

## 4. 一图一责与参考图分工

- [KNOWN] 一图一责继续作为硬门禁。
- [FRAME] 人物信息板只控制人物身份、脸、发型、身形和妆造，不控制场景、剧情动作、镜头调度或最终调色。
- [FRAME] 产品图只控制产品结构、材质、颜色和不可改变细节。
- [FRAME] 场景多视图只控制空间外观、结构、门窗、家具、固定锚点和光源方向。
- [FRAME] 全场景俯拍图只控制完整空间布局，不承担人物与摄影机调度。
- [FRAME] 交接图只表达上一段真实结束时的人物、产品、道具和摄影机关系。
- [FRAME] 本段人物-镜头调度图只表达本段人物路径、朝向、机位和运镜路径。
- [FRAME] 故事板只控制构图、景别、动作节点和视觉节奏，不覆盖正式人物与产品外观。
- [FRAME] 每张参考图必须声明唯一用途；请求必须列出该资产不得控制的维度。

## 5. 图片生成请求契约

每个请求至少包含：

```json
{
  "id": "image-request-character-main-v1",
  "assetId": "character-main",
  "revision": 1,
  "scope": "project",
  "segmentId": null,
  "status": "prepared",
  "requestedEngine": "chatgpt-image2",
  "executionSurface": "codex-built-in-image_gen",
  "responsibility": "只负责女主身份、脸、发型、身形、黑裙与鞋",
  "mustNotControl": ["场景", "剧情动作", "镜头调度", "最终调色"],
  "promptPath": "prompts/character-main-v1.txt",
  "promptSha256": "<sha256>",
  "references": [
    {
      "artifactId": "female-face-reference",
      "role": "锁定脸型、五官、年龄感与发型",
      "path": "assets/source/female-face.png",
      "sha256": "<sha256>"
    }
  ],
  "outputSpec": {
    "aspectRatio": "3:4",
    "quality": "high",
    "background": "中性灰"
  }
}
```

- [FRAME] `responsibility` 必须是一个核心目标。
- [FRAME] `mustNotControl` 必须是非空数组。
- [FRAME] 每个 reference 必须绑定已锁定项目内文件、职责、相对路径和 SHA-256。
- [FRAME] 项目级请求的 `segmentId` 为 `null`；段落级请求必须绑定 canonical locked segment。
- [FRAME] 提示词、参考图、职责、输出规格或执行引擎发生变化时，旧请求立即失效，必须创建新 revision。
- [FRAME] 请求必须包含由全部不可变字段计算的指纹。

请求状态机：

```text
PREPARED -> CLAIMED -> RECORDED
                    -> FAILED
CLAIMED  -> UNCERTAIN
UNCERTAIN -> RECORDED
          -> CONFIRMED_NO_OUTPUT
```

- [FRAME] Codex 调用生图工具前必须原子认领请求；同一请求只允许一个 active attempt。
- [FRAME] `CLAIMED` 或 `UNCERTAIN` 请求禁止再次生图，直到已有结果被登记或人工确认没有可用输出。

## 6. 图片运行记录契约

成功运行记录至少包含：

```json
{
  "id": "image-run-character-main-v1",
  "requestId": "image-request-character-main-v1",
  "status": "SUCCESS",
  "requestedEngine": "chatgpt-image2",
  "executionSurface": "codex-built-in-image_gen",
  "reportedModel": null,
  "outputPath": "outputs/character-main-v1.png",
  "outputSha256": "<sha256>",
  "promptSha256": "<sha256>",
  "referenceSha256": ["<sha256>"],
  "generatedAt": "<iso-8601>"
}
```

- [FRAME] `record-image-result` 必须重新计算请求、提示词、参考图和输出文件的 SHA。
- [FRAME] 输出文件必须位于项目内，必须是可读普通文件，禁止通过符号链接逃逸项目目录。
- [FRAME] 一个请求只能登记一个成功输出；变体或再次生成使用独立 attempt 或新 revision，不覆盖成功记录。
- [FRAME] 图片生成失败时保存受控错误类别，不保存秘密或无法验证的远端信息。
- [FRAME] 图片已生成但项目落盘结果无法确定时，运行进入 `UNCERTAIN`，等待人工核对，不自动重试。

## 7. 命令与状态行为

新增命令：

```text
prepare-image-request
record-image-result
reconcile-image-attempt
```

### 7.1 `prepare-image-request`

- [FRAME] 从已批准资产清单读取一个待生成资产。
- [FRAME] 验证剧本、分镜、资产清单、参考图和当前段均满足既有 locked 门禁。
- [FRAME] 写入不可变请求、请求指纹和预期输出位置；Codex 即将执行时使用该命令的 `--claim` 选项原子创建唯一 active attempt。
- [FRAME] 不调用生图工具，不访问网络，不修改 LibTV。

### 7.2 Codex 执行

- [FRAME] Codex 读取请求文件，按照 reference role 加载实际图片，并一次只生成一个资产或一个变体。
- [FRAME] 生成后将选定输出复制到请求指定的项目暂存位置。
- [FRAME] Codex 不自行宣布图片通过。

### 7.3 `record-image-result`

- [FRAME] 验证请求指纹和全部输入 SHA。
- [FRAME] 计算输出 SHA，写入运行记录并创建 `draft` 图片 artifact。
- [FRAME] 随后复用现有 `submit-review`、`approve` 和 `reject` 人工审核流程。

### 7.4 `reconcile-image-attempt`

- [FRAME] 仅用于 `CLAIMED` 或 `UNCERTAIN` attempt。
- [FRAME] 人工确认已有本地成图时，把该文件绑定到原 attempt，再由 `record-image-result` 完成登记。
- [FRAME] 人工确认没有产生可用成图时，写入 `CONFIRMED_NO_OUTPUT` 及审核备注；随后才能创建新的 attempt。
- [FRAME] 对账不得覆盖旧 attempt，也不得把未核实状态当成失败后自动重试。

### 7.5 引擎路由

- [FRAME] 未指定引擎时默认 `chatgpt-image2`。
- [FRAME] LibTV 只在人工明确选择 `--engine libtv` 时执行。
- [FRAME] 现有 `generate-assets --live` 保留为 LibTV 备用入口，并要求显式 `--engine libtv`。
- [FRAME] Image 2 请求不新增独立付费批准门禁；RunningHub 视频生成仍必须使用现有付费批准。

## 8. `doctor` 与 `next` 行为

- [FRAME] LibTV 账户检查不再是全局硬失败。
- [FRAME] 只有当前准备执行的请求选择 `libtv` 时，LibTV 未登录才成为 blocker。
- [FRAME] `doctor` 对 Image 2 显示“需要 Codex 对话执行”，不得声称本地 CLI 已验证图片服务或模型身份。
- [FRAME] `next` 在存在 prepared Image 2 请求时，建议由 Codex 执行该请求，不得错误路由到 LibTV。
- [FRAME] 未准备请求时，`next` 仍从现有 locked 证据计算下一合法动作。

## 9. 《迟到的同学聚会》输入与资产顺序

- [KNOWN] 用户提供的执行版同时包含成片约束、全片空间地图、14 镜分镜表、6 段 Seedance 提示词、成功标准和单项修正词。
- [FRAME] 原文件永久保留，并派生为两个独立审核产物：剧情与全片约束版本、14 镜与 6 Generation 分镜执行版本。
- [FRAME] 派生拆分不改写原文件。

项目级资产按以下顺序建立：

1. 用户提供的收腹裤产品母图：只登记、审核和锁定，不重新生成。
2. 女主人物信息板。
3. 姐妹人物信息板。
4. 饭店包厢场景多视图。
5. 全场景俯拍图。
6. 实际反复出现或发生状态变化的重要道具图。
7. 女主必要状态图：憋气收腹、放松后黑裙褶皱、穿后正常呼吸且裙面平整。

段落资产按 G1 至 G6 即时建立：

- [FRAME] G1 使用初始站位图和本段人物-镜头调度图。
- [FRAME] G2 至 G6 必须先读取上一段人工批准的真实视频，生成独立交接图并经人工锁定，再生成本段调度图。
- [FRAME] 故事板根据实际 Shot、人物数量、动作幅度和调度复杂度在 6、9、12 格之间选择。
- [FRAME] 滑倒、双人扶起、产品展开和穿前穿后证明等复杂动作按实际节点触发故事板。
- [FRAME] 当前段视频未经人工批准，不生成下一段专用资产。

## 10. 失败与返工

- [FRAME] 身份错误返回人物资产或人物引用层。
- [FRAME] 空间错误返回场景俯拍图或调度图层。
- [FRAME] 产品错误返回产品引用或人物-产品状态图层。
- [FRAME] 动作错误返回故事板、动作节点或视频提示词层。
- [FRAME] 只有人工判断为纯随机偏差时，才允许保持输入不变再次生成。
- [FRAME] 人工指出的错误先成为 candidate rule；相关修复成功并经人工批准后才能升级为 hard rule。

## 11. 兼容迁移

- [FRAME] 已存在的 LibTV 请求、运行记录、审核记录和锁定资产保持有效，不重写历史。
- [FRAME] 新项目和新请求默认 `chatgpt-image2`。
- [FRAME] 老项目在未声明新引擎前保持可读取；重新生成时必须按新路由规则创建新 revision。
- [FRAME] 设计规格、实施计划、操作手册、`AGENTS.md` 和 CLI 帮助必须同步更新，不能保留“图片只能通过 LibTV”作为全局硬约束。

## 12. 测试策略

必须覆盖：

1. [FRAME] 默认请求使用 `chatgpt-image2`，且不生成任何 LibTV 命令。
2. [FRAME] 请求绑定职责、提示词 SHA、参考图 SHA、输出规格和执行引擎。
3. [FRAME] 任一已绑定输入变化都会使结果登记失败。
4. [FRAME] `record-image-result` 拒绝项目外文件、符号链接逃逸、重复登记和篡改输出。
5. [FRAME] 工具未报告模型时，`reportedModel` 保持 `null`。
6. [FRAME] Image 2 失败不会自动重试或切换 LibTV。
7. [FRAME] 只有明确 `--engine libtv` 才执行现有 LibTV 检查与路径。
8. [FRAME] 切换引擎必须创建新 revision，并保留旧失败证据。
9. [FRAME] 没有上一段 locked observed handoff 时，后续段落调度资产继续被阻断。
10. [FRAME] 端到端测试模拟请求准备、Codex 成图、结果登记、人工批准和下游编译。
11. [FRAME] 对抗性测试伪造请求指纹、替换参考图、覆盖图片和绕过人工门禁，全部必须失败。
12. [FRAME] `CLAIMED` 或 `UNCERTAIN` attempt 阻止重复调用；只有人工对账后才能继续。

## 13. 完成标准

- [FRAME] 规格、实施计划、操作手册、`AGENTS.md` 与实际行为一致。
- [FRAME] 默认生图路径为 Codex 内置 ChatGPT Image 2。
- [FRAME] LibTV 仅作为人工选择的备用路径。
- [FRAME] 新旧项目都能读取和验证历史证据。
- [FRAME] 全部自动测试通过。
- [FRAME] 为《迟到的同学聚会》完成一次真实项目级资产烟雾测试：图片保存到项目目录并经人工审核。
- [FRAME] 烟雾测试未通过时，记录失败并返工对应层级，不宣布迁移完成。

## 14. 明确不做

- [FRAME] 不由本地 Node CLI 自动调用 OpenAI 图片 API。
- [FRAME] 不由模型自动做最终审美审核。
- [FRAME] 不自动把失败图升级为可用资产。
- [FRAME] 不一次性生成 G2 至 G6 的未来调度图。
- [FRAME] 不修改用户提供的原始执行版内容。
