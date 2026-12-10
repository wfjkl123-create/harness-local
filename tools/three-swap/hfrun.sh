#!/bin/bash
# 用法：hfrun.sh <项目>   LibTV 拦下或传不上的段，改走 Higgsfield happy_wan video_edit，逐片生成（付费，先取得授权）。
# 输入（项目 work/hf/ 下）：
#   slices.txt  每行 "<片名> <原片起秒> <止秒> <时长秒>"，时长 2–4 秒（编辑模式最短 2 秒）
#   ids.txt     每行 "<名> <Higgsfield 素材 id>"：片名对应的原片切片，以及绑定图
#   <片名>.txt  提示词；<片名>.refs 绑定图的名字（空格分隔）
# 已有 <片名>.job（任务号）只续等不重提；被判 nsfw/失败即停；查询网络错误只重试读取。结果下到 work/hf/out/<片名>.mp4，进度记 work/hf-plan.md。
# 环境变量：HF_RES（默认 480p）、HF_RATIO（默认 9:16）
source "$(dirname "$0")/lib.sh" "$1" > /dev/null || exit 1
mkdir -p work/hf/out
id(){ grep "^$1 " work/hf/ids.txt | awk '{print $2}'; }
getst(){ for i in 1 2 3 4 5 6; do r=$(higgsfield generate get $1 --json < /dev/null 2>&1); s=$(echo "$r" | grep -oE '"status": *"[^"]*"' | head -1 | cut -d'"' -f4); [ -n "$s" ] && { echo "$r" > work/hf/get-$2.json; echo $s; return; }; sleep 10; done; echo neterr; }
row(){ touch work/hf-plan.md; grep -q "^| $1 | $2 |" work/hf-plan.md && sed -i "s/^| $1 | $2 |.*/| $1 | $2 | $3 |/" work/hf-plan.md || echo "| $1 | $2 | $3 |" >> work/hf-plan.md; }
while read -r n a b d; do
  [ -z "$n" ] && continue; [ -s work/hf/out/$n.mp4 ] && continue; grep -qx "$n" work/hf/skip.txt 2>/dev/null && continue
  if [ -f work/hf/$n.job ]; then job=$(cat work/hf/$n.job); else
    R=(); for r in $(cat work/hf/$n.refs 2>/dev/null); do R+=(--image-references "$(id $r)"); done
    out=$(higgsfield generate create happy_wan --mode video_edit --prompt "$(cat work/hf/$n.txt)" --video "$(id $n)" "${R[@]}" --duration $d --aspect_ratio "${HF_RATIO:-9:16}" --resolution "${HF_RES:-480p}" --generate_audio true --json < /dev/null 2>&1)
    echo "$out" > work/hf/$n-create.json
    job=$(echo "$out" | grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' | head -1)
    if [ -z "$job" ]; then echo "$n 创建失败（先用 higgsfield generate list 确认没建出任务，再决定是否重试）：$(echo $out | tail -c 150)"; exit 1; fi
    echo $job > work/hf/$n.job; row $n $job 进行中
  fi
  while :; do st=$(getst $job $n); case "$st" in completed|nsfw|failed|canceled|cancelled|neterr) break;; esac; sleep 15; done
  row $n $job "$st"; echo "$n $job $st"
  [ "$st" != completed ] && { echo "$n 未完成（$st），停"; exit 1; }
  url=$(grep -oE "\"result_url\": *\"[^\"]*\"" work/hf/get-$n.json | grep -oE "https://[^\"]*" | head -1)
  curl -s "$url" > work/hf/out/$n.mp4; [ -s work/hf/out/$n.mp4 ] || { echo "$n 下载失败（任务已完成，重跑本脚本只会重新下载）"; exit 1; }
done < work/hf/slices.txt
echo 全部完成
