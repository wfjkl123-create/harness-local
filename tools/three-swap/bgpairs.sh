#!/bin/bash
# 用法：bgpairs.sh <项目> <段> "<用户原话>"
# 该段绑定的每张关键帧（K-<秒>）只和自己那一秒的原片帧比背景（film bg --pairs）；用于原片有跳剪、整段比对会误报时。
# "<用户原话>" 必须是用户同意用逐对比对的原话，会记进审核记录。
source "$(dirname "$0")/lib.sh" "$1" || exit 1; seg=$2; [ -n "$3" ] || { echo "缺用户原话"; exit 1; }; args=()
for k in $(grep '^K' work/refs-$seg.txt); do t=${k#K-}; f=$(awk -v n="$k" '$1==n{p=$3} END{print p}' work/nodes.txt); [ -f "work/kf/src-$t.png" ] || { echo "缺原片帧 work/kf/src-$t.png"; exit 1; }; args+=("work/kf/src-$t.png" "$f"); done
node "$CLI" film bg --project . --segment $seg --pairs --statement "$3" --images "${args[@]}" < /dev/null 2>&1 | grep -E '"decision"|"problem": "'
