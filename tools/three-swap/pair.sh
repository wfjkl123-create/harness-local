#!/bin/bash
# 用法：pair.sh <项目> <时刻...>   上原片帧 work/kf/src-<t>.png、下关键帧 work/kf/out/K-<t>.png，横排拼成 work/kf/pairs.jpg 给人看
source "$(dirname "$0")/lib.sh" "$1" || exit 1; shift
I=(); F=""; n=0; for t in "$@"; do I+=(-i work/kf/src-$t.png -i work/kf/out/K-$t.png); F+="[$((2*n))]scale=300:534[s$n];[$((2*n+1))]scale=300:534[k$n];[s$n][k$n]vstack[p$n];"; n=$((n+1)); done
for i in $(seq 0 $((n-1))); do F+="[p$i]"; done; F+="hstack=$n"
ffmpeg -v error -y "${I[@]}" -filter_complex "$F" work/kf/pairs.jpg && echo "$PWD/work/kf/pairs.jpg"
