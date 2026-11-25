#!/usr/bin/env bash
# 把本包里的所有 Skill 安装到 Claude Code 和 Codex 的 Skill 目录。
# 已存在的同名 Skill 会先改名备份（加 .bak-时间），不会直接覆盖。
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
STAMP="$(date +%Y%m%d-%H%M%S)"
TARGETS=("$HOME/.claude/skills" "$HOME/.codex/skills")

for target in "${TARGETS[@]}"; do
  mkdir -p "$target"
  for skill in "$HERE"/skills/*/; do
    name="$(basename "$skill")"
    if [ -e "$target/$name" ]; then
      mv "$target/$name" "$target/$name.bak-$STAMP"
      echo "已备份旧版本：$target/$name.bak-$STAMP"
    fi
    cp -R "$skill" "$target/$name"
    echo "已安装：$target/$name"
  done
done

echo
echo "安装完成。重新打开 Claude Code 或 Codex 后即可使用。"
echo "校验文件完整：cd \"$HERE\" && shasum -a 256 -c MANIFEST.sha256"
