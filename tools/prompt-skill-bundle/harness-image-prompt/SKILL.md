---
name: harness-image-prompt
description: "编写或改写图片生成/编辑提示词与视频资产图提示词（人物身份图、场景九宫格、产品/道具三视图、站位图、调度图、分镜图），按 Harness 的资产提示词合同与模板执行，正文结构由 gpt-image-2-style-library 提供。"
---

# Harness 图片与资产提示词 Skill

本 Skill 把 Harness 项目里写图片提示词的整套规则带到任何电脑上。它只负责路由和合同，具体规则全部在 `references/` 中的原文副本里，内容与 Harness 仓库一致，不另写摘要版。

## 开写前必读

1. `references/P13_资产提示词首轮上下文契约.md`：Harness 原文副本，是图片提示词的总合同（7 项必备字段、模板与 Skill 路由、范围控制、门 3 后沉淀）。
2. 视频提示词 Skill 的 `seedance2-prompt-skill/references/00_使用者偏好与项目底线.md`：使用者偏好（图片模型用 Midjourney 或 Seedream 5.0、跨段道具直接生成资产、中文沟通等）。
3. 同级 Skill `gpt-image-2-style-library` 的 `SKILL.md` 与 `references/style-library.md`：图片提示词正文、模板选择、风格标签和案例匹配的唯一默认来源。
4. `references/图片写法补充.md`：2026-10-27 整合的通用写法：只写想要的、构图与分辨率过滤、Seedream 5.0 专门写法（HEX 色值、引号文字、多参考分工、改图）、人物三视图防换脸、改图模板与反打换位、服饰电商五项检查。

## 路径对照（P13 原文中的路径在本包里的位置）

| P13 原文写的路径 | 本包中的位置 |
|---|---|
| `/Users/wangfan/.codex/skills/gpt-image-2-style-library/` | 同级 Skill 目录 `gpt-image-2-style-library/` |
| `knowledge/asset-prompt-templates.md` | `references/knowledge/asset-prompt-templates.md` |
| `knowledge/capabilities/overhead-blocking-diagram.md` | `references/knowledge/capabilities/overhead-blocking-diagram.md` |
| `knowledge/image-methods/…`、`knowledge/original-story/…`、`knowledge/image-profiles/…` | `references/knowledge/` 下同名路径 |
| `seedance-characters`、`seedance-camera`、`seedance-sequence` | 视频 Skill 内 `seedance2-prompt-skill/references/seedance20-v67/skills/<名称>/MODULE.md` |
| `/Users/wangfan/.codex/skills/.system/imagegen/SKILL.md` | 不随包提供：它只是 Codex 自带的出图执行工具，不提供提示词写法；在 Codex 里使用时用其系统自带版本 |

## 写法顺序

1. 判断资产类型（人物身份、场景九宫格、产品/道具三视图、站位图、调度图、分镜图或普通图片），按 P13 路由表找到对应模板与补充 Skill。
2. 在 `gpt-image-2-style-library` 中按“模板类别 → 视觉风格标签 → 场景标签 → 相近案例”选择正文结构。
3. 把选择结果与 P13 的 7 项必备字段合并：任务与用途、主体定义、输入绑定（`Image1`、`Image2`… 各负责什么、禁止迁移什么；无输入就写纯文本定义，不出现“参考图”）、输出结构、摄影与美术、排除项、可验收条件。
4. 每条提示词都能独立执行：不假设模型知道对话、项目历史、上一条提示词或任何未绑定的素材。
5. 资产数量从已确认的镜头需求反推，只做视频会实际用到的最小集合。

## 所有人物图默认方法

人物图片的新建、衍生和编辑，先读取并应用 [人物图片默认制作方法](references/knowledge/image-methods/character-image-default.md)；在 Harness 仓库读取 `knowledge/image-methods/character-image-default.md`。覆盖真人与风格化人物，按用途复用身份、选择视图并处理纹理；原有风格库和资产合同一起执行。

## 人物图、产品图、空场景：分层真实感（默认）

人物图（尤其是用户自己的人物）、产品图和实体道具，默认读取并应用 [分层真实感](references/knowledge/image-methods/realism-pipeline/README.md)（在 Harness 仓库读 `knowledge/image-methods/realism-pipeline/README.md`）：形状 → 身份 → 材质样片 → 合成平淡闪光照，每一步出图就给用户看。空场景用其 `templates.md` 第 7 节七段式，一条提示词写成，不做灰泥和样片。任何图出现塑料感、蜡感、像渲染图时，回到这套方法。写某一步前先读 `templates.md` 的对应小节。

## 写实画面与 CTLT

写实摄影、人物真人感、服饰材质、光线或纹理任务，读取并应用 [写实摄影方法](references/knowledge/image-methods/realistic-photography.md) 的“CTLT 原子写法”及命中的配方；当前 Harness 仓库中读 `knowledge/image-methods/realistic-photography.md`。把情绪与事件并入 Scene、镜头并入 Camera、光线与可见材质互动并入 Details，与前述模板和七项合同一起成稿；视频资产图只描述当前可见状态。其他类型按自身用途判断适用项，不强加摄影效果，不新增审核步骤。

## 在 Harness 之外使用时

- Harness 的任务清单、零上下文 lint 和审核门工具不随包提供。仍要在提示词旁写明 `templateSource`（用了哪个模板）和 `skillsApplied`（至少含 `gpt-image-2-style-library` 与本资产类型的补充 Skill），并按 7 项必备字段逐条自检；有未填的占位符、隐含指代或未声明的参考图时不交付。
- 写提示词不等于获得生成或付费授权；付费批次先给出精确任务数及构成。
- `references/knowledge/` 中个别链接指向 Harness 项目内的样片或记录，在其他电脑上打不开，属于正常现象，不影响写法。

## 商品、换装与布景案例

命中人物换装、鞋部多视图、护具/道具状态、墙画局部编辑或相邻房间时，读取 [广告图片案例接口](../seedance2-prompt-skill/references/commercial-direction/image-use.md)。两份原Skill和全部案例随同级视频Skill完整保留；图片的默认方法仍是本入口，不另套导演视频模板。


在 Harness 仓库直接读取本 Skill 时，上述接口使用仓库路径 `knowledge/cinematic-playbook/commercial-direction/image-use.md`；同级 Skill 相对链接用于完整导出包。
