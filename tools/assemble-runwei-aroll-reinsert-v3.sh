#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="${1:-projects/runwei-6air-invisible-depth-remake-001}"
SOURCE="$PROJECT_DIR/brief/reference/source-001-d67debf1f0ad.mp4"
RESULTS="$PROJECT_DIR/assets/face-replacement-v5/libtv-results/2026-09-04"
WORK="$PROJECT_DIR/work/reinsert-v3"
OUT="$PROJECT_DIR/deliverables/runwei-full-aroll-reinsert-v5-480p.mp4"
mkdir -p "$WORK/replacements" "$WORK/gaps" "$(dirname "$OUT")"

frames_for() { awk -v a="$1" -v b="$2" 'BEGIN { printf "%d", ((b-a)*30)+0.5 }'; }
scale_for() { awk -v frames="$1" -v duration="$2" 'BEGIN { printf "%.10f", (frames/30)/duration }'; }

make_replacement() {
  local id="$1" input="$2" in_start="$3" in_duration="$4" source_start="$5" source_end="$6"
  local frames scale
  frames="$(frames_for "$source_start" "$source_end")"
  scale="$(scale_for "$frames" "$in_duration")"
  ffmpeg -hide_banner -loglevel error -y -ss "$in_start" -t "$in_duration" -i "$input" -an \
    -vf "setpts=(PTS-STARTPTS)*${scale},fps=30,scale=480:854:force_original_aspect_ratio=increase,crop=480:854,setsar=1,tpad=stop_mode=clone:stop_duration=1" \
    -frames:v "$frames" -c:v libx264 -preset medium -crf 16 -pix_fmt yuv420p "$WORK/replacements/${id}.mp4"
}

make_gap() {
  local id="$1" start="$2" end="$3" frames
  frames="$(frames_for "$start" "$end")"
  if [[ "$frames" -le 0 ]]; then return; fi
  ffmpeg -hide_banner -loglevel error -y -ss "$start" -t "$(awk -v a="$start" -v b="$end" 'BEGIN { printf "%.6f", b-a }')" -i "$SOURCE" -an \
    -vf "fps=30,scale=480:854:force_original_aspect_ratio=increase,crop=480:854,setsar=1,tpad=stop_mode=clone:stop_duration=1" \
    -frames:v "$frames" -c:v libx264 -preset medium -crf 16 -pix_fmt yuv420p "$WORK/gaps/${id}.mp4"
}

make_replacement S06 "$RESULTS/FRU-01-S06.mp4" 0 1.700 4.50 6.20
make_replacement S11 "$RESULTS/FRU-01-S11.mp4" 0 1.600 17.10 18.70
make_replacement S12 "$RESULTS/FRU-01-S12.mp4" 0 4.067 18.70 22.77
make_replacement S13 "$RESULTS/FRU-01-S13.mp4" 0 1.600 22.77 24.37
make_replacement S15 "$RESULTS/FRU-01-S15.mp4" 0 2.933 25.43 28.37
make_replacement S21 "$RESULTS/FRU-01-S21.mp4" 0 1.267 34.00 35.27
make_replacement S22 "$RESULTS/FRU-02-CB01.mp4" 1.267 3.300 35.27 38.57
make_replacement S24 "$RESULTS/FRU-02-S24-S25-pure.mp4" 0 2.767 42.33 45.10
make_replacement S25 "$RESULTS/FRU-02-S24-S25-pure.mp4" 2.767 1.233 45.10 46.33
make_replacement S28_S29 "$RESULTS/FRU-03-S28-S29.mp4" 0 6.833 58.70 65.53
make_replacement S31 "$RESULTS/FRU-04-S31-S33-S38-S40.mp4" 0 2.100 67.33 69.43
make_replacement S33 "$RESULTS/FRU-04-S31-S33-S38-S40.mp4" 2.100 2.600 71.60 74.20
make_replacement S38 "$RESULTS/FRU-04-S31-S33-S38-S40.mp4" 4.700 4.040 79.03 83.07
make_replacement S40 "$RESULTS/FRU-04-S31-S33-S38-S40.mp4" 8.740 5.227 87.73 92.93
make_replacement S41 "$RESULTS/FRU-05-S41-S51.mp4" 0 5.233 92.93 98.17
make_replacement S51 "$RESULTS/FRU-05-S41-S51.mp4" 5.450 7.350 123.63 131.27
make_replacement S53 "$RESULTS/FRU-06-v23.mp4" 7.633 1.500 132.07 133.57
make_replacement S54 "$RESULTS/FRU-06-S54-S75.mp4" 0 1.000 133.57 134.57
make_replacement S55 "$RESULTS/FRU-06-S54-S75.mp4" 1.000 0.997 134.57 135.60
make_replacement S57 "$RESULTS/FRU-06-S54-S75.mp4" 1.997 1.000 137.23 138.23
make_replacement S62 "$RESULTS/FRU-06-S54-S75.mp4" 2.997 0.667 144.93 145.57
make_replacement S67 "$RESULTS/FRU-06-S54-S75.mp4" 3.664 3.500 155.93 159.40
make_replacement S72 "$RESULTS/FRU-06-S54-S75.mp4" 7.164 2.633 161.63 164.27
make_replacement S75 "$RESULTS/FRU-06-S54-S75.mp4" 9.797 4.233 169.23 173.47

make_gap G00 0.00 4.50; make_gap G01 6.20 17.10; make_gap G02 24.37 25.43; make_gap G03 28.37 34.00
make_gap G04 38.57 42.33; make_gap G05 46.33 58.70; make_gap G06 65.53 67.33; make_gap G07 69.43 71.60
make_gap G08 74.20 79.03; make_gap G09 83.07 87.73; make_gap G10 98.17 123.63; make_gap G11 131.27 132.07
make_gap G12 135.60 137.23; make_gap G13 138.23 144.93; make_gap G14 145.57 155.93; make_gap G15 159.40 161.63
make_gap G16 164.27 169.23

CONCAT="$WORK/reinsert.ffconcat"
rm -f "$CONCAT"
for part in G00 S06 G01 S11 S12 S13 G02 S15 G03 S21 S22 G04 S24 S25 G05 S28_S29 G06 S31 G07 S33 G08 S38 G09 S40 S41 G10 S51 G11 S53 S54 S55 G12 S57 G13 S62 G14 S67 G15 S72 G16 S75; do
  if [[ -f "$WORK/gaps/${part}.mp4" ]]; then printf "file '%s'\n" "gaps/${part}.mp4" >> "$CONCAT"; else printf "file '%s'\n" "replacements/${part}.mp4" >> "$CONCAT"; fi
done

ffmpeg -hide_banner -loglevel error -y -f concat -safe 0 -i "$CONCAT" -i "$SOURCE" -map 0:v:0 -map 1:a:0 -c:v libx264 -preset slow -crf 16 -pix_fmt yuv420p -c:a copy -movflags +faststart "$OUT"
ffprobe -v error -show_entries format=duration:stream=index,codec_type,codec_name,width,height,r_frame_rate -of json "$OUT"
