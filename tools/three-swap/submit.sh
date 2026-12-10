#!/bin/bash
# 用法：submit.sh <项目> <段...>   逐段 film submit（付费）。只在该段已取得授权后运行：每个授权只提交一次，结果记 work/submit-<段>.json。
# 已有任务号的段 film submit 自己会拒绝重提；没拿到任务号时先 reconcile，不要再跑本脚本。
source "$(dirname "$0")/lib.sh" "$1" || exit 1; shift
for s in "$@"; do node "$CLI" film submit --project . --segment $s < /dev/null > work/submit-$s.json 2>&1; echo "$s $(grep -oE '"(taskId|status|error)": *"[^"]*"' work/submit-$s.json | head -3 | tr '\n' ' ')"; done
