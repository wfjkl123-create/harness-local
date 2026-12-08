# audio-separate：原片人声和背景音乐分离

原片带背景音乐、被 Seedance 判“音频可能涉及版权”时，把人声和音乐分开，只保留拍摄者原声再上传。只处理音频，不生成视频。

## 登记（按 docs/rules/env/python-policy.md）

| 项 | 内容 |
|---|---|
| 用途 | 原片段去背景音乐、保留人声（2026-12-06 1204-2 首次使用，用户同意下载） |
| 调用者 | 人工或代理在本地手动运行，暂无生产入口调用 |
| Python | uv 管理的 CPython 3.12.16 **x86_64**（本机是 Windows ARM，torchaudio 没有 win_arm64 包，必须用 x86_64 解释器建环境） |
| 依赖 | torch 2.5.1+cpu、torchaudio 2.5.1+cpu（download.pytorch.org/whl/cpu）、demucs 4.0.1、soundfile 0.14.0；完整版本见 requirements.lock.txt |
| 模型 | demucs `htdemucs`，首次运行从 dl.fbaipublicfiles.com 下载约 80MB 到 torch hub 缓存，之后离线可用 |
| 输入 | 44.1kHz 立体声 wav（先用 ffmpeg 从原片段抽） |
| 输出 | `-o <目录>` 下 `htdemucs/<名>/vocals.wav`、`no_vocals.wav` |
| 外部副作用 | 首次运行下载模型；之后无联网、无付费接口 |
| 检查命令 | `PYTHONUTF8=1 tools/audio-separate/.venv/Scripts/python.exe -m demucs --help` |

## 用法

```bash
PYTHONIOENCODING=utf-8 PYTHONUTF8=1 tools/audio-separate/.venv/Scripts/python.exe -m demucs --two-stems vocals -n htdemucs -o <纯英文路径目录> <纯英文路径>.wav
```

注意：路径含中文时 Windows 控制台编码会报 UnicodeEncodeError，先把 wav 复制到纯英文临时目录再跑。11 秒音频在本机 CPU 约 1.5 分钟。分出来的人声里可能还有背景歌的人声，只保留确认是拍摄者说话的时间段。
