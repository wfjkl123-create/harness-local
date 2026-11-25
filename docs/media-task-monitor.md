# 图片任务与独立进展监测

这是工具使用说明，不授予图片或视频生成、重试、正式资产锁定或发布权限。

## 已实现的执行方式

图片任务按张保存为 `work/image-context/<id>.json`。记录包含提示词路径及 SHA、当前所需输入的路径/SHA/职责、模型参数、平台节点及任务编号、单次提交计数、实际输出及候选审核。不会把图片正文写进任务清单或交接文本。`image-context --action handoff` 输出不超过 8 KiB 的文字恢复信息。

LibTV 模式把原图通过官方 CLI 上传为画布资源，再按已核对的顺序绑定生成节点。不会为了减小主聊天上下文而缩小原始生成参考。审查时可以在有界子任务查看原图，只向主聊天返回结论和必要的展示副本。此工具不会清除已经进入旧聊天的图片，也不会自动创建或切换聊天。

审图也有独立的上下文预算，不能让同一审查者逐张积累原始 PNG。使用 `image-review-context --project <项目> --input <项目内审查输入.json>` 生成最大 4 MiB 的审查包，再让一个全新上下文的审查任务只读取该包。输入为 `{id, images:[{path,sha256,role,detail?}]}`；`detail:"right-third"` 为两区人物板保留原分辨率无损脸部裁片，整体与身份比较使用 JPEG 概览。副本逐一绑定原图 SHA，概览不能单独证明精细肤质。超预算则拒绝派发，不偷偷缩小生成参考或忽略必要细节。

## 按张准备与执行

先按既有模板、Skill 和 `image-prompt-plan` 生成精确提示词及 lint PASS；再准备独立任务。生成授权仍来自当前用户对具体范围的要求，命令标志本身不是授权。

```bash
node src/cli.js image-context --project <项目> --action prepare --input <项目内manifest.json>
node src/cli.js libtv-image-context --project <项目> --action prepare --id <任务ID>
node src/cli.js libtv-image-context --project <项目> --action execute --id <任务ID> --allow-paid-image --thread-id <聊天UUID>
node src/cli.js image-context --project <项目> --action handoff --id <任务ID>
```

manifest 的 `parameters` 包含 `canvasUuid`、`planPath`、`ratio`、`quality`、`count:1` 和已核实的 `watermark`。`inputBindings` 逐张声明职责和 SHA。LibTV 路线使用：

```json
"contextPolicy": {"transport":"libtv-node-references","mainThreadImageBytes":0}
```

字节预算仍报告原图总体积和保守编码估算；该路线只对主聊天的任务元数据估算执行预算。它不是对整个 Codex 请求体的抓包，也不是平台上传限制。其他路线仍执行内联图片预算。

执行前核对实际节点参数、参考图顺序、入边和上传资源的内容标识。领取提交使用项目锁，每个任务 ID 最多一次。`SUBMITTING`、`RUNNING`、`UNKNOWN` 不能再次执行。平台已有任务编号、输出或 loading 标记时，先核实原节点。

只读查询遇到已识别的连接超时最多重试一次；每次只读子进程总等待限制为 30 秒。上传、节点写入和生成不自动重试，官方同步 `--run` 不被此读取超时取消。

## 下载或记账中断后恢复

```bash
node src/cli.js libtv-image-context --project <项目> --action reconcile --id <任务ID> --thread-id <聊天UUID>
```

恢复只读原节点和下载现有结果，绝不调用生成。执行后下载异常会自动尝试一次此恢复。部分文件保留，新下载使用独立目录；非空且完整解码后才能登记为 `GENERATED`。目录中的 exFAT `._*` 附属文件和审查子目录不算图片。

`GENERATED` 只表示实际文件已取得。独立候选审查和正式 Gate 3 锁定分别记录，不会把生成成功或候选 PASS 变成正式视频输入批准。实际扣费没有平台回执时保持未知。

## 独立监测

```bash
node src/cli.js media-watchdog --config /绝对路径/config.json --once
node src/commands/media-watchdog.js --config /绝对路径/config.json --watch
```

监测进程不依赖语言模型每轮回复。它增量读取指定聊天的结构元数据，跳过图片正文，并读取指定项目的任务记录。默认 3/5/10 分钟分别进入提醒、核查、长期无新观测级别；这是观察策略，不是模型必然失败或平台生成时限。等待用户、已停止和终态不按年龄误报；有真实平台观察的长任务与模型无响应分开。

```json
{
  "schemaVersion": 1,
  "outputDir": "/绝对路径/本地监测记录",
  "threads": [{"id":"聊天UUID","rolloutPath":"/绝对路径/rollout.jsonl"}],
  "journalDirectories": [{"id":"images","path":"/绝对项目/work/image-context"}],
  "intervalMs": 15000,
  "thresholdsMs": {"warn":180000,"inspect":300000,"stalled":600000},
  "notify": true
}
```

配置目录后，新图片任务自动纳管，无须逐张改配置。只扫描明确指定的目录，不遍历全机聊天或媒体。超过 100 个真实记录或来源不可读会告警，不静默忽略。持久去重，仅状态变化时通知；观测过期不证明平台任务失败。监测器没有生成、重提或取消任务的能力。

本次已安装 per-user LaunchAgent `com.wangfan.harness.media-pilot-watchdog`，配置与脱敏事件保存在 `~/Library/Application Support/HarnessMediaMonitor/pilot-20261102/`；开机登录后启动，当前无需手动运行。启用范围是当前聊天、旧停滞聊天及 `english-posture-drama-90s-20261101` 的图片任务，不是全机所有项目。未来项目由执行者将其明确目录登记到配置并重启监测器；不要求用户搬聊天。

在需要停用时，仅卸载这个用户级任务，保留配置和证据：

```bash
launchctl bootout gui/$(id -u)/com.wangfan.harness.media-pilot-watchdog
```

新用户环境请先审阅 `scripts/install-media-watchdog.mjs` 中本次项目和聊天的范围。该脚本是本次试点安装器，遇到已存在安装会拒绝覆盖，不能当任意项目的通用安装向导。

## 验证与限制

定向测试覆盖停滞提醒、等待与终态识别、重启去重、陈旧租约竞争、巨型图片行、路径边界、单次提交、平台图被替换、未知提交、部分下载和只读超时不终止生成。实际监测仅证明能观察现有记录并提交本地通知请求，不能保证用户系统允许通知横幅。当前不自动恢复任意卡住的 Codex 模型请求，也不自动重建聊天；平台运行中的原任务由官方 CLI 持续处理。
