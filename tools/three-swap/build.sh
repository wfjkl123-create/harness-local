#!/bin/bash
# 用法：build.sh <项目> <段> <时长秒>
# prompts/<段>.src.txt 里写 @@素材名@@，换成 {{Node key}} 写到 prompts/<段>.txt；绑定清单记 work/refs-<段>.txt；
# 登记资产（film asset）→ 建视频节点（只建不提交）→ film show 出审核包。已有节点时只更新提示词。
# 环境变量：VIDEO_MODEL（默认 HappyWan）、VIDEO_MODE（默认 mixed2video）、VIDEO_RES（默认 480P）、VIDEO_RATIO（默认 9:16）
# 资产说明：默认按名字前缀判断角色；项目里放 work/asset-notes.txt 可覆盖，每行 "<前缀>|<character|product|scene>|<说明>"。
source "$(dirname "$0")/lib.sh" "$1" || exit 1; seg=$2; dur=$3
[ -n "$seg" ] && [ -n "$dur" ] || { echo "用法：build.sh <项目> <段> <时长秒>"; exit 1; }
SEG="$seg" node -e "
const fs=require('fs');const seg=process.env.SEG;const t=fs.readFileSync('prompts/'+seg+'.src.txt','utf8');const map={};
for(const l of fs.readFileSync('work/nodes.txt','utf8').split('\n')){const p=l.split(' ');if(p[1])map[p[0]]=p[1];}
const used=[];const out=t.replace(/@@([^@]+)@@/g,(m,n)=>{if(!map[n])throw new Error('缺节点 '+n+'（先 up 或 kf 登记）');if(!used.includes(n))used.push(n);return '{{Node '+map[n]+'}}';});
fs.writeFileSync('prompts/'+seg+'.txt',out);fs.writeFileSync('work/refs-'+seg+'.txt',used.join('\n')+'\n');" || exit 1
note_for() { local n=$1 line pre
  if [ -f work/asset-notes.txt ]; then while IFS= read -r line; do pre=${line%%|*}; [ -n "$pre" ] && [[ "$n" == "$pre"* ]] && { echo "${line#*|}"; return; }; done < work/asset-notes.txt; fi
  case "$n" in 原片-*|马赛克-*|原声-*|去字-*) echo "skip";; 人物-*|E-*) echo "character|人物卡（脸部特写/去头三视图）";;
    产品卡-*) echo "product|产品卡";; K*) echo "product|原片该帧+产品卡，Seedream 图生图换好（经验第40条）";; *) echo "scene|原片帧派生";; esac; }
L=(); while read -r n; do [ -n "$n" ] && L+=(--left "$(key "$n")"); done < work/refs-$seg.txt
while read -r n; do [ -z "$n" ] && continue; rn=$(note_for "$n"); [ "$rn" = skip ] && continue
  f=$(grep "^$n " work/nodes.txt | tail -1 | cut -d' ' -f3-); k=$(key "$n")
  grep -q "\"$k\"" film/assets.json 2>/dev/null || node "$CLI" film asset --project . --node "$k" --role "${rn%%|*}" --file "$f" --built --note "${rn#*|}" < /dev/null > /dev/null 2>&1 || echo "资产登记失败 $n"
done < work/refs-$seg.txt
SND=(-s enableSound=on); [ -n "$NO_SOUND_PARAM" ] && SND=()  # MAGI-2 没有声音开关（本身出声）
name="${NODE_NAME:-视频-$seg-HW}"; existing=$(_nk work/node-$seg.json)
if [ -n "$existing" ]; then libtv node "$existing" --prompt "$(cat prompts/$seg.txt)" < /dev/null > work/node-update-$seg.json 2>&1
else libtv node create "$name" -t video -s "model=${VIDEO_MODEL:-HappyWan}" -s "modeType=${VIDEO_MODE:-mixed2video}" -s "ratio=${VIDEO_RATIO:-9:16}" -s duration=$dur -s "resolution=${VIDEO_RES:-480P}" ${SND[@]} -s count=1 "${L[@]}" --prompt "$(cat prompts/$seg.txt)" < /dev/null > work/node-$seg.json 2>&1; fi
[ -n "$(_nk work/node-$seg.json)" ] || { echo "$PROJ $seg 建节点失败：$(tail -c 400 work/node-$seg.json)"; exit 1; }
node "$CLI" film show --project . --segment $seg --node "$name" < /dev/null > work/show-$seg.json 2>&1
echo "$PROJ $seg 审核包：$(grep -oE '"(blocks|warns|fingerprint|verdict|ok)": *[^,]*' work/show-$seg.json | head -6 | tr '\n' ' ')"
