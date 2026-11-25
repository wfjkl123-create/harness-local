#!/usr/bin/env python3
"""Create the final r8 tail depth control locally from the locked source.

This is deliberately limited to the 28.85–31.00 second tail that is not
covered by the prior 0–30 second depth references.  It preserves every source
frame, uses the locally cached Depth Anything V2 Small model, writes no audio,
and never touches the source file.
"""

from pathlib import Path
import sys

import cv2
import numpy as np
import torch
import torch.nn.functional as F
from transformers import AutoImageProcessor, AutoModelForDepthEstimation


def fail(message: str) -> None:
    raise RuntimeError(message)


if len(sys.argv) != 4:
    fail('usage: derive-fengmeisi-r8-tail-depth.py INPUT_MP4 OUTPUT_TEMP_MP4 FPS')

source_path = Path(sys.argv[1]).resolve()
output_path = Path(sys.argv[2]).resolve()
expected_fps = float(sys.argv[3])
if not source_path.is_file():
    fail('source video does not exist')
if output_path.exists():
    fail('refusing to overwrite an existing depth output')
output_path.parent.mkdir(parents=True, exist_ok=True)

snapshot_root = Path('/Users/wangfan/.cache/huggingface/hub/models--depth-anything--Depth-Anything-V2-Small-hf/snapshots')
snapshots = sorted(path for path in snapshot_root.iterdir() if path.is_dir())
if len(snapshots) != 1:
    fail('expected exactly one locally cached depth model snapshot')

device = 'mps' if torch.backends.mps.is_available() else 'cpu'
processor = AutoImageProcessor.from_pretrained(snapshots[0], local_files_only=True)
model = AutoModelForDepthEstimation.from_pretrained(snapshots[0], local_files_only=True).to(device).eval()

capture = cv2.VideoCapture(str(source_path))
if not capture.isOpened():
    fail('could not open source video')
fps = capture.get(cv2.CAP_PROP_FPS)
width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH))
height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
if abs(fps - expected_fps) > 0.01 or width <= 0 or height <= 0:
    fail('source video does not match the locked frame-rate or dimensions')

depth_frames = []
while True:
    ok, frame = capture.read()
    if not ok:
        break
    rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
    inputs = processor(images=rgb, return_tensors='pt')
    inputs = {key: value.to(device) for key, value in inputs.items()}
    with torch.no_grad():
        depth = model(**inputs).predicted_depth
        depth = F.interpolate(depth.unsqueeze(1), size=(height, width), mode='bicubic', align_corners=False).squeeze()
    if device == 'mps':
        torch.mps.synchronize()
    depth_frames.append(depth.detach().float().cpu().numpy())
capture.release()
if not depth_frames:
    fail('source video has no frames')

# One robust range for the complete tail, never per-frame normalization.
samples = np.concatenate([frame[::8, ::8].reshape(-1) for frame in depth_frames])
low, high = np.percentile(samples, [1, 99])
if not np.isfinite(low) or not np.isfinite(high) or high <= low:
    fail('depth range is invalid')

writer = cv2.VideoWriter(str(output_path), cv2.VideoWriter_fourcc(*'mp4v'), fps, (width, height), True)
if not writer.isOpened():
    fail('could not create temporary depth video')
for depth in depth_frames:
    # Depth Anything produces inverse depth: larger values are nearer, so the
    # required mapping is high=white and low=black.
    gray = np.clip((depth - low) / (high - low), 0, 1)
    image = (gray * 255).round().astype(np.uint8)
    writer.write(cv2.cvtColor(image, cv2.COLOR_GRAY2BGR))
writer.release()
print(f'frames={len(depth_frames)} fps={fps:.6f} range={low:.6f}:{high:.6f} device={device}')
