# Python 辅助工具政策

用户于 2026-10-19 选择 B：允许 Python，不要求把已有脚本重写为 Node.js。

- Harness 主流程保持 Node.js；Python 用于隔离的媒体处理辅助工具。
- 新增或修改生产 Python 入口时，在同目录 README 登记用途、调用者、Python 版本、依赖版本、输入输出、检查命令及外部副作用。历史脚本未登记不等于已审计。
- 第三方依赖使用独立虚拟环境和固定版本清单；禁止自动全局安装、自动下载模型或静默联网。
- 调用前检查解释器、依赖、模型文件及输出目录；缺失时报告准确缺口，不自动改变生成路线。
- 子进程使用参数数组，不经 shell 拼接；禁止把凭据写入参数、日志或产物。
- 测试使用临时目录与本地样本，不访问生产或付费生成接口。超时、失败和输出校验必须可观察，保留失败证据。
- 当前已知生产入口：`src/services/koc-media-preparation-service.js` 调用 `scripts/derive-multiface-full-head-scrub-v1.py`；`film listen`（`src/services/film-service.js`）调用 `tools/prosody-pull/prosody_pull.py`（2026-11-22 加，本地转写，不联网、不下载模型）；`film shots`、`film bg` 调用 `tools/asr-whisper/bg_track.py`（2026-11-29 加，量背景缩放和位移，不联网、不下载模型）。本次未重装环境或声称已验证所有历史 Python 脚本。
