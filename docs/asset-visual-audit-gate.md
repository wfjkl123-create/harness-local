# 资产图多模态视觉审核门

## 目标

文件名、提示词、SHA 和人工批准不能证明图片内容合格。所有新版人物资产在进入段落 manifest 前，必须由一个不继承制作结论的全新多模态审核者实际打开图片像素，提交与精确资产 SHA 绑定的 `asset_visual_audit`。

## 人物资产硬规则

- 一个角色一个 `characterId`，一个 `character_board` 只能绑定一个 `characterId`。
- 禁止女主、女二、男主等多个身份拼在同一张人物资产图里。
- 演员阵容总览如有需要应使用独立的 `cast_overview`，不得作为人物身份输入。
- 视频生成版人物信息板必须同时包含：正脸大头像、侧脸大头像、放大的正面服装主体、完整背面全身。
- 四个区域必须保持同一身份、年龄、五官、发型、身形比例、服装和配饰。
- 单角度全身照、三人合板、缺侧脸、缺背面或跨格变脸一律 `FAIL`。

## 审核证据

审核 JSON 遵循 `schemas/asset-visual-audit.schema.json`。人物资产 PASS 必须逐项提供像素观察证据：

1. `single_identity`
2. `front_face_closeup`
3. `profile_face_closeup`
4. `enlarged_front_wardrobe`
5. `full_body_back`
6. `cross_panel_identity_consistency`
7. `wardrobe_consistency`
8. `not_cast_composite`

不得仅依据文件名、提示词或制作者说明填写。`inspectionMode` 固定为 `multimodal_pixels`，`inspectorContextMode` 固定为 `clean_zero_context`。图片改变后 SHA 不再匹配，旧审核自动失效。

## 操作顺序

人物资产 descriptor 必须包含：

```json
{
  "id": "character-a-board-v1",
  "type": "project_asset",
  "assetType": "character_board",
  "characterId": "character-a",
  "visualContractVersion": 1,
  "visualAuditId": "visual-audit-character-a-v1",
  "revision": 1,
  "status": "draft",
  "path": "assets/project/character-a-board-v1.png"
}
```

登记人物图并提交审核后，由全新多模态审核者查看精确图片，写入项目内审核 JSON。然后执行：

```bash
node src/cli.js asset-visual-audit --project "$PROJECT" --input "$PROJECT/reviews/visual-audit-character-a-v1.json"
node src/cli.js submit-review --project "$PROJECT" --artifact visual-audit-character-a-v1
node src/cli.js approve --project "$PROJECT" --artifact visual-audit-character-a-v1 --note "已核对逐项像素证据与资产 SHA"
node src/cli.js approve --project "$PROJECT" --artifact character-a-board-v1 --note "一人一图四视图及一致性通过"
```

旧锁定资产不删除、不改写；但缺少 `characterId`、版本 1 视觉契约或匹配的 locked PASS 视觉审核时，未来 `assets` manifest 编译会硬停止，必须建立新的合规修订版。
