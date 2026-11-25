#!/usr/bin/env bash
# 把 Harness 写提示词用的全套 Skill 打成一个可带到其他电脑的完整包。
# 用法：bash tools/prompt-skill-bundle/build.sh
# 产物：deliverables/prompt-skill-bundle/harness-prompt-skills-<日期>.zip
# 先在本机临时目录组装（外置硬盘 exFAT 会生成 ._ 附属文件，污染包内容），最后只把 zip 写到 OUT。
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
VIDEO_SRC="${VIDEO_SRC:-$HOME/.codex/skills/seedance2-prompt-skill}"
IMAGE_SRC="${IMAGE_SRC:-$HOME/.codex/skills/gpt-image-2-style-library}"
STAMP="$(date +%Y%m%d)"
NAME="harness-prompt-skills-$STAMP"
OUT="${OUT:-$REPO/deliverables/prompt-skill-bundle}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
DEST="$WORK/$NAME"
export COPYFILE_DISABLE=1

EXCLUDES=(--exclude .git --exclude __pycache__ --exclude '._*' --exclude .DS_Store --exclude backups)

mkdir -p "$OUT" "$DEST/skills" "$DEST/skills-zip"
rm -f "$OUT/$NAME.zip"

# 完整来源主档与正在调用的镜像须一致；不默默导出陈旧副本。
if ! diff -rq "$REPO/knowledge/cinematic-playbook/commercial-direction" \
    "$VIDEO_SRC/references/commercial-direction" -x '._*' -x .DS_Store; then
  echo "错误：广告导演来源主档与 Skill 镜像不一致，请同步后打包" >&2
  exit 1
fi

# 1. 视频提示词 Skill：当前正在使用的版本原样复制
rsync -a "${EXCLUDES[@]}" "$VIDEO_SRC/" "$DEST/skills/seedance2-prompt-skill/"
HK="$DEST/skills/seedance2-prompt-skill/references/harness-knowledge"
mkdir -p "$HK"
cp "$REPO/knowledge/cinematic-playbook/user-calibration.md" "$HK/"
cp "$REPO/knowledge/cinematic-playbook/sources/originals/ANERNEQ_SKILL_v6_EN.md" "$HK/"
cp "$REPO/knowledge/image-methods/scene-coverage-and-local-edit.md" "$HK/"
cp "$REPO/knowledge/image-methods/character-image-default.md" "$HK/"
cp "$REPO/knowledge/image-methods/realistic-photography.md" "$HK/"
mkdir -p "$HK/sources"
cp "$REPO/knowledge/image-methods/sources/ctlt-realistic-image-prompt-original.md" "$HK/sources/"
cat > "$HK/README.md" <<'EOF'
# Harness 知识副本

本目录是打包时从 Harness 仓库复制的知识文件，供离开 Harness 时使用；内容与打包时的 Harness 版本一致，不要单独修改。

- `user-calibration.md`：已确认的表演与台词偏好（ref 00 §4 的原文依据）。
- `ANERNEQ_SKILL_v6_EN.md`：ref 48 的英文原文。
- `scene-coverage-and-local-edit.md`：ref 46 §5 提到的图片侧局部改图细则。
- `realistic-photography.md` 与 `sources/ctlt-realistic-image-prompt-original.md`：图片与视频共用的摄影、情绪、光线和材质方法及完整 CTLT 原文。
EOF

# 2. 图片模板与风格库（第三方 MIT）
rsync -a "${EXCLUDES[@]}" "$IMAGE_SRC/" "$DEST/skills/gpt-image-2-style-library/"

# 3. Harness 图片与资产提示词规则
W="$DEST/skills/harness-image-prompt"
mkdir -p "$W/references/knowledge"
cp "$HERE/harness-image-prompt/SKILL.md" "$W/"
cp "$REPO/docs/rules/production/P13.md" "$W/references/P13_资产提示词首轮上下文契约.md"
for f in \
  asset-prompt-templates.md \
  accepted-asset-prompt-recipes/2026-07-30-imagegen-gate2-v3.md \
  capabilities/overhead-blocking-diagram.md \
  capabilities/mannequin-grid-prompt.md \
  capabilities/global-visual-style.md \
  image-methods/realistic-photography.md \
  image-methods/character-image-default.md \
  image-methods/sources/ctlt-realistic-image-prompt-original.md \
  image-methods/scene-coverage-and-local-edit.md \
  image-methods/layered-realism-creature-shop.md \
  image-methods/realism-pipeline/README.md \
  image-methods/realism-pipeline/templates.md \
  image-methods/realism-pipeline/design.md \
  image-methods/realism-pipeline/swatches.md \
  image-methods/realism-pipeline/fixes.md \
  image-methods/realism-pipeline/video-and-story.md \
  image-profiles/character-board.md \
  image-profiles/director-view-proxy.md \
  image-profiles/storyboard-sheet.md \
  image-profiles/model-profiles/codex-image-gen-generic-v1.json \
  original-story/README.md \
  original-story/character-realism.md \
  original-story/scene-realism.md \
  original-story/segment-continuity.md
do
  mkdir -p "$W/references/knowledge/$(dirname "$f")"
  cp "$REPO/knowledge/$f" "$W/references/knowledge/$f"
done

cp "$HERE/harness-image-prompt/图片写法补充.md" "$W/references/图片写法补充.md"

# 3b. 已安装的广告、视频相关 skill（视频 skill 的 ref 51 触发表会调用它们）
PEERS="seedance-tvc-director short-video-ad-asset-setup qianchuan-material-research ecommerce-detail-page-generator cinematography"
for peer in $PEERS; do
  if [ -e "$HOME/.codex/skills/$peer" ]; then
    rsync -aL "${EXCLUDES[@]}" "$HOME/.codex/skills/$peer/" "$DEST/skills/$peer/"
  else
    echo "提醒：未找到已安装 skill $peer，跳过" >&2
  fi
done

# 4. 说明、安装脚本
cp "$HERE/README.md" "$DEST/README.md"
cp "$HERE/install.sh" "$DEST/install.sh"
chmod +x "$DEST/install.sh"

# 5. 自检：视频 Skill 必须与正在使用的版本逐字一致（打包新增的 harness-knowledge 除外）
if ! diff -rq "${VIDEO_SRC}" "$DEST/skills/seedance2-prompt-skill" \
     -x .git -x __pycache__ -x '._*' -x .DS_Store -x backups -x harness-knowledge; then
  echo "错误：打包的视频 Skill 与正在使用的版本不一致" >&2
  exit 1
fi
( cd "$DEST/skills/seedance2-prompt-skill" \
  && python3 -I scripts/validate_seedance20_integration.py \
  && python3 -I scripts/validate_fusion_route_cases.py \
  && python3 -I scripts/validate_narrative_performance_cases.py \
  && python3 -I scripts/validate_spatial_optics_cases.py \
  && python3 -I scripts/validate_seedance25_execution_contract.py ) >/dev/null
rm -rf "$DEST/skills/seedance2-prompt-skill/scripts/__pycache__"

# 6. 版本信息与校验清单
{
  echo "打包时间：$(date '+%Y-%m-%d %H:%M:%S')"
  echo "视频 Skill 来源：$VIDEO_SRC"
  echo "视频 Skill 提交：$(git -C "$VIDEO_SRC" rev-parse --short HEAD 2>/dev/null || echo 无)（另含打包时工作区里未提交的修改）"
  echo "Harness 提交：$(git -C "$REPO" rev-parse --short HEAD 2>/dev/null || echo 无)"
  echo "图片风格库版本：$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$IMAGE_SRC/package.json" | head -1)"
  for s in "$DEST"/skills/*/; do
    echo "$(basename "$s")：$(find "$s" -type f | wc -l | tr -d ' ') 个文件"
  done
} > "$DEST/VERSION.txt"
( cd "$DEST" && find . -type f ! -name MANIFEST.sha256 | LC_ALL=C sort | sed 's#^\./##' \
  | while IFS= read -r f; do shasum -a 256 "$f"; done > MANIFEST.sha256 )

# 7. 压缩：整包一个 zip，另外每个 Skill 单独一个 zip（网页版上传用）
( cd "$DEST/skills" && for s in */; do zip -rqX "../skills-zip/${s%/}.zip" "${s%/}"; done )
( cd "$WORK" && zip -rqX "$NAME.zip" "$NAME" )
cp "$WORK/$NAME.zip" "$OUT/$NAME.zip"

echo "压缩包：$OUT/$NAME.zip（$(du -h "$OUT/$NAME.zip" | cut -f1)）"
