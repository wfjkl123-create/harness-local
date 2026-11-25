# Local monocular depth-video runner

`tools/monocular_depth_video_runner.py` is the execution layer for the locked
monocular-depth contract. It is deliberately separate from `depth-plan`: the
plan freezes intent; this runner performs the local pixel conversion.

The runner accepts only an existing local Hugging Face depth-estimation model
directory. It sets `HF_HUB_OFFLINE=1` and `TRANSFORMERS_OFFLINE=1`, passes
`local_files_only=True`, fingerprints every local model file before and after
the run, pins `use_fast=False` so a future Transformers default cannot silently
change preprocessing, and never resolves a remote model id.

For the current 555-frame, 30 fps portrait source, validate the immutable
execution contract without decoding or inference:

```bash
python3 tools/monocular_depth_video_runner.py \
  --input '/absolute/path/to/source.mp4' \
  --model-path '/absolute/path/to/local-depth-model-directory' \
  --model-output inverse_depth \
  --output-dir '/absolute/path/to/output/depth-full-window-v1' \
  --metadata '/absolute/path/to/output/depth-full-window-v1.json' \
  --start-frame 0 \
  --expect-frames 555 \
  --expect-fps 30/1 \
  --output-size 720x1280 \
  --segments 0:322,322:555 \
  --low-percentile 2 \
  --high-percentile 98 \
  --current-weight 0.80 \
  --history-weight 0.20 \
  --device cpu \
  --validate-only
```

Remove only `--validate-only` to execute the conversion. Use
`--model-output inverse_depth` when larger model values mean nearer pixels
(Depth Anything family); use `--model-output depth` only when larger values
mean farther pixels. This choice is explicit because guessing it can silently
invert near/far.

The source file may be longer than 18.5 seconds. `--start-frame 0` plus
`--expect-frames 555` locks the source window to `[0,555)` / `[0,18.5)`; the
runner reads only that window and records the longer source's frame count
separately.

Pass 1 runs the same local model and preprocessing over all 555 window frames and
caches every native depth sample. An exact disk-backed linear percentile
selection fixes one P2/P98 range for the whole window. Pass 2 maps that one
range to near-white/far-black, applies forward/backward optical-flow
consistency with scene-cut, fast-motion, and low-confidence resets, and writes
frames 0-321 and 322-554 exactly once. Temporal state continues across the
segment boundary, but output files remain independently decodable H.264 MP4,
720x1280, yuv420p, 30 fps, with no audio stream.

The runner refuses existing outputs. It reads outputs back with `ffprobe` and
records source/model/output SHA-256 values, global bounds, reset frames, stream
properties, and the execution fingerprint in the metadata JSON.

Focused checks:

```bash
node --test tests/tools/monocular-depth-video-runner.test.js
python3 tools/monocular_depth_video_runner.py --algorithm-self-test
```
