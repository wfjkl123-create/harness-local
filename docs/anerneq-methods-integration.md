# 《Anerneq》方法在现有 Harness 的用法

来源：刺猬星球第87节，https://www.super-i.cn/info-3101.html，2026-10-14读取正文与配图。短例仅作抽帧辅助；本次没有把有声完整观看或生成效果标成通过。

唯一提示词入口仍为 canonical `seedance2-prompt`。本次扩展现有讲戏本、image-prompt-plan、校验与归档，不新增审核门、模型生成或付费权限，不修改已有项目的锁定产物。

## 1. 从已锁定镜头推导最小资产

人物身份、服装、临时剧情状态与场景几何分开负责。先列真实镜头需要的视图/状态，再检查已有资产可否复用；缺侧脸只补侧脸，已经满足的正脸不重做。只有全部视图实际被使用时才制作人物整板。道具没有状态变化时不强制三图，动作与几何不复杂时不强制 Blender。

现有 image-prompt-plan 输入可选增加：

```json
{
  "shotAssetNeeds": {
    "kind": "shot_asset_needs_v1",
    "storyPlanId": "story-plan-current",
    "storyPlanSha256": "<实际锁定故事SHA256>",
    "requirements": [{
      "id": "need-actor-a-front",
      "shotIds": ["shot-001"],
      "subjectId": "actor-a",
      "profileId": "character_front_face_closeup_v1",
      "viewOrState": "正脸身份",
      "responsibility": "identity",
      "reason": "此镜近景需要辨认同一张脸",
      "disposition": "reuse",
      "assetId": "accepted-actor-a-front",
      "sha256": "<实际锁定资产SHA256>"
    }]
  }
}
```

这是局部结构示例，尖括号必须替换为真实SHA，不能原样当生产输入。生成条目用 `disposition: generate` 和 `atomicAssetId` 关联本计划实际原子请求，不填复用资产 ID/SHA。允许同一人物复用正面、生成缺失侧面；同一视图/状态的冲突来源与没有镜头需求的多余请求会被拦截。

责任为 `identity / wardrobe / story_state / scene_geometry`。使用状态的道具也可按 `story_state` 记录；主体范围按路由已声明人物、场景或产品/道具核对。复用条目必须使用当前、已锁定且未失效的资产，文件与原审核SHA一致，主体归属有可靠记录；缺少归属不能仅凭文件名或需求文本宣称同人。该严格检查只针对显式采用新合同的计划，旧输入保持兼容。

全复用计划允许零图片请求；既有必需资产和生命周期规则仍保留。此合同检查引用、主体、当前版本与精确SHA，不证明图像视角、有效像素和外观满足镜头，仍由原 Gate 3 作视觉验收。

## 2. 在已有讲戏本里区分场景与摄影

每个 Shot 可选 `scenePhotography`：

```json
{
  "scenePhotography": {
    "sceneFacts": ["门、窗、桌的几何与原有材料"],
    "photography": ["本镜人物脸和手清楚，远景柔化"]
  }
}
```

场景基准负责布局、材料与基础光源；当前镜头决定景深、运镜和观感。已批准的特殊参考效果按其职责保留，不机械清除。作者的65mm、21:9、灰底和无配乐不成为通用默认；项目声音策略、真实节点和480p规则不变。媒体隔离与几何真实性仍需实际检查，文字分工不等于平台已隔离像素影响。

## 3. 多人观看重点与道具状态

`spatialContract.attentionPlan` 可选记录 `focalSubjectId`、`visualPriority` 和 `supportingSubjects`；支持主体各写 `subjectId / visibility: visible或offscreen / treatment`。焦点与支持主体来自已声明空间主体，不能重复；明确画外者不被拉进画面。与既有首帧可见要求存在显式冲突时拦截。配角有关键表情时保留可读信息，不全员模糊，不要求统一持续微动作。

沿用背景锚点与切点对照。`keyProps` 可选用 `propId / immutableStructure` 声明同一道具不变结构；对应 `keyPropStates` 仍记录持有、手、位置、朝向和变化触发，并可增加 `usageState`。按事件顺序记录，状态改变需原因；只需要一个状态也有效，不强制使用前中后三图。canonical 资产继续控制结构和身份，临时痕迹不覆盖它。

## 4. 表演、修错与验收

表演继续使用已有 interactionPlan、realismPlan、performancePlan：目标、触发、注意对象、必要应对和结果；普通动作自然简写，关键接触保留中间过程，不按固定频率编眨眼。前文已知信息可引发提前反应，不一律等整句结束。

作者约束与归档共享这些可选事实；compile-seedance 在没有导演路由时也验证实际提供的场景/空间合同。唯一 Skill 选择必要内容写成中文正文，不把表格字段或审核元数据机械追加给模型。

Gate 4 仍核验真实素材绑定、声音开关、模型控制能力、时长、画幅和480p；节点级授权不变。Gate 5 先完整有声观看，再核对身份、操作、表演、观看重点、声音与接点。失败先确定主要变量，保留已接受部分；既有根因记录、失败上限与禁止自动付费重试继续执行。

所有新字段均可选。机器检查只确认明确结构与引用矛盾，不能判定表演自然、真实几何或最终视觉成功。
