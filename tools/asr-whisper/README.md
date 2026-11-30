# asr-whisper：原片台词转写

按 [Python 管理政策](../../docs/rules/env/python-policy.md) 登记。用户 2026-11-18 在口播条确认单里同意安装（“全按推荐”）。

- **用途**：把原片的说话内容转成带逐词时间的 JSON，用来拆台词、按句尾分段、核对台词时长。输出可直接给 `source-inventory --transcript`。
- **调用者**：助手手动调用；没有接进 Harness 主流程。
- **Python**：uv 管理的 CPython 3.12 x86_64（本机是 ARM64，ctranslate2 没有 ARM 版，所以用 x64 模拟运行）。独立虚拟环境在本目录 `.venv`，不进全局。
- **依赖**：`faster-whisper==1.1.1`、`ctranslate2==4.9.0`、`requests==2.34.2`，完整清单见 `requirements.lock.txt`。
- **输入输出**：`transcribe.py <媒体文件> <输出.json> [--model small] [--language en]`；输出含每句和每个词的起止秒。
- **检查命令**：`.venv/Scripts/python.exe -c "import faster_whisper, ctranslate2; print(faster_whisper.__version__, ctranslate2.__version__)"`
- **外部副作用**：第一次用某个模型时会从 Hugging Face 下载模型文件到用户缓存目录（small 约 500 MB）；之后离线运行。不上传任何媒体。
- **限制**：转写不等于听审。说话人不区分；背景音乐大时会漏词，结果要对着画面复核。

## inpaint_text.py：去掉原片烧录字幕（2026-11-18 加）
- **用途**：只把字幕像素用周围画面修补掉（OpenCV Telea），避免模型照着原片字幕画乱码；比 ffmpeg delogo 整块模糊干净，模型不会画出糊块。
- **调用者**：助手手动调用。
- **依赖**：同一虚拟环境新增 `opencv-python-headless==4.10.0.84`（numpy 随 faster-whisper 已有）。
- **输入输出**：`inpaint_text.py <输入.mp4> <输出无声.mp4> <boxes.json> [修补半径，默认 7]`；boxes 每项 `x,y,w,h`（输入像素）、可选 `t0,t1`（秒）、`mode`（white 白字 / pink 粉字 / all 整块 / sticker 红/橙/黄高饱和描边和箭头+纯白字+字旁黑影，2026-11-19 加，用于促销贴纸，比整块修补少涂抹 / outlined 纯白字+黑描边+黄色星星，不碰牙齿和皮肤 / faint 半透明浅色水印，只修比周围亮的细笔画；后两个 2026-11-19 加，起因是 white 和 all 把压在脸上的字连嘴一起涂花 / static、static_faint 用于整段位置不动的字和水印：先扫一遍 `t0–t1`，只把“几乎每一帧都一样”的像素当成字（白字、暖色高饱和、紧挨着的黑描边；faint 是始终比周围亮的细笔画），牙齿、云、皮肤不会被选中；可选 `keep`（默认 0.8，占多少比例的帧）、`grow`（外扩次数，默认 2）、`dump`（把掩膜存成图检查））。固定位置的字优先用 static。输出没有声音，用 ffmpeg 把原声 `-c:a copy` 合回去。
- **外部副作用**：无，不联网。
- **限制**：只认白色和粉色字；字压在人身上时会修出轻微涂抹，生成前要抽帧看。

## clean_marks.py（2026-11-24 加，复刻#2）

- **用途**：在本地清掉参考视频或参考图里原人物手上的纹身（生产经验第 25 条第 3 点：参考视频本身也要先清）。只处理生成的输入，不碰成片。
- **做法**：
  - 用浅色长指甲定位手，在指甲周围的圆形区域里只取皮肤像素；脸部（OpenCV 自带 Haar 人脸检测）不处理。
  - 用形态学 black-hat 找细小的暗色记号，再用 cv2.inpaint 补掉。
  - `--bright` 大于 0 时，还会去掉细小的亮点（戒指、耳环）。默认 0：亮点检测会连指甲一起抹掉，所以默认不开。
- **调用**：`.venv/Scripts/python.exe -I clean_marks.py <in.mp4|in.png> <out.mp4|out.png> [--dark 28] [--kernel 17] [--debug <目录>]`。
  - 视频会先输出无声的 `<out>.tmp.avi`（MJPG），再由调用者用 ffmpeg 转码，并混回原声。
- **依赖**：同一虚拟环境里的 opencv-python-headless 和 numpy。不联网，不下载模型。
- **调用者**：目前是助手手动调用，还没有接入 CLI。
- **检查**：处理后逐 0.2–0.25 秒放大核对手部。这台机器是 x64 模拟运行，1080p 每帧约 4 秒。
- **已知局限**：
  - 手指之间的轮廓线也会被柔化一点。
  - 纹身处可能残留很淡的痕迹。
  - 戒指不处理。

## bg_track.py：量背景的缩放和位移（2026-11-29 加，生产经验第 36 条）

- **用途**：原片镜头地图（每个镜头固定还是运镜、切点前后是不是同一机位），关键帧之间背景对不对得上，成片背景运动是否跟原片一致。起因：圣诞客厅那条关键帧各自重新生成，背景忽大忽小、忽左忽右。
- **调用者**：`film shots`、`film bg`（`src/services/film-service.js`）。同目录的 `bg_align.py` 是另一个对话手动用的旧版，不由 CLI 调用。
- **依赖**：同一虚拟环境里的 opencv-python-headless 和 numpy。不联网，不下载模型。
- **输入输出**：`bg_track.py track <视频> --start <秒> --end <秒> --step 0.25 --cuts "a,b"`；`bg_track.py compare <底图> <图…>`（图可写成 `视频@秒`）。结果是 stdout 上的一行 JSON。
- **做法**：遮掉画面中间的人物竖条（顶部 12% 保留），用 ORB 特征点加 RANSAC 求相似变换，得到缩放和画面中心的位移。
- **检查**：`.venv/Scripts/python.exe -I bg_track.py track <原片> --step 0.5`，三脚架原片的缩放应在 1±0.01 以内。
- **已知局限**：人物不在画面中间、或背景是大片白墙时，特征点配不上（结果为 null，调用方判“量不出来”）；原片在动时测量噪声更大，阈值放宽到 5% / 3%，并且要连续两个时刻超出才算。阈值只在两条片上校准过（圣诞客厅 S1 应判不合格、1128-4 S3b 应判合格）。
