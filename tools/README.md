# 本地媒体辅助工具

## `clean_segment_001_storyboard_corner_label_v1.py`

- 用途：确定性清理 `black-shapewear-car-001` 第 1 段六格分镜图底部左侧的生成标识；不覆盖原图，不调用生成服务。
- 调用者：操作者通过 Harness 工作区命令行手动运行；无生产服务自动调用。
- Python：3.11 或兼容的 3.x。
- 依赖：Pillow 12.x；使用工作区受管 Python 已安装版本，不自动安装或联网。
- 输入：`projects/black-shapewear-car-001/assets/candidates/segment-001-storyboard-v1.png`，必须为 1728 × 2048。
- 输出：同目录 `segment-001-storyboard-v1-clean.png`、小于 3 MB 的 JPG 预览及 `segment-001-storyboard-cleanup-v1.json` 清理记录；任何输出已存在时拒绝覆盖。
- 检查命令：`python tools/clean_segment_001_storyboard_corner_label_v1.py`；脚本校验输入输出尺寸、PNG 完整性和预览大小，并记录源图及结果 SHA-256。
- 外部副作用：仅在上述项目候选资产目录新增文件；无网络、付费生成、原图修改或项目状态写入。

## `repair_segment_001_storyboard_grid_v2.py`

- 用途：在 v1 独立审查发现上下排画幅不一致后，对第 1 段分镜原图做局部角标修复与六格 9:16 几何归一；保留原图和 v1 失败证据，不调用生成服务。
- 调用者：操作者通过 Harness 工作区命令行手动运行；无生产服务自动调用。
- Python：3.11 或兼容的 3.x。
- 依赖：Pillow 12.x、NumPy 2.x；使用工作区受管 Python 已安装版本，不自动安装、下载模型或联网。
- 输入：`projects/black-shapewear-car-001/assets/candidates/segment-001-storyboard-v1.png`，必须为 1728 × 2048。
- 输出：同目录 `segment-001-storyboard-v2-clean.png`、小于 3 MB 的 JPG 预览及 `segment-001-storyboard-cleanup-v2.json`；任何输出已存在时拒绝覆盖。
- 检查命令：`python tools/repair_segment_001_storyboard_grid_v2.py`；脚本校验输入输出尺寸、PNG 完整性和预览大小，并记录修复区域、格位裁切和 SHA-256。
- 外部副作用：仅在上述项目候选资产目录新增文件；无网络、付费生成、原图修改或项目状态写入。

## `clean_segment_001_storyboard_label_v3.py`

- 用途：仅修复第 1 段分镜原图的左下角标识，完整保留原始六格几何；用于替代发生格线位移的 v1/v2 清理结果，不删除失败证据。
- 调用者：操作者通过 Harness 工作区命令行手动运行；无生产服务自动调用。
- Python：3.11 或兼容的 3.x。
- 依赖：Pillow 12.x、NumPy 2.x，以及同目录 `repair_segment_001_storyboard_grid_v2.py` 中的局部修复函数；不自动安装或联网。
- 输入：`projects/black-shapewear-car-001/assets/candidates/segment-001-storyboard-v1.png`，必须为 1728 × 2048。
- 输出：同目录 `segment-001-storyboard-v3-clean.png`、小于 3 MB 的 JPG 预览及 `segment-001-storyboard-cleanup-v3.json`；任何输出已存在时拒绝覆盖。
- 检查命令：`python tools/clean_segment_001_storyboard_label_v3.py`；脚本校验尺寸、PNG 完整性、预览大小和未改变网格几何，并记录 SHA-256。
- 外部副作用：仅在上述项目候选资产目录新增文件；无网络、付费生成、原图修改或项目状态写入。

## `normalize_segment_001_storyboard_grid_v4.py`

- 用途：根据独立审查实测的原图分隔线，提取六个画面内部并归一为六个精确的 576 × 1024 格位，同时局部清理角标并重绘固定分隔线。
- 调用者：操作者通过 Harness 工作区命令行手动运行；无生产服务自动调用。
- Python：3.11 或兼容的 3.x。
- 依赖：Pillow 12.x、NumPy 2.x，以及同目录 `repair_segment_001_storyboard_grid_v2.py` 中的局部修复函数；不自动安装或联网。
- 输入：`projects/black-shapewear-car-001/assets/candidates/segment-001-storyboard-v1.png`，必须为 1728 × 2048。
- 输出：同目录 `segment-001-storyboard-v4-clean.png`、小于 3 MB 的 JPG 预览及 `segment-001-storyboard-cleanup-v4.json`；任何输出已存在时拒绝覆盖。
- 检查命令：`python tools/normalize_segment_001_storyboard_grid_v4.py`；脚本校验尺寸、PNG 完整性和预览大小，并记录源格位、输出格线及 SHA-256。
- 外部副作用：仅在上述项目候选资产目录新增文件；无网络、付费生成、原图修改或项目状态写入。
