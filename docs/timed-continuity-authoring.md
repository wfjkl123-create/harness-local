# 背景、转场与关键道具状态

这三项复用讲戏本的 `shots[].spatialContract`、现有 narration-lint、director-capsule 和 compile-seedance 校验路径。唯一提示词作者仍是 `seedance2-prompt`；没有新增 CLI、审核门、资产生产要求或付费权限。旧合同不含以下字段时保持兼容，不自动修改锁定项目。

## 按风险记录

- `backgroundAnchors`：多人反打、绕拍或座位易漂移时，记录当前视角下人物背后的固定物。`viewId` 是本镜内已说明的机位标签，`subjectId` 必须在 `subjects` 中；`anchor` 描述固定物，`screenRelation` 描述当前画面中的关系。世界位置不随屏幕左右变化而换位。
- `cutPlan[].stateComparisons`：只为关键转场增加 `element / before / after / policy`；保持项用 `preserve`，变化项用 `change` 并给 `trigger`。保持项的前后值应复用同一准确描述；变化项不能前后完全相同。复杂语义矛盾仍由既有独立复核判断。
- `keyPropStates`：按事件先后记录 `propId / atBeat / hand / location / orientation`，持握时给 `holderSubjectId`。无人持握时省略持有人，`hand` 用 `none`，位置明确支撑面或消失状态。同一道具后续状态若改变持有人、手、位置或朝向，给 `changeTrigger`。该表不是逐帧动作表，不记录无关静态布景。

`viewId`、`atBeat`、`element` 和 `propId` 都是作者的局部事实键，不是平台素材绑定、精确时间控制或身份权威。数量与结构继续来自锁定事实，商品外观继续来自 canonical 资产。

## 局部合同示例

以下字段放入已有且完整的空间合同，不是完整讲戏本，也不登记为生产素材：

```json
{
  "backgroundAnchors": [
    { "viewId": "桌南侧", "subjectId": "小美", "anchor": "绿窗", "screenRelation": "背后偏左" }
  ],
  "cutPlan": [{
    "type": "match_cut", "afterBeat": "点击手机", "reason": "点击触发换世界",
    "stateComparisons": [
      { "element": "持机手", "before": "小美左手", "after": "小美左手", "policy": "preserve" },
      { "element": "环境", "before": "家中客厅", "after": "露台餐桌", "policy": "change", "trigger": "点击完成时" }
    ]
  }],
  "keyPropStates": [
    { "propId": "手机", "atBeat": "点击前", "holderSubjectId": "小美", "hand": "left", "location": "胸前", "orientation": "屏幕朝小美，背面朝相机" },
    { "propId": "手机", "atBeat": "放下后", "hand": "none", "location": "桌面", "orientation": "屏幕朝下", "changeTrigger": "小美把手机放到桌面" }
  ]
}
```

## 使用与验证边界

按事件先后排列同一道具的状态；每个机位/主体只给一个必要锚点，同一切点每个维度只给一个对照。同一时刻出现重复道具状态、未知持有人、前后保持值不同等明确结构矛盾由现有讲戏本验证拦截。

`director-capsule` 的 `promptBlock` 提供中文可观察约束，供唯一 Skill 选择并写入自足正文；不自动追加整表，也不要求逐字粘贴。素材引用仍由 `@素材[exact-id]` 经 compile-seedance 按真实绑定编译；局部事实键不能替代媒体绑定。

机器验证只证明结构、引用关系和显式值一致，不解析语义等价、不核验世界几何、不证明节点已启用多镜或精确切点。Gate 4 核验实际节点能力和绑定；Gate 5 仍需正常速度、有声音观看，再核对背景、切点与道具过程。全遮挡隐藏切与部分前景擦拭保留原批准类型；本次未扩展平台控制或代提交视频。
