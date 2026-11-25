#!/usr/bin/env bash
set -euo pipefail

project='projects/runwei-6air-invisible-depth-remake-001'
final="$project/deliverables/runwei-full-aroll-reinsert-v5-480p.mp4"
replacement_dir="$project/work/reinsert-v3/replacements"
report_dir="$project/evidence/reinsert-audit-v5"
report="$report_dir/segment-ssim.csv"
mkdir -p "$report_dir"

# The start/duration pair is the authority-source timeline.  A combined clip is
# only accepted when it corresponds to contiguous authority shots.
segments=(
  'S06,4.500000,1.700000,S06.mp4'
  'S11,17.100000,1.600000,S11.mp4'
  'S12,18.700000,4.066667,S12.mp4'
  'S13,22.766667,1.600000,S13.mp4'
  'S15,25.433333,2.933333,S15.mp4'
  'S21,34.000000,1.266667,S21.mp4'
  'S22,35.266667,3.300000,S22.mp4'
  'S24,42.333333,2.766667,S24.mp4'
  'S25,45.100000,1.233333,S25.mp4'
  'S28_S29,58.700000,6.833333,S28_S29.mp4'
  'S31,67.333333,2.100000,S31.mp4'
  'S33,71.600000,2.600000,S33.mp4'
  'S38,79.033333,4.033333,S38.mp4'
  'S40,87.733333,5.200000,S40.mp4'
  'S41,92.933333,5.233333,S41.mp4'
  'S51,123.633333,7.633333,S51.mp4'
  'S53,132.066667,1.500000,S53.mp4'
  'S54,133.566667,1.000000,S54.mp4'
  'S55,134.566667,1.033333,S55.mp4'
  'S57,137.233333,1.000000,S57.mp4'
  'S62,144.933333,0.633333,S62.mp4'
  'S67,155.933333,3.466667,S67.mp4'
  'S72,161.633333,2.633333,S72.mp4'
  'S75,169.233333,4.233333,S75.mp4'
)

printf 'segment,source_start,duration,replacement,ssim_all,status\n' > "$report"
for spec in "${segments[@]}"; do
  IFS=, read -r segment start duration replacement <<< "$spec"
  stats="$report_dir/${segment}.ssim"
  ffmpeg -hide_banner -loglevel error -ss "$start" -t "$duration" -i "$final" -i "$replacement_dir/$replacement" \
    -lavfi '[0:v]scale=480:854:flags=lanczos,setsar=1[a];[1:v]scale=480:854:flags=lanczos,setsar=1[b];[a][b]ssim=stats_file='"$stats" \
    -f null -
  score="$(awk -F'All:' 'END {split($2,a," "); print a[1]}' "$stats")"
  status="PASS"
  awk -v value="$score" 'BEGIN { exit !(value >= 0.94) }' || status="FAIL"
  printf '%s,%s,%s,%s,%s,%s\n' "$segment" "$start" "$duration" "$replacement" "$score" "$status" >> "$report"
done

awk -F, 'NR == 1 || $6 == "FAIL" { print }' "$report"
awk -F, 'NR > 1 { sum += $5; count += 1 } END { printf "audited_segments=%d average_ssim=%.6f\n", count, sum / count }' "$report"
