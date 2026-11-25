# DSINE 相机空间法线估计：本机运行说明

## 当前状态

这是一套已在当前 Mac 上跑通的**本机研究环境**，用于从整帧 RGB 图片估计相机空间表面法线。它不调用图片生成模型，也不生成或恢复人物身份、颜色、纹理和文字。

它目前不是可移植的 Harness 正式能力：源码、权重和 Python 依赖均未纳入可恢复的仓库分发方案，项目脚本也仍位于单个项目目录。不要把“本机路径存在”表述为“换机或 clone 后可直接使用”。

## 许可红线

本节只转述本机源码许可证，不构成法律意见。本机克隆中的 `DSINE-hub/LICENSE` 规定，该软件仅可用于非商业的内部或学术研究，并将商业目的、产品开发和收费服务列为禁止情形；商业使用需要联系 Imperial College London 取得许可。只要实验服务于商业制作、产品或收费服务，“内部实验”本身并不能证明其属于许可范围。因此：

- 在取得 Imperial College London 的书面许可或法律审查明确结论前，最保守的做法是不把 DSINE 用于商业项目的输入、输出或交付链；
- 仅可考虑与商业项目隔离的非商业研究或学术研究，且仍需由使用者自行确认许可证适用性；
- 不得把当前源码、权重或依赖目录复制给第三方或直接打包进产品；
- 需要商业使用时，先完成许可审查，再决定替换模型或正式集成。

权威许可文件：`tools/vendor/dsine-runtime/DSINE-hub/LICENSE`。

本次只核验了源码仓库中的许可证。checkpoint、权重以及 vendored Python 依赖是否受同一许可、附加许可或单独分发条件约束，仍需分别核验；不得从源码许可证自动推断它们都可分发或商用。

## 已核实环境

| 项目 | 当前值 |
| --- | --- |
| DSINE 源码 | `tools/vendor/dsine-runtime/DSINE-hub` |
| 上游仓库 | `https://github.com/hugoycj/DSINE-hub.git` |
| 源码 commit | `a6b7d253d515f57404002da58f0c61e90d0387a3` |
| checkpoint | `tools/vendor/dsine-runtime/weights/dsine.pt` |
| checkpoint SHA-256 | `629472c66ea9ec83bab6ba7c957ad7d983bb9c91063a54ad74ff5b8229cbf22f` |
| Python 依赖 | `tools/vendor/dsine-runtime/python-deps` |
| 已验证平台 | Apple Silicon arm64，Python 3.9.6，MPS |
| 未实测路径 | 脚本接受 `--device cpu`，但本轮没有验证 CPU 输出与性能 |
| 当前脚本 | `projects/blur-source-152-faithful-remake-d01-001/tools/estimate_surface_normals_dsine_mps.py` |
| 相机内参假设 | 无真实标定时使用约 60° 视场角估计；它是模型输入假设，不是实测镜头参数，输出不是测量级或标定级几何 |

当前磁盘占用约为：源码 460MB、权重 279MB、Python 依赖 16GB。`python-deps` 不是适合提交 Git 的分发物。

## 输入任务格式

脚本接收一个 JSON 数组。每个任务必须给出源图、NPY 输出和 PNG 输出的绝对路径：

```json
[
  {
    "source": "/absolute/path/source.png",
    "npy": "/absolute/path/source-camera-space-normal.npy",
    "png": "/absolute/path/source-camera-space-normal.png"
  }
]
```

输出路径只要已有任一文件，脚本就会拒绝覆盖。该行为用于保留审计证据，不应通过删除旧输出绕过。

## 当前运行命令

在 Harness 根目录执行：

```bash
HARNESS_ROOT="/Volumes/WD_BLACK/AI学习文件/提升词-harness"
DSINE_RUNTIME="$HARNESS_ROOT/tools/vendor/dsine-runtime"
JOBS_JSON="/absolute/path/normal-jobs.json"

PYTHONPATH="$DSINE_RUNTIME/python-deps" python3 \
  "$HARNESS_ROOT/projects/blur-source-152-faithful-remake-d01-001/tools/estimate_surface_normals_dsine_mps.py" \
  --dsine-source "$DSINE_RUNTIME/DSINE-hub" \
  --checkpoint "$DSINE_RUNTIME/weights/dsine.pt" \
  --jobs-json "$JOBS_JSON" \
  --device mps
```

若 MPS 不可用，脚本接口允许把最后一项改为 `--device cpu`；该分支本轮未实测，不能仅凭参数存在宣称已验证可用。

## 输出定义与机器验收

- NPY：`H×W×3`、`float32`、每个像素为单位法线向量。
- PNG：把相机空间法线从 `[-1, 1]` 映射到 `[0, 255]`，编码公式为 `(normal + 1) / 2`。
- PNG 与 NPY 必须来自同一次任务，并与源图保持同一宽高和像素网格。
- 每次运行至少登记：源图 SHA、PNG/NPY SHA、源码 commit、checkpoint SHA、设备、shape、dtype、有限值检查、法线长度 min/mean/max。

最小数值验收：

```bash
NORMAL_NPY="/absolute/path/source-camera-space-normal.npy"
python3 - "$NORMAL_NPY" <<'PY'
import sys
import numpy as np

normal = np.load(sys.argv[1])
assert normal.ndim == 3 and normal.shape[2] == 3
assert normal.dtype == np.float32
assert np.isfinite(normal).all()
length = np.linalg.norm(normal, axis=2)
assert abs(float(length.mean()) - 1.0) < 1e-4
print({
    "shape": normal.shape,
    "dtype": str(normal.dtype),
    "finite": True,
    "length_min": float(length.min()),
    "length_mean": float(length.mean()),
    "length_max": float(length.max()),
})
PY
```

## 使用边界

法线图只可约束局部表面朝向、轮廓、遮挡和衣物褶皱方向。它不负责：

- 人物身份、年龄、五官或表情；
- 服装花纹、颜色、材质纹理或文字；
- 构图、摄影机、光线、景深和背景世界；
- 把低清图片自动恢复成真实高清细节。

用于图片重建时，应采用三类职责：原始 RGB 帧负责构图、机位、站位、姿态、表情瞬间、颜色、光影和可见物体关系；法线只作几何辅助；经过锁定的 canonical 人物、产品和场景资产负责身份、服装结构、产品结构和世界外观。生成式候选若改脸、改手、改文字、增删物体或重画背景，即使更锐也必须判失败。

如果某次任务只有“原始 RGB + 法线”双输入，它只能产出待审候选，不能自动验收为 canonical identity reconstruction；人物、服装、产品和场景外观仍须逐项审核或重新绑定 canonical 资产。

确定性 Lanczos 放大只应登记为 `upscale`，不能登记为 `normal-guided reconstruction`。阿正奶奶项目最终用于段间连续性的 992×1728 图片就是确定性 2× 放大，它没有使用法线图。

## 尚未正式化的事项

1. 选择具备商业许可的替代法线模型，或取得 DSINE 商业许可。
2. 决定权重与依赖采用安装脚本、外部缓存还是受控制品仓库；当前不应直接提交 16GB 依赖。
3. 把项目内脚本提升为 Harness 全局工具，并支持统一 jobs JSON、审计 JSON 和 checksum 登记。
4. 增加自动化验收：源图与输出尺寸一致、NPY 数值检查、PNG/NPY 同源、模型与 checkpoint 指纹完整。
