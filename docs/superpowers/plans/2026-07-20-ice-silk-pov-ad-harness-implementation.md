# 冰丝裤第一视角广告 Harness 实施计划

> **执行说明：** 本计划获人工批准后才可实施。实施阶段使用 `superpowers:executing-plans` 或 `superpowers:subagent-driven-development`，逐任务执行、逐门禁停下，不得把计划视为批准、锁定或付费授权。

**日期：** 2026-07-20  
**状态：** 待人工审核  
**权威创意规格：** `docs/superpowers/specs/2026-07-20-ice-silk-pov-ad-creative-design.md`  
**目标项目：** `projects/ice-silk-pov-ad-001`（当前不存在）  
**交付边界：** 三个分别人工批准的视频段及其资产、提示词、运行与审核证据；不拼接、不加字幕/BGM/Logo、不发布。

## 1. 实施目标与第一性约束

### 1.1 最终结果

在不复用旧收腹裤内容的独立项目中，生产三个约 8 秒、9:16、720p 的真人实拍质感视频段：

- `segment-001`：A 发现浅蓝冰丝裤腰边，B 被关键词触发；
- `segment-002`：三位女性形成不规则半圆，以异步眼神完成共同记忆反应；
- `segment-003`：C 递 `CUE-02`，A 以台球双关收尾，三人异步回头。

三段的每一帧均受 `POV_LOCK` 约束。男主始终是摄影机，不出现脸、身体、倒影或第三人称视角，也不说话。

### 1.2 不可变创意锁

- 三位女性均为原创东亚成年人，视觉年龄 25–29 岁，不模仿现实人物。
- A：黑色长直中分发、方领长袖黑色包臀裙；B：深棕黑长卷偏分发、细肩带黑色包臀裙；C：黑色顺直中长低束发、高圆领短袖黑色包臀裙。
- 三人全程穿 20D 半透明哑光黑色连裤丝袜和黑色闭口约 5cm 中跟鞋；不得变为裸腿、网袜、过膝袜、后缝袜、吊带袜或亮面乳胶。
- 产品唯一母版为 `/Users/wangfan/男士内裤/light-blue-boxer-briefs-gray-three-view.png`；只短暂露出约 2cm 腰边和极少量网眼面料，不出现文字、Logo、品牌、裸露或敏感区域。
- 参考视频只使用 `/Volumes/WD_BLACK/AI学习文件/WF.library/images/MPZ3SAVC4OV4D.info/20240607-141243.mp4` 前 12 秒的节奏与调度证据，不转移人物、第三人称镜头、品牌、UI、文字、音频或声线。
- 唯一场景为晚间高档私人台球包间；空间锚点、灯光、球位、`CUE-01`、`CUE-02` 按创意规格锁定。
- 自然普通话；A/B/C 使用三条互不相同的原创 AI 声线；无男声、旁白、字幕、屏幕文字、Logo、BGM。
- 任一付费生成均需先 dry-run，再由人工批准精确指纹；禁止自动付费重试。

### 1.3 已确认的当前能力缺口

以下是对 `main@32eba82` 和 `feat/replication-workflow@c775c77` 的只读核对结果：

1. `main` 已实现 locked 资产、人工审核、分段合同、质量量表、observed handoff、RunningHub 指纹批准和不确定性门禁。
2. `main` 的 Seedance 包支持 9 图、3 视频、3 音频槽，但当前资产职责类型全部是视觉类型。
3. `feat/replication-workflow` 目前只完成已批准复刻计划的“提交 1：模板与操作手册”；`reference_video`、`shot_table`、`audio_reference` 等尚未实现，不能按文档假定可用。
4. `codex/chatgpt-image2-assets@8f24113` 已在独立 worktree 实现项目资产清单、不可变图片请求、项目级/段落级图片生成和官方 LibTV CLI 执行面，但尚未合并进 `main`。本项目需要它，不能用当前 `generate-assets` 冒充项目资产生成器。
5. Harness 没有内建 AI 声音生成器。已安装的 ChatCut voice 能力可通过 Doubao 生成中文 TTS，但必须先由人工试听并确认具体 `voiceId`；生成结果仍需复制到项目、计算 SHA、机审和人工锁定。
6. 当前 `generate-assets` 把所有共享源都按图片上传给 LibTV。加入音频资产前必须让 LibTV 计划忽略非图片源，否则会把 `.wav/.mp3` 错当图片输入。

因此实施必须依次经过：**复刻能力前置完成 → 声音输入语义补齐 → 新项目生产**。任一前置未通过，禁止创建付费任务。

## 2. 总体实施路径

```text
Gate 0  审核并合并图片资产工作流；完成并合并复刻工作流通用能力
  ↓
Gate 1  增加 voice_reference 身份证据及逐段 dialogue_track 音频映射
  ↓
Gate 2  初始化独立项目，登记并锁定 brief/script/shotlist/rubric/reference/product
  ↓
Gate 3  人物、服装、场景、空间、表情、调度资产逐项生成/机审/人审
  ↓
Gate 4  三条 AI 声线试听选择 → 分句生成 → 时长核对 → 机审/人审/锁定
  ↓
Gate 5  锁定 3×8 秒分段、合同和提示词
  ↓
Gate 6  segment-001 dry-run → 人工付费批准 → live → 四遍审核 → observed handoff
  ↓
Gate 7  segment-002 同流程，必须消费 segment-001 的真实 observed handoff
  ↓
Gate 8  segment-003 同流程，必须消费 segment-002 的真实 observed handoff
  ↓
Gate 9  verify-delivery，仅交付三个分别批准的视频段与证据
```

## 3. 软件前置实施（先测试，后代码）

### Task 1：集成图片资产工作流与复刻工作流

**依赖 A：** `docs/superpowers/plans/2026-07-14-chatgpt-image2-asset-adapter-implementation.md`，实现分支 `codex/chatgpt-image2-assets`。  
**依赖 B：** 已批准的 `docs/superpowers/plans/2026-07-18-viral-replication-workflow-plan.md`，实现分支 `feat/replication-workflow`。  
**本任务不重复定义两份已批准计划；只定义本项目所需的集成顺序与验收。**

**只读检查：**

```bash
git -C .worktrees/chatgpt-image2-assets log --oneline main..HEAD
npm --prefix .worktrees/chatgpt-image2-assets run verify
git -C .worktrees/replication-workflow log --oneline main..HEAD
npm --prefix .worktrees/replication-workflow run verify
node .worktrees/replication-workflow/src/cli.js --help
```

**集成顺序：**

1. 先对 `codex/chatgpt-image2-assets` 做独立代码审核，确认 `project-assets`、`prepare-image-request`、`execute-image-request`、`record-image-result`、图片 attempt 对账和 LibTV CLI 证据链与现有门禁兼容；
2. 由人工决定合并图片资产分支；
3. 将 `feat/replication-workflow` 更新到合并后的主线，再按其原计划完成提交 2–7；
4. 冲突必须按两份权威设计重新推导，不能为了合并通过删掉任何 SHA、人工审核、机审、uncertainty 或 locked 门禁；
5. 复刻分支完成独立审核后，再由人工决定合并；
6. 最后在合并后的主线实施 Tasks 2–3 的 voice support 和项目回归夹具。

**完成条件：**

- `reference_video`、`shot_frames`、`storyboard_sheet`、`shot_table`、`replaced_storyboard`、`audio_reference` 均有状态机、Schema 和测试；
- `project-assets --scope project` 对应的 manifest 审核、`prepare-image-request`、`execute-image-request --dry-run/--live` 与 image attempt 对账在主线可用；
- LibTV 图片 live 只使用官方 `libtv` CLI，不使用 HTTP、浏览器自动化或猜测模型字段；
- `segments --from-shot-table`、复刻模式 `compile-seedance`、机审前置记录、`doctor`、`next` 可用；
- `npm test`、`npm run test:e2e`、`npm run verify` 全通过；
- 通过独立代码审核和人工合并决定；
- 合并后在 `main` 重新运行 `npm run verify`。

**失败处理：** 任一能力仍只存在于计划文档而不在代码/测试中，本项目停在 Gate 0。不得手改 `project-state.json` 或把普通 `project_asset` 冒充缺失产物。

### Task 2：为角色声线身份证据和逐段对话轨增加明确职责

**Files:**

- Modify: `src/services/asset-service.js`
- Modify: `src/services/seedance-package-service.js`
- Modify: `src/commands/generate-assets.js`
- Modify: `src/services/project-asset-manifest-service.js`
- Modify: `src/services/image-request-service.js`
- Modify: `schemas/seedance-package.schema.json`
- Test: `tests/services/asset-service.test.js`
- Test: `tests/services/seedance-package-service.test.js`
- Test: `tests/services/asset-generation.test.js`
- Test: `tests/services/project-asset-manifest.test.js`
- Test: `tests/services/image-request-service.test.js`
- Test: `tests/e2e/harness-dry-run.test.js`

#### Step 2.1：先写失败测试

在 `tests/services/asset-service.test.js` 增加：

- `voice_reference` 是合法 `PROJECT_ASSET_TYPES`，但 `inputDisposition` 固定为 `evidence_only`；
- 每个 voice asset 必须含 `subjectId`，且仅允许 `A`、`B`、`C`；
- `mediaKind` 必须为 `audio`；
- 三个角色可各有一个 locked voice reference；同一 `subjectId` 出现两个同 revision locked asset 时拒绝；
- voice asset 的责任为对应角色的声音身份与发音基线，`mustNotControl` 包含脸、服装、场景、相机、动作、产品外观和剧情时序。
- `dialogue_track` 是合法 `SEGMENT_ASSET_TYPES`，`mediaKind` 固定为 `audio`，每段最多一个 locked 版本；
- 每个 dialogue track 必须声明 `sourceVoiceAssetIds`，且每个 ID 都指向 locked、SHA 有效的 `voice_reference`；
- dialogue track 只控制已批准台词、说话人时间窗、停顿和发音表现，不控制人物脸、服装、画面动作、产品、场景或摄影。

在 `tests/services/seedance-package-service.test.js` 增加：

```js
test('uses the locked segment dialogue track while keeping voice identities as evidence only', async () => {
  // manifest 中 A/B/C 三个 voice_reference 为 evidence_only
  // 当前段有一个 dialogue_track，sourceVoiceAssetIds 指向实际说话人声线
  // 断言 audioInputs 只包含 dialogue_track
  // 断言 voice_reference 不进入 image/video/audio slots
  // 断言所有 source SHA 和 dialogue track SHA 均被重新核验
});

test('rejects duplicate voices and dialogue tracks without locked source lineage', async () => {
  // 无 subjectId、重复 A、第四个角色、mediaKind=image、缺 sourceVoiceAssetIds、来源未锁定均拒绝
});
```

在 `tests/services/asset-generation.test.js` 增加：

- locked voice sources 不进入 LibTV `upload -t image`；
- 生成视觉 segment asset 时，只把 `mediaKind=image` 的 locked sources 作为 `--left` 输入；
- `dialogue_track` 已锁定时保留在最终 manifest，供 `compile-seedance` 使用；
- pending `dialogue_track` 不允许交给 LibTV 图片生成，必须在 manifest 编译前由声音流程生成、登记并锁定。

在项目资产图片请求测试中增加：

- `voice_reference` 不可成为 `project_asset_manifest` 的图片生成目标；
- `prepare-image-request` 拒绝 `assetType=voice_reference`；
- 已锁定 voice reference 可以作为合同证据，但不得被上传给图片模型。

在 E2E 中增加一个不访问网络的三声线包编译回放，断言：

```js
assert.equal(result.summary.audioInputCount, 1);
assert.deepEqual(packageJson.audioInputs.map(({ id }) => id), ['dialogue-segment-001-v1']);
assert.ok(packageJson.imageInputs.every(({ id }) => !id.startsWith('voice-')));
```

运行并确认红灯：

```bash
node --test tests/services/asset-service.test.js
node --test tests/services/seedance-package-service.test.js
node --test tests/services/asset-generation.test.js
node --test tests/e2e/harness-dry-run.test.js
```

预期：因 `voice_reference` / `dialogue_track` 未支持、音频被当图片或来源谱系未验证而失败。

#### Step 2.2：实现最小语义

在 `src/services/asset-service.js`：

- 向 `PROJECT_ASSET_TYPES` 增加 `voice_reference`，向 `SEGMENT_ASSET_TYPES` 增加 `dialogue_track`；
- 为它定义责任：“locked original AI voice identity, pronunciation baseline, and character-specific delivery range”；
- 定义禁止控制：“face, body, wardrobe, scene, camera, blocking, product appearance, story timing”；
- `manifestItem()` 保留并校验 `mediaKind`、`subjectId`、`inputDisposition` 和 `sourceVoiceAssetIds`；
- 对 `voice_reference` 强制 `mediaKind === 'audio'`、`inputDisposition === 'evidence_only'` 和 `subjectId ∈ {'A','B','C'}`；
- 对 `dialogue_track` 强制 `mediaKind === 'audio'`、当前 `segmentId`、非空且去重的 `sourceVoiceAssetIds`，并验证所有来源声线 locked、文件/SHA/人工审核有效。

在 `src/services/seedance-package-service.js`：

- `inputDisposition=evidence_only` 的 voice references 进入谱系验证，但不进入任何 RunningHub 媒体槽；
- `dialogue_track` 声明 `dialogue_timing`、`speaker_assignment` 和 `approved_pronunciation` 控制；
- 当前段必须恰有一个 required locked dialogue track；缺失或多个同 revision locked track 均失败；
- 继续执行项目根路径、常规文件、SHA 一致性检查。

在 `src/commands/generate-assets.js`：

- `commandForUpload()` 只接受 `mediaKind ?? 'image'` 为 `image` 的源；
- `buildAssetGenerationPlan()` 的 `sharedSources` 只包含图片源；
- 非图片 locked source 不丢失、不被改写，只是不进入 LibTV 图片生成命令。

在项目资产图片工作流中显式维护 `IMAGE_PROJECT_ASSET_TYPES`，不因 `PROJECT_ASSET_TYPES` 新增声音类型而把音频当成图片目标；`image-request-service` 对 `voice_reference` fail closed。

Schema 保持现有 `audioInputs.maxItems = 3`，并在测试中锁定 `id/path/sha256/status/reason` 五字段证据。

#### Step 2.3：验证并提交

```bash
node --test tests/services/asset-service.test.js
node --test tests/services/seedance-package-service.test.js
node --test tests/services/asset-generation.test.js
node --test tests/services/project-asset-manifest.test.js
node --test tests/services/image-request-service.test.js
npm run test:e2e
npm run verify
git diff --check
git add src/services/asset-service.js src/services/seedance-package-service.js src/commands/generate-assets.js src/services/project-asset-manifest-service.js src/services/image-request-service.js schemas/seedance-package.schema.json tests/services/asset-service.test.js tests/services/seedance-package-service.test.js tests/services/asset-generation.test.js tests/services/project-asset-manifest.test.js tests/services/image-request-service.test.js tests/e2e/harness-dry-run.test.js
git commit -m "feat: add locked character voice references"
```

### Task 3：增加项目专用回归夹具，证明不会混入旧收腹裤内容

**Files:**

- Create: `tests/fixtures/ice-silk-pov/README.md`
- Create: `tests/fixtures/ice-silk-pov/asset-manifest.json`
- Create: `tests/fixtures/ice-silk-pov/seedance-package.expected.json`
- Test: `tests/e2e/ice-silk-pov-preflight.test.js`

#### Step 3.1：失败测试

测试夹具只使用合成的空白媒体字节和虚构 SHA，不复制用户产品图或参考视频。断言：

- 3 段均为 8 秒；
- `ratio=9:16`、`resolution=720p`；
- 3 条不同 `voice_reference` 作为 evidence-only 身份来源；每段只有一条由它们派生的 `dialogue_track` 进入 audio slot；
- `segment-001` 有 `product_reference`，`segment-002/003` 不强制消费产品图；
- 任何 prompt/asset 字段出现“收腹、塑身、shapewear、束腰”即失败；
- `POV_LOCK`、无文字/Logo/字幕、禁止自动付费重试存在于 contract/prompt 证据中。

#### Step 3.2：最小夹具与验证

```bash
node --test tests/e2e/ice-silk-pov-preflight.test.js
npm run test:e2e
npm run verify
git diff --check
git add tests/fixtures/ice-silk-pov tests/e2e/ice-silk-pov-preflight.test.js
git commit -m "test: lock light breeze POV production boundary"
```

## 4. 项目初始化与输入锁定

以下任务仅在 Tasks 1–3 已合并、`main` 的 `npm run verify` 通过，且用户再次确认“开始进入 Harness”后执行。

### Task 4：初始化独立项目并登记权威文本产物

**Files to create under project:**

- `projects/ice-silk-pov-ad-001/brief/creative-brief.md`
- `projects/ice-silk-pov-ad-001/scripts/script-v1.md`
- `projects/ice-silk-pov-ad-001/shotlists/shotlist-v1.json`
- `projects/ice-silk-pov-ad-001/quality/quality-rubric-v1.json`
- 对应 `*.artifact.json` 登记描述文件

**Commands:**

```bash
PROJECT="$PWD/projects/ice-silk-pov-ad-001"
node src/cli.js init --project "$PROJECT" --project-id ice-silk-pov-ad-001
node src/cli.js status --project "$PROJECT"
node src/cli.js doctor --project "$PROJECT"
```

`creative-brief.md` 必须逐条吸收创意规格第 1–3、10–13 节；`script-v1.md` 必须逐字使用已批准台词；`shotlist-v1.json` 必须记录每个微表演、视线对象、动作先后、声音和段尾状态，不能把“害羞”“惊喜”等抽象词当成唯一表演指令。

质量量表使用 Harness 的百分制 score 语义，将创意规格的“维度分值最低点”换算为百分比：

```json
{
  "id": "ice-silk-quality-rubric-v1",
  "version": 1,
  "threshold": 92,
  "dimensions": [
    {"id":"female_micro_performance","label":"女生情绪与微表演","weight":25,"minimum":92,"critical":true},
    {"id":"identity_wardrobe_continuity","label":"人物身份与服化连续性","weight":15,"minimum":93.33333333333334,"critical":true},
    {"id":"pov_realism","label":"第一视角真实性","weight":15,"minimum":100,"critical":true},
    {"id":"motion_prop_physics","label":"手部、身体与道具物理","weight":15,"minimum":93.33333333333334,"critical":true},
    {"id":"voice_lipsync_audio","label":"AI 声线、口型与声音","weight":10,"minimum":90,"critical":true},
    {"id":"product_fidelity","label":"产品一致性","weight":10,"minimum":100,"critical":true},
    {"id":"scene_light_space","label":"场景、灯光与空间连续性","weight":10,"minimum":90,"critical":true}
  ],
  "vetoes": [
    {"id":"pov_broken","label":"出现第三人称、男主或摄影设备"},
    {"id":"identity_or_voice_changed","label":"A/B/C 换脸、换声、换发型或互换服装"},
    {"id":"hosiery_changed","label":"黑丝变为裸腿、网袜、过膝袜、后缝袜、吊带袜或亮面乳胶"},
    {"id":"synchronized_ai_motion","label":"三人同步反应、无对象眼神或非说话人口型"},
    {"id":"physics_broken","label":"手指、裤腰、球杆、腿部或发丝穿模"},
    {"id":"product_broken","label":"产品变色、结构漂移、文字 Logo、露出超标或裸露"},
    {"id":"audio_broken","label":"播音腔、幼态、机械断句、过度喘息或口型错位"},
    {"id":"forbidden_text_or_music","label":"出现字幕、屏幕文字、Logo、BGM 或旁白"}
  ]
}
```

登记、提交审核、人工批准的固定序列：

```bash
node src/cli.js register-artifact --project "$PROJECT" --input "$PROJECT/brief/brief-v1.artifact.json"
node src/cli.js register-artifact --project "$PROJECT" --input "$PROJECT/scripts/script-v1.artifact.json"
node src/cli.js register-artifact --project "$PROJECT" --input "$PROJECT/shotlists/shotlist-v1.artifact.json"
node src/cli.js register-artifact --project "$PROJECT" --input "$PROJECT/quality/quality-rubric-v1.artifact.json"
node src/cli.js submit-review --project "$PROJECT" --artifact brief-v1
node src/cli.js submit-review --project "$PROJECT" --artifact script-v1
node src/cli.js submit-review --project "$PROJECT" --artifact shotlist-v1
node src/cli.js submit-review --project "$PROJECT" --artifact ice-silk-quality-rubric-v1
```

到此暂停，交给用户逐项批准。不得由代理替用户运行 `approve`。

### Task 5：复制、登记并锁定产品与参考视频

所有下游媒体必须位于项目根内。使用普通文件复制，不创建指向项目外的符号链接：

```bash
mkdir -p "$PROJECT/inputs/product" "$PROJECT/inputs/reference"
cp "/Users/wangfan/男士内裤/light-blue-boxer-briefs-gray-three-view.png" "$PROJECT/inputs/product/light-blue-boxer-briefs-three-view.png"
ffmpeg -hide_banner -loglevel error -ss 0 -i "/Volumes/WD_BLACK/AI学习文件/WF.library/images/MPZ3SAVC4OV4D.info/20240607-141243.mp4" -t 12 -map 0:v:0 -map 0:a? -c copy "$PROJECT/inputs/reference/reference-first-12s.mp4"
ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "$PROJECT/inputs/reference/reference-first-12s.mp4"
shasum -a 256 "$PROJECT/inputs/product/light-blue-boxer-briefs-three-view.png" "$PROJECT/inputs/reference/reference-first-12s.mp4"
```

预期：参考切片时长不超过 12.1 秒；若 stream copy 关键帧导致超限，改用明确重编码命令并把新文件作为 revision 1，不覆盖已登记文件。

登记类型：

- 产品：`project_asset` + `assetType=product_reference` + `mediaKind=image`；
- 参考切片：`reference_video`，只用于上游分析，不进入 Seedance 最终输入槽。

人工审核参考视频时必须明确记录：只准转移节奏/注意力调度，禁止人物、第三人称构图、品牌、UI、字幕、音乐和声线迁移。

## 5. 分镜、项目级资产与声音资产

### Task 6：建立并锁定三段 8 秒分段

从已批准脚本/shotlist 生成 `shot_table`，时间轴连续覆盖 `[0.0,24.0]`，边界固定为 0、8、16、24。每个情绪变化、说话人变化、产品状态变化、道具所有权变化单独成 Shot；不为追求镜头密度引入第三人称切镜。

```bash
node src/cli.js register-artifact --project "$PROJECT" --input "$PROJECT/shot-tables/shot-table-v1.artifact.json"
node src/cli.js submit-review --project "$PROJECT" --artifact shot-table-v1
# 用户批准并锁定后：
node src/cli.js segments --project "$PROJECT" --from-shot-table shot-table-v1 --artifact segmentation-v1 --output segments/segmentation-v1.json
node src/cli.js submit-review --project "$PROJECT" --artifact segmentation-v1
```

三个 canonical segment 必须分别包含：

- `duration: 8`；
- 精确 `previousSegmentId/nextSegmentId`；
- `projectAssetIds`；
- `segmentAssetRequirements`；
- 可观察的 `startState/actionNodes/endState`，包括人物站位、视线对象、球杆所有权、产品露出和镜头方向。

### Task 7：通过不可变图片请求生成项目级视觉资产

使用合并后的图片资产工作流，显式选择 `requestedEngine: "libtv"`，经 Harness 的不可变 image request 和官方 `libtv` CLI 执行。不得使用旧的段落批处理 `generate-assets` 冒充项目资产生成器。每张图只承担一种职责：

| ID | 类型 | 唯一职责 | 使用段 |
|---|---|---|---|
| `character-board-abc-v1` | `character_board` | A/B/C 脸、发型、体型比例与身份锁 | 001–003 |
| `wardrobe-board-abc-v1` | `wardrobe_board` | 三套黑色包臀裙、统一 20D 哑光黑丝、闭口中跟鞋 | 001–003 |
| `scene-multiview-v1` | `scene_multiview` | 包间边界、材质、固定锚点、光向 | 001–003 |
| `scene-overhead-v1` | `scene_overhead` | 台球桌、球位、A/B/C/男主、`CUE-01/02` 初始空间关系 | 001–003 |
| `product-reference-v1` | `product_reference` | 浅蓝内裤结构、颜色、腰边、网眼 | 仅 001 |

项目图不得含文字、镜号、Logo、叙事动作或最终电影质感。`character_board` 不决定服装，`wardrobe_board` 不改变人物脸，`scene_*` 不改变人物或产品。

先创建 `assets/project-asset-manifest-input.json`，其中列出目标资产、唯一职责、禁止控制项、提示词路径和 locked 参考图，再编译并由人工批准项目资产 manifest：

```bash
node src/cli.js project-assets --project "$PROJECT" --input assets/project-asset-manifest-input.json
node src/cli.js approve-asset-manifest --project "$PROJECT" --scope project --note "批准项目资产职责、参考图和提示词"
```

每个目标建立独立请求输入。`scene-overhead-v1` 的固定字段为 `id=request-scene-overhead-libtv-v1`、`assetId=scene-overhead-v1`、`revision=1`、`requestedEngine=libtv`、`aspectRatio=9:16`、`quality=2K`。`outputSpec.libtvModel` 只能使用人工通过 `libtv model search --type image` 核实并批准的真实展示名；所选模型 Schema 要求的额外字段才可进入 `libtvSettings`。在模型选择完成前不创建该请求文件，也不允许计划作者猜写名称或参数。

模型选择完成后，请求准备和无成本检查：

```bash
node src/cli.js prepare-image-request --project "$PROJECT" --input runs/scene-overhead-libtv-request-input.json
node src/cli.js execute-image-request --project "$PROJECT" --request request-scene-overhead-libtv-v1 --dry-run
```

用户审核具体模型、参数、参考角色和 immutable fingerprint 后，才允许一次：

```bash
node src/cli.js execute-image-request --project "$PROJECT" --request request-scene-overhead-libtv-v1 --live
```

成功结果由命令登记为 draft，随后机审、`submit-review`、人工 `approve` 并锁定。失败或中断产生的 `CLAIMED/UNCERTAIN` attempt 必须按 operator runbook 对账，不自动重试、不自动换引擎；所有失败输出保留。

### Task 8：试听、选择并生成三条原创 AI 声线

本任务使用 `chatcut:voice` 的 Doubao 中文 TTS 能力，但不把 ChatCut 资产状态当成 Harness 的 locked 状态。

#### Step 8.1：人工试听门

候选仅用于试听，不能自动选定：

- A 初选：`jitangnv`、`xiaohe`、`wenroumama`；目标为温暖、松弛、中低区，不使用播音腔；
- B 初选：`vivi`、`liuchang`、`jitangnv`；目标为略明亮、反应快但明确成年；
- C 初选：`zhixingnv`、`xiaohe`、`liuchang`；目标为偏低、干净、平静。

约束：Doubao 不保证稳定年龄或精确时长，因此年龄感、成人感和节奏必须由人工试听判断。A/B/C 最终必须选择三个不同的 `voiceId`。没有三个合格且互相可区分的音色时，项目阻塞，不用同一音色改 pitch 冒充三个人。

#### Step 8.2：建立视觉—台词同步表

创建 `audio/voice-sync-map-v1.json`，每句必须包含：

- `segmentId`、`speaker`、`text`；
- `visualStart/visualEnd` 和可观察画面锚点；
- `targetDuration`、估计时长、真实生成时长；
- `voiceId`、速度/音高/情绪/表演提示参数；
- `fitStatus`；
- 口型窗口与静音窗口。

台词拆为独立音频资产，不生成一条 24 秒长音轨：

- A1 “别动，我看看。”
- A2 “你咋又穿冰丝裤啦？”
- B1 “冰丝裤？”
- B2 “真的假的？”
- B3 “你今天真穿啦？”
- B4 “那我们几个……”
- B5 “今晚……”
- C1 “轮流陪你打。”
- A3 “看你今晚能打几局。”

生成前由用户确认 A/B/C 具体 `voiceId`。生成后使用 `ffprobe` 读取每个文件真实时长；超出视觉窗口的句子不得进入 Harness，可通过自然范围内调整 `speedRatio`、缩短停顿或重新生成处理，但不得改写已批准台词。

#### Step 8.3：声线身份证据与逐段对话轨

每个角色先生成 6–10 秒中性试音，人工批准后再生成台词。三个试音资产只作为声音身份证据，不直接送入 Seedance：

- `voice-a-v1`：`project_asset` / `voice_reference` / `mediaKind=audio` / `subjectId=A` / `inputDisposition=evidence_only`；
- `voice-b-v1`：同上，`subjectId=B`；
- `voice-c-v1`：同上，`subjectId=C`。

使用已批准 voice IDs 分句生成后，按 `voice-sync-map-v1.json` 的时间窗制作三条无 BGM 对话轨：

- `dialogue-segment-001-v1`：A1、A2、B1，其余窗口为数字静音；
- `dialogue-segment-002-v1`：B2、B3、B4、B5，保留“几个”后的眼神链停顿和“今晚”前气口；
- `dialogue-segment-003-v1`：C1、A3，其余窗口为数字静音。

每条对话轨必须精确为 8 秒、48kHz WAV、无 BGM、无男声、无旁白；响度只做保守归一，不改变角色音色。每个 `dialogue_track` 作为对应 segment 的 `segment_asset` 登记，并通过 `sourceVoiceAssetIds` 绑定实际使用的 locked 声线：001 绑定 A/B，002 绑定 B，003 绑定 A/C。无台词角色不出现在来源列表，也不生成假口型。

环境底噪、布料、脚步和球杆声由 Seedance 画面动作产生；若后续需要独立音效轨，属于新的资产决策，必须另行批准，不能挤占或覆盖对话轨。禁止色情化喘息和无来源入袋声。

声线试音复制进 `$PROJECT/assets/project/voices/`；逐句文件和三条对话轨放入 `$PROJECT/assets/segments/<segment-id>/audio/`。全部计算 SHA，登记、机审、提交人工审核并锁定。声音执行面成功不等于 Harness 审核成功。

### Task 9：逐段建立视觉资产与合同

每段使用 4 张 segment asset，保证图像输入不超过 9：

| 段 | Segment assets |
|---|---|
| 001 | `initial_blocking`、`camera_blocking`、`storyboard`、`expression_board`、locked `dialogue_track` |
| 002 | `handoff_blocking`、`camera_blocking`、`storyboard`、`expression_board`、locked `dialogue_track` |
| 003 | `handoff_blocking`、`camera_blocking`、`storyboard`、`expression_board`、locked `dialogue_track` |

图像槽预算：

- Segment 001：4 个通用项目图 + 产品图 + 4 个段落图 = 9；
- Segment 002/003：4 个通用项目图 + 4 个段落图 = 8；
- A/B/C 声线试音是 evidence-only，不占媒体槽；每段一条 dialogue track 使用 1 个 audio slot；
- 参考视频不进入最终 video slot，避免第三人称和原人物污染。

每个 segment contract 均包含：

```json
{
  "allowedStrategies": ["refine", "pivot", "escalate"],
  "attemptPolicy": {
    "automaticPaidRetries": false,
    "maxPaidAttempts": 1,
    "maxAssetAttempts": 3
  },
  "completionEvidence": [
    "normal-speed audio review",
    "normal-speed muted review",
    "audio-only review",
    "0.25x frame inspection",
    "human quality review with no veto",
    "verified observed handoff when a next segment exists"
  ]
}
```

`immutableConstraints` 必须逐段写入 `POV_LOCK`、人物服装、产品露出、无文字/Logo/字幕/BGM、台词、段尾状态和道具所有权。合同由 `segment-contract` 命令创建，提交人工审核并锁定，禁止手写进状态文件。

## 6. 三段逐段生成 SOP

### Task 10：Segment 001

1. 锁定全部项目级资产、3 声线身份证据、Segment 001 对话轨和 4 张 Segment 001 视觉资产。
2. 编写 Seedance prompt：唯一摄影路径为“低头观察 → 抬眼看 A → 转头寻找 B”；严格写明 A 两指动作、2cm 露出、外裤恢复、B 的反应次序和段尾状态。
3. 登记、机审、提交人工审核并锁定 prompt。
4. 编译并检查包：

```bash
node src/cli.js compile-seedance --project "$PROJECT" --segment segment-001
node src/cli.js generate-video --project "$PROJECT" --segment segment-001 --dry-run > "$PROJECT/preflight-segment-001.json"
```

必须检查：8 秒、9:16、720p、9 个或更少图片输入、1 个对话音频输入、三条试音不在媒体槽、无参考视频输入、`mutatesRunningHub=false`。

5. 用户明确批准该 preflight 指纹后，才执行 `approve-paid-generation` 和一次 `--live`。
6. 登记真实输出路径为 `video_segment`，执行四遍审核和 quality-review。
7. 任何 veto 或维度最低分失败都退回；不自动生成第二次。
8. 视频人工批准后执行 `prepare-handoff`；从真实末尾多帧记录 B 的站位/视线、A 的位置、C 未加入、镜头方向、球杆与产品状态，经人工 `review-handoff` 后 `record-handoff`。

### Task 11：Segment 002

前置条件：Segment 001 视频和 observed handoff 均 locked，且 handoff 文件/SHA/人工证据验证通过。

1. `handoff_blocking` 只表达 Segment 001 的真实结尾，不使用计划结尾替代。
2. `camera_blocking` 表达 B 接近、C 从左后靠近和不规则半圆；`expression_board` 锁定 B→A→C 的异步眼神链。
3. prompt 写明唯一摄影路径“稳定看 B → 极小确认 C → B/A/C/B 的有限视线顺序”，禁止在人脸间快速扫描。
4. 重复 compile → dry-run → 人工指纹批准 → 单次 live → 四遍审核 → quality-review → observed handoff。
5. observed handoff 必须确认 A 右前、B 居中、C 左前略后，C 仍控制 `CUE-02`，无人递杆。

### Task 12：Segment 003

前置条件：Segment 002 视频和 observed handoff 均 locked。

1. `handoff_blocking` 使用 Segment 002 的真实结尾。
2. `camera_blocking` 明确 C 递杆、男主右手只出现一次、握稳后 C 才松手、转向 A、三人错步离开与 B→A→C 异步回头。
3. prompt 写明唯一摄影路径“看 C → 看杆 → 接住 → 转 A → 稳定看三人离开”。
4. 结尾只允许球杆尾端轻碰木边的有来源声音，随后环境声切断和黑场。
5. 重复 compile → dry-run → 人工指纹批准 → 单次 live → 四遍审核 → quality-review。
6. Segment 003 无下一段，不创建虚假的后续 handoff；保留最终审核和运行证据即可。

### RunningHub 不确定性处理（适用于三个任务）

- 有 persisted `taskId` 且本地未完成：只允许 `generate-video --resume <run-id>`；
- `SUBMITTING` 且无 `taskId`：禁止 live/resume/新批准，人工先核对 RunningHub 控制台；
- 控制台存在任务：`reconcile-video-submit --task-id ...` 后 resume 同一任务；
- 控制台确认未提交：`--confirmed-not-submitted` 后重新 dry-run 和新批准；
- 失败输出、run 记录和审核证据全部保留。

## 7. 最终验证与交付

### Task 13：对抗性审查

逐段反向检查：

- 是否存在任何一帧不是男主双眼视角；
- 是否因参考视频导致第三人称构图、原人物或品牌迁移；
- 是否把“轻薄透气”扩大成无依据功能或性能力宣称；
- A/B/C 是否换脸、换声、换服装、黑丝形态改变；
- 说话人以外是否出现口型，三人是否同步反应；
- A 的手、裤腰、男主右手、CUE-02 是否穿模或所有权瞬移；
- 产品是否超过约 2cm、变色、加字或露出敏感区域；
- 是否出现字幕、屏幕文字、Logo、BGM、旁白、男声或无来源入袋声；
- Segment 002/003 是否确实由上一段真实 observed handoff 驱动，而非沿用计划状态。

任一问题存在即不宣布完成。

### Task 14：仓库与项目验证

```bash
npm test
npm run test:e2e
npm run verify
node src/cli.js doctor --project "$PROJECT"
node src/cli.js next --project "$PROJECT"
node src/cli.js verify-delivery --project "$PROJECT"
git diff --check
git status --short
```

交付报告必须区分：

- 已生成；
- 已机审；
- 已人工批准并 locked；
- 已通过 delivery verification；
- 未做（拼接、字幕、BGM、Logo、编码、发布）。

## 8. 明确任务边界

### 本计划内

- 必需 Harness 能力补齐及测试；
- 新项目初始化；
- 参考/产品/人物/服装/场景/空间/表情/调度/声音资产治理；
- 三段 Seedance prompt、dry-run、人工批准后的单次 paid live；
- 四遍视频审核、质量评分、真实 handoff 和交付验证。

### 本计划外

- 复用或修改旧收腹裤项目；
- 模仿现实人物脸或声音；
- 自动选择声线、自动批准资产、自动付费重试；
- 把参考视频原音频或原人物送入最终 Seedance 包；
- 三段拼接、字幕、BGM、旁白、Logo、最终编码、发布或投放；
- 对剧情之后行为作具体描写。

## 9. 人工审批点

以下均是独立审批，前一个批准不自动覆盖后一个：

1. 本实施计划；
2. 软件能力补丁与合并；
3. brief/script/shotlist/shot_table/segmentation/rubric；
4. 每张视觉资产；
5. A/B/C 三个具体 AI `voiceId` 与试音；
6. 每条最终声音资产；
7. 每段合同、asset manifest 和 Seedance prompt；
8. 每段 RunningHub 精确 preflight 指纹的付费批准；
9. 每段视频质量审核；
10. Segment 001/002 的真实 observed handoff；
11. 最终 delivery verification 后的业务验收。

只有用户可以作上述人工批准。文件存在、命令成功、机审 pass、测试通过和用户验收是五种不同状态。
