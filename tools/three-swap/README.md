# three-swap：原片三换批处理工具

把 1209 批（8 条内衣换款口播，HappyWan）实际用过的脚本整理成通用版，换人、换产品、换背景的 A 类片都能用。规则仍以 `docs/rules/quick-intake.md` 默认设置、`docs/rules/production-lessons.md`和[复刻清单](../../docs/rules/lessons/replication.md)和根目录 `CLAUDE.md` 的付费授权底线为准；脚本只把做法固定下来，不放宽授权。

所有 `.sh` 在 Git Bash 里跑，第一个参数 `<项目>` 可以是项目目录路径或 `projects/` 下的目录名；设了 `BATCH=<批次目录>` 时，也可以写批次 `projects.txt` 里的编号（每行 `<编号> <项目目录名>`）。

## 一条片的流程

| 步骤 | 做什么 | 工具 | 花钱 |
|---|---|---|---|
| 1 | 建项目、转写原片、测镜头地图、切段 | `node src/cli.js intake-video`、`film words`、`film shots`（漏测的切点用 `--cuts`） | 否 |
| 2 | 上传原片段、产品卡、人物卡 | `source tools/three-swap/lib.sh <项目>` 后 `up <名> <文件>` | 否 |
| 3 | 截原片帧存 `work/kf/src-<秒>.png`，图生图出关键帧 `K-<秒>` | `kf K-<秒> <提示词文件> src-<秒> 产品卡-…` | 图片，照常出 |
| 3.5 | 写明换不换人：`film swap --person yes\|no --statement "<需求原话>"`（换人也默认绑糊脸原片）；照抄原片或过不了审核就换深度 + 分镜，那段每个镜头要配图（按 `K-<原片秒>` 命名）；绑了原片图默认只要首尾帧 | `film swap` | 否 |
| 3.8 | 换人的段糊脸：额头眉眼鼻子糊掉、嘴留清楚 | `face-blur/autoblur.py` | 否 |
| 4 | 原片帧和关键帧上下对照给人看 | `pair.sh <项目> <秒...>` | 否 |
| 5 | 写提示词：先调用 seedance2-prompt Skill，再用 `prompt.mjs` 的 `build()` 写 `prompts/<段>.src.txt` | 项目里的一次性脚本，例子见 `projects/_共享资产-1209批/p1.mjs` | 否 |
| 6 | 建视频节点、登记资产、出审核包 | `build.sh <项目> <段> <时长>` | 否 |
| 6.5 | 查残留：看拼图、对共用坑表，写清旧脸、旧发型、旧房间、旧花纹、原声、换装对应、机位角度、背面里子八项；没写全不能提交 | `film residue` | 否 |
| 7 | 背景门：原片有跳剪、整段比对误报时，逐对比 | `bgpairs.sh <项目> <段> "<用户同意原话>"` | 否 |
| 8 | 授权后提交 | `submit.sh <项目> <段...>`（或 `film autopilot` / `film approve --auto` 后提交） | **是** |
| 9 | LibTV 拦下或原片传不上的几秒，改走 Higgsfield 2–4 秒小段 | `hfrun.sh <项目>` | **是**，先授权 |
| 10 | 质检：5fps 条带和胸前放大条带；声音偏移、口型偏移、速度 | `qc.sh`、`aoff.mjs`、`lipoff.mjs`、`vscale.mjs` | 否 |
| 11 | 按原片时间轴拼成片，同时出左右对比 | `node tools/three-swap/splice.mjs <项目> work/final/plan.json` | 否 |

整批交付后跑一次 `node src/cli.js film book`，看这批提交几次、失败几次、每秒片子生成几秒。

## 各文件

- `lib.sh`：进入项目、切到项目画布（没有就建），提供 `key`、`up`、`kf`。`kf` 的模型、比例、清晰度可用 `KF_MODEL`、`KF_RATIO`、`KF_QUALITY` 改。
- `build.sh`：`@@名@@` 换成节点；默认 HappyWan、mixed2video、480P、9:16、声音开，可用 `VIDEO_MODEL`、`VIDEO_MODE`、`VIDEO_RES`、`VIDEO_RATIO` 改。资产说明默认按名字前缀判断（`人物-`/`E-` 人物，`产品卡-` 产品，`K` 关键帧，原片类不登记），项目里放 `work/asset-notes.txt`（每行 `<前缀>|<character|product|scene>|<说明>`）可覆盖。
- `submit.sh`：逐段 `film submit`。已有任务号的段不会重提；没拿到任务号的先 `film reconcile`，不要再跑本脚本。
- `xyq.mjs`：小云雀提交。先过 `film bindcheck`（走哪条路、逐镜配图、查残留），什么授权都不带就只检查、打印指纹。整条片批准一次用 `--approve-film`，之后每段 `--film`；上传失败且确认没建任务的自动重传，最多 3 次；结果不明的不重提。用法见文件头，规则见[批量授权](../../docs/rules/batch-authorization.md)。**别再从旧批次复制提交脚本**，旧脚本没有这些检查。
- `hfrun.sh`：输入格式写在文件头。已有任务号只续等，被判 nsfw 或失败就停，不自动重试。
- `splice.mjs`：plan 格式写在文件头。生成片短了靠拉长画面或 `hold` 停帧；**声音只用生成音轨，缺的用该片末尾底噪补，绝不补原片声音**。不给 `file` 的片段整段用原片，会写进 notes，交付说明要注明。拉长超过 10% 会提示。贴图文件格式：`{"baseWidth":1080,"stickers":[{"png","x","y","w","h","fromFrame","toFrame"}]}`（坐标按原片像素）。
- `prompt.mjs`：提示词骨架和逐句表演（从 `work/transcript.json` 取）。产品描述放批次自己的 JSON，用 `loadProducts` 读。
- `pair.sh`、`bgpairs.sh`、`qc.sh`、`aoff.mjs`、`lipoff.mjs`、`vscale.mjs`、`nodeurl.js`：见各文件头注释。

## face-blur：糊脸

- **用途**：换人的段，把原片里额头、眉眼、鼻子糊掉、嘴留清楚，只当生成输入，不进成片。1218、1221 两批用过的原脚本（2026-12-24 收进仓库，内容没改）。
- **调用者**：助手手动调用，没接进 CLI。
- **调用**：`tools/asr-whisper/.venv/Scripts/python.exe -X utf8 tools/three-swap/face-blur/autoblur.py <段.mp4> <出.mp4> [手工标脸.json]`。先找脸（`findface.py`，OpenCV 自带 Haar 模型），再糊（`blurface.py`），最后出每秒 2 格的核对拼图 `<出>.jpg`。
- **依赖**：同一虚拟环境里的 opencv-python-headless、numpy，和系统 ffmpeg。不联网，不下载模型。
- **必须人工查**：自动找脸会漏侧脸、近脸、背身回头和切点前后一两帧。看拼图逐格查，漏的写进手工标脸 `[[秒, 眼中x, 眼中y, 嘴x, 嘴y], …]`（按 270 宽坐标）再跑一次。
- **检查命令**：`tools/asr-whisper/.venv/Scripts/python.exe -c "import cv2, numpy; print(cv2.__version__, numpy.__version__)"`

## 1209 批里学到、脚本没法替你做的

- 穿在外衣里的帧别绑正面产品卡，印花会被画到领口外（1209-1）。
- 快动作里原片的颜色会透出来，关键帧要更密（每 1–1.2 秒一张）。
- Higgsfield 编辑模式最短 2 秒，结果比原片短约 0.1 秒、有时整体快约 6%；先用 `vscale.mjs` 看是截短还是压缩，再定拉长或停帧。
- 编辑模式改不了动作，也去不掉原片里烧进去的模糊。
