# 原片三换批处理公共函数。用法：source tools/three-swap/lib.sh <项目>
#   <项目>：项目目录路径，或 projects/ 下的目录名；设了 BATCH=<批次目录> 时也可写批次 projects.txt 里的编号（每行 "<编号> <项目目录名>"）。
# 进入项目目录、切到该项目的 LibTV 画布（没有就建），提供：
#   key <名|节点key>        查 work/nodes.txt 里登记的节点
#   up <名> <文件>          上传素材成节点并登记（已登记的不重复上传）
#   kf <名> <提示词文件> <参考名...>   Seedream 图生图出关键帧，下到 work/kf/out/<名>.png 并登记
# 可用环境变量：KF_MODEL（默认 Seedream 5.5）、KF_RATIO（默认 9:16）、KF_QUALITY（默认 2K）
TS="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$TS/../.." && pwd)"
CLI="$REPO/src/cli.js"
_p="$1"
if [ -n "$BATCH" ] && [ -f "$BATCH/projects.txt" ] && grep -q "^$_p " "$BATCH/projects.txt"; then _p=$(grep "^$_p " "$BATCH/projects.txt" | head -1 | cut -d' ' -f2-); fi
if [ -d "$_p" ]; then cd "$_p"; elif [ -d "$REPO/projects/$_p" ]; then cd "$REPO/projects/$_p"; else echo "找不到项目：$1" >&2; return 1 2>/dev/null || exit 1; fi
PROJ="$(basename "$PWD")"
mkdir -p film work/kf/out work/kf/run work/cuts prompts/assets; touch work/nodes.txt
if [ ! -s film/canvas.json ]; then libtv project create "$PROJ" < /dev/null > film/canvas.json 2>&1; fi
U=$(grep -o '"uuid":"[^"]*"' film/canvas.json | head -1 | cut -d'"' -f4)
[ -n "$U" ] || { echo "画布没建成，看 film/canvas.json" >&2; return 1 2>/dev/null || exit 1; }
libtv project use "$U" < /dev/null > /dev/null 2>&1
_nk() { grep -o '"\(nodeKey\|newNodeKey\)": *"[^"]*"' "$1" 2>/dev/null | head -1 | sed 's/.*"\([^"]*\)"$/\1/'; }
key() { case "$1" in i-*|v-*|a-*) echo "$1";; *) grep "^$1 " work/nodes.txt | tail -1 | awk '{print $2}';; esac; }
up() { local n=$1 f=$2 out k; [ -n "$(key "$n")" ] && { echo "$n 已有 $(key "$n")"; return; }
  out=$(libtv upload "$n" -f "$f" < /dev/null 2>&1); k=$(echo "$out" | grep -o '"nodeKey": *"[^"]*"' | head -1 | sed 's/.*"\([^"]*\)"$/\1/')
  [ -n "$k" ] && echo "$n $k $f" >> work/nodes.txt; echo "$n ${k:-上传失败：$(echo $out | tail -c 200)}"; }
kf() { local name=$1 pf=$2; shift 2; local L=() r k url
  for r in "$@"; do k=$(key "$r"); [ -z "$k" ] && { echo "$name 缺参考 $r"; return 1; }; L+=(--left "$k"); done
  [ ${#L[@]} -gt 0 ] && L+=(-s modeType=image2image)
  libtv node create "$name" -t image "${L[@]}" -s "model=${KF_MODEL:-Seedream 5.5}" -s "settings={\"quality\":\"${KF_QUALITY:-2K}\",\"ratio\":\"${KF_RATIO:-9:16}\",\"background\":\"auto\"}" --prompt "$(cat "$pf")" --run < /dev/null > work/kf/run/$name.json 2> work/kf/run/$name.err
  k=$(_nk work/kf/run/$name.json); url=""; [ -n "$k" ] && url=$(libtv node "$k" < /dev/null 2>/dev/null | node "$TS/nodeurl.js")
  if [ -n "$url" ]; then curl -s "$url" > work/kf/out/$name.png; echo "$name $k work/kf/out/$name.png" >> work/nodes.txt; echo "$name ok $k"
  else echo "$name 失败 $(tail -c 300 work/kf/run/$name.err | tr '\n' ' ')"; fi; }
