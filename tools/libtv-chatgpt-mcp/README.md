# LibTV → ChatGPT 本机 MCP

2026-10-19 授权更新：图片无需额外确认；视频必须先准备节点，展示完整提示词、媒体、模型、时长、画幅、480p与指纹，由用户在画布生成。仅用户审阅并明确授权代提交当前节点后，才允许调用 submit_generation 一次。旧 direct 环境设置不再绕过视频确认。会消耗 LibTV 积分，失败不自动付费重试。修改源码后，既有 MCP 服务需由用户重新连接/重启才能加载新代码；本次未操作运行中服务。

## 已验证

- ChatGPT 网页调用 generate_media，使用 Seedream 5.0 Pro 成功生成一张“正在考试的小学生”图片，2K、3:4，实际1760×2352。
- 请求ID：93732081-e426-46ed-a575-9babecb8a19e；远端任务ID：20260917103303985608731。本轮付费提交一次。
- [网页测试记录](https://chatgpt.com/c/6aab46d7-ce68-83e9-b39f-635b2d36d87f)。服务端结果与本地账本一致；原图视觉核验未完成。
- Seedance 2.0 VIP 的视频节点准备、4秒/480p参数与读回通过；没有额外付费生成测试视频，不能声称视频成片已验收。
- 11项隔离回归测试通过；MCP stdio发现10工具、真实只读调用和关闭状态拦截测试通过。

## 日常使用

ChatGPT 新聊天点击「＋」，搜索并选中 LibTV，描述图片或视频需求。generate_media 自动准备、校验、提交一次并等待最多45秒。长任务用 get_job 等待，每次最多25秒。禁止换请求ID重试付费。

Mac 必须开机联网，WD_BLACK外置盘必须挂载。睡眠/关机可能断线。恢复时双击本目录“连接到ChatGPT.command”，对保存的 Tunnel ID 按回车。正常重连保留授权模式，不需重建密钥。

```sh
python3 connect.py status
python3 connect.py stop
python3 connect.py --enable-paid --direct
python3 connect.py --require-confirmation
python3 connect.py --disable-paid
```

关闭开关优先。首次安装默认关闭付费、要求逐次确认；本机直接模式来自用户本次明确授权。网页插件描述和工具定义已刷新，权限页面显示“允许所有操作”。

## 工具与边界

- connection_status：登录与生成权限。
- list_models / get_model：当前模型及schema。
- list_canvases / list_nodes / read_node：已有画布、节点与结果。
- generate_media：一步生成图片或视频，稳定requestId防重复。
- prepare_generation：仅当用户要预览时准备，不扣费。
- submit_generation：提交已有预览；直接模式不要求确认字符串。
- get_job：等待已有本地工作进程并读取结果，不重复提交。

已修复CLI整组settings JSON、Seedream quality字段和i-/v-节点ID。图片分辨率依模型schema；视频当前限定一段480p。素材引用须已在目标LibTV画布中；未实现ChatGPT附件自动上传和MCP新建画布。

请求及预览有磁盘一次性记录，全局锁阻止并发与未知任务再次扣费。空记录、中断或未知结果只允许只读核实，不自动重试或清锁。官方CLI负责等待远端结果；cli_finished只表示CLI结束并读回，必须检查taskInfo成功状态及实际媒体URL，不等于视觉验收。

CLI尚无已验证的原子版本执行接口，读回和执行之间存在并发修改窗口。生成期间不要在另一客户端修改当前节点或引用素材。本桥接不承诺严格原子版本锁。

密钥位于本人目录 ~/.local/share/libtv-chatgpt-mcp/runtime-key，文件600、目录700，专用密钥只有Tunnels Read + Use。无公开MCP端点、无任意shell和任意本地文件读取工具。

## 验证与官方依据

npm test使用fake CLI，不触达LibTV。npm run smoke仅查询，不生成。具体回执见verification.json。

- [Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels)
- [MCP server](https://developers.openai.com/plugins/build/mcp-server)
- [Developer mode](https://developers.openai.com/api/docs/guides/developer-mode)

官方tunnel-client版本0.0.14；安装包SHA256：b540493c5bdbcdbb755700c8e2e16597e28b1569e425007e0f73111047bd6a64。LibTV命令以官方CLI help为准。
