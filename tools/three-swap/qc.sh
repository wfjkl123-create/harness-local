#!/bin/bash
# usage: qc.sh <视频> <输出前缀>  5fps 条带 + 胸前放大条带
f=$1; o=$2; d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f"); n=$(node -e "console.log(Math.ceil($d*5))")
ffmpeg -v error -y -i "$f" -vf "fps=5,scale=144:256,tile=${n}x1" -frames:v 1 ${o}-strip.jpg
ffmpeg -v error -y -i "$f" -vf "fps=5,crop=iw*0.8:ih*0.4:iw*0.1:ih*0.36,scale=240:-2,tile=${n}x1" -frames:v 1 ${o}-zoom.jpg
echo "$f dur=$d $(ffprobe -v error -show_entries stream=codec_type,width,height -of csv=p=0 "$f" | tr '\n' ' ')"
