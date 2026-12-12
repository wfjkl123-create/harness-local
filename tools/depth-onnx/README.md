# depth-onnx：Windows ARM64 单目深度视频辅助工具

> **已禁用（2026-11-26 用户明令）**：禁止用本工具在本地生成深度视频。深度视频一律在 LibTV 画布上点“深度动作捕捉”生成，见 `docs/rules/production-lessons.md` 第 3 条。


- 用途：把一段本地视频转换为单目相对深度视频（近白远黑），作为 Seedance 全能参考的空间与动作控制。
- 调用者：助手手动调用；首次用于 `projects/红唇XOXO文胸-卧室自拍试穿-20261110` 第1段（2026-11-11，用户同意下载安装）。
- 解释器：Python 3.12 (win_arm64)，独立虚拟环境 `.venv/`；依赖固定见 `requirements.lock.txt`（numpy 2.5.4、onnxruntime 1.31.1、pillow 13.0.0）。本机无 opencv 的 win_arm64 安装包，故用 ffmpeg 读写视频、Pillow 缩放。
- 模型：`models/depth-anything-v2-small/model.onnx`，来源 Hugging Face `onnx-community/depth-anything-v2-small`，sha256 `afb6a5c28f3b6bf1618c6e43f02073ef9dfdc70e937502d51603e57b0a1df10c`。只读本地文件，运行时不联网。
- 输入/输出：`--input` 本地视频（只读）；`--output` H.264 MP4（同尺寸、同帧数、同帧率、无音频）；`--metadata` JSON（输入/模型/输出 SHA、全局范围、亮度跳变统计、自检结果）。拒绝覆盖已有输出。
- 方法：两遍；第一遍逐帧推理并锁定全片 P1–P99 统一范围，第二遍用同一范围映射。不做历史帧融合（当前帧权重 1.0），避免拖影；闪烁靠全局范围与事后抽帧检查。
- 检查：脚本退出码 0 且 `checks` 全为 true；另需人工抽查首/中/末帧与连续运动帧。
- 外部副作用：无（不上传、不联网、不改输入）。

> **2026-12-11 用户单次指示**：“在本地做深度视频把，但是不要吃满我的cpu和内存”——本次 1211 批换脸 5 条按此在本地生成，`--threads 3`、低优先级、一次只跑一段；深度帧按 float16 存、取范围时抽样，内存有上限。上面的禁用对其他场合仍有效。
