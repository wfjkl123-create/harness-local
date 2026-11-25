#!/usr/bin/env python3
"""Derive a temporally stabilized 720x1280 monocular relative-depth video.

Gate3-v8 variant: the input is the cleaned source
(cleaned-source-no-sticker-v1.mp4) in which the burned-in promo sticker and
cursor arrows were inpainted for the verified overlay windows, so they cannot
form fixed rectangular fake-depth surfaces.  One locally cached Depth Anything
V2 Small snapshot is used for every frame.  Raw inverse depth is stored
temporarily so the complete source can share one P2-P98 range.  Output is
split on exact 60 fps frame boundaries into 0-15, 15-30, and the remaining
source frames, with no audio.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
import subprocess
import sys
import time

import cv2
import numpy as np
import torch
import torch.nn.functional as F
from transformers import AutoImageProcessor, AutoModelForDepthEstimation


EXPECTED_SHA = "c7d6c526e5e354e011f5754f4edb5cfa19fb83e48431185e2863611027945bdd"
OUT_WIDTH = 720
OUT_HEIGHT = 1280
FPS = 60.0
BATCH_SIZE = 4


def fail(message: str) -> None:
    raise RuntimeError(message)


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def ffmpeg_writer(path: Path) -> subprocess.Popen:
    return subprocess.Popen([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
        "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{OUT_WIDTH}x{OUT_HEIGHT}",
        "-r", "60", "-i", "pipe:0", "-an", "-c:v", "libx264",
        "-preset", "fast", "-crf", "16", "-pix_fmt", "yuv420p", str(path)
    ], stdin=subprocess.PIPE)


def main() -> None:
    if len(sys.argv) != 6:
        fail("usage: derive-full-depth-video.py INPUT SEGMENT1 SEGMENT2 SEGMENT3 STATS_JSON")
    source = Path(sys.argv[1]).resolve()
    outputs = [Path(value).resolve() for value in sys.argv[2:5]]
    stats_path = Path(sys.argv[5]).resolve()
    if not source.is_file():
        fail("source video does not exist")
    if sha256_file(source) != EXPECTED_SHA:
        fail("source SHA does not match the locked authority")
    if any(path.exists() for path in [*outputs, stats_path]):
        fail("refusing to overwrite an existing output")
    for path in outputs:
        path.parent.mkdir(parents=True, exist_ok=True)
    stats_path.parent.mkdir(parents=True, exist_ok=True)

    snapshot_root = Path("/Users/wangfan/.cache/huggingface/hub/models--depth-anything--Depth-Anything-V2-Small-hf/snapshots")
    snapshots = sorted(path for path in snapshot_root.iterdir() if path.is_dir())
    if len(snapshots) != 1:
        fail("expected exactly one locally cached Depth Anything V2 Small snapshot")

    capture = cv2.VideoCapture(str(source))
    if not capture.isOpened():
        fail("could not open source video")
    source_fps = capture.get(cv2.CAP_PROP_FPS)
    frame_count = int(capture.get(cv2.CAP_PROP_FRAME_COUNT))
    source_width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH))
    source_height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
    if abs(source_fps - FPS) > 0.01 or frame_count <= 0 or source_width != 2160 or source_height != 3840:
        fail("source video metadata does not match the locked 2160x3840 60fps authority")

    device = "mps" if torch.backends.mps.is_available() else "cpu"
    processor = AutoImageProcessor.from_pretrained(snapshots[0], local_files_only=True)
    model = AutoModelForDepthEstimation.from_pretrained(snapshots[0], local_files_only=True).to(device).eval()
    work_path = stats_path.with_suffix(".raw-depth-f16.dat")
    if work_path.exists():
        fail("temporary depth store already exists")
    raw = np.memmap(work_path, dtype=np.float16, mode="w+", shape=(frame_count, OUT_HEIGHT, OUT_WIDTH))
    sampled = []
    processed = 0
    started = time.time()
    try:
        while processed < frame_count:
            frames = []
            for _ in range(min(BATCH_SIZE, frame_count - processed)):
                ok, frame = capture.read()
                if not ok:
                    break
                resized = cv2.resize(frame, (OUT_WIDTH, OUT_HEIGHT), interpolation=cv2.INTER_AREA)
                frames.append(cv2.cvtColor(resized, cv2.COLOR_BGR2RGB))
            if not frames:
                break
            inputs = processor(images=frames, return_tensors="pt")
            inputs = {key: value.to(device) for key, value in inputs.items()}
            with torch.inference_mode():
                prediction = model(**inputs).predicted_depth
                prediction = F.interpolate(
                    prediction.unsqueeze(1), size=(OUT_HEIGHT, OUT_WIDTH),
                    mode="bicubic", align_corners=False
                ).squeeze(1)
            if device == "mps":
                torch.mps.synchronize()
            batch = prediction.detach().float().cpu().numpy()
            for item in batch:
                raw[processed] = item.astype(np.float16)
                sampled.append(item[::24, ::24].reshape(-1).astype(np.float32))
                processed += 1
            if processed % 120 == 0 or processed == frame_count:
                print(f"inference {processed}/{frame_count} elapsed={time.time()-started:.1f}s", flush=True)
        capture.release()
        if processed != frame_count:
            fail(f"decoded {processed} frames but expected {frame_count}")
        raw.flush()
        sample_values = np.concatenate(sampled)
        low, high = np.percentile(sample_values, [2, 98])
        del sample_values, sampled
        if not np.isfinite(low) or not np.isfinite(high) or high <= low:
            fail("global depth range is invalid")

        writers = [ffmpeg_writer(path) for path in outputs]
        capture = cv2.VideoCapture(str(source))
        if not capture.isOpened():
            fail("could not reopen source for temporal stabilization")
        prev_gray_small = None
        prev_depth = None
        grid_x, grid_y = np.meshgrid(
            np.arange(OUT_WIDTH, dtype=np.float32),
            np.arange(OUT_HEIGHT, dtype=np.float32)
        )
        resets = 0
        blended = 0
        try:
            for index in range(frame_count):
                ok, frame = capture.read()
                if not ok:
                    fail(f"source ended during stabilization at frame {index}")
                current = np.clip((raw[index].astype(np.float32) - low) / (high - low), 0.0, 1.0)
                small = cv2.resize(frame, (180, 320), interpolation=cv2.INTER_AREA)
                gray_small = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
                if prev_gray_small is not None and prev_depth is not None:
                    mean_change = float(cv2.absdiff(prev_gray_small, gray_small).mean())
                    if mean_change < 22.0:
                        flow = cv2.calcOpticalFlowFarneback(
                            prev_gray_small, gray_small, None,
                            0.5, 3, 15, 3, 5, 1.2, 0
                        )
                        flow = cv2.resize(flow, (OUT_WIDTH, OUT_HEIGHT), interpolation=cv2.INTER_LINEAR)
                        flow[..., 0] *= OUT_WIDTH / 180.0
                        flow[..., 1] *= OUT_HEIGHT / 320.0
                        warped = cv2.remap(
                            prev_depth,
                            grid_x - flow[..., 0], grid_y - flow[..., 1],
                            interpolation=cv2.INTER_LINEAR,
                            borderMode=cv2.BORDER_REPLICATE
                        )
                        agreement = np.abs(current - warped) < 0.12
                        current = np.where(agreement, current * 0.82 + warped * 0.18, current)
                        blended += 1
                    else:
                        resets += 1
                prev_gray_small = gray_small
                prev_depth = current
                image = np.round(current * 255.0).astype(np.uint8)
                writer_index = 0 if index < 900 else 1 if index < 1800 else 2
                writers[writer_index].stdin.write(image.tobytes())
                if (index + 1) % 300 == 0 or index + 1 == frame_count:
                    print(f"encode {index+1}/{frame_count}", flush=True)
        finally:
            capture.release()
            for writer in writers:
                if writer.stdin:
                    writer.stdin.close()
                code = writer.wait()
                if code != 0:
                    fail(f"ffmpeg depth writer failed with exit code {code}")

        output_frames = [min(frame_count, 900), max(0, min(frame_count, 1800) - 900), max(0, frame_count - 1800)]
        stats = {
            "schemaVersion": 1,
            "inputPath": str(source),
            "inputSha256": EXPECTED_SHA,
            "model": "depth-anything/Depth-Anything-V2-Small-hf",
            "modelSnapshot": snapshots[0].name,
            "device": device,
            "source": {"width": source_width, "height": source_height, "fps": source_fps, "frameCount": frame_count},
            "output": {"width": OUT_WIDTH, "height": OUT_HEIGHT, "fps": FPS, "segmentFrameCounts": output_frames},
            "globalNormalization": {"percentiles": [2, 98], "low": float(low), "high": float(high), "perFrameStretch": False},
            "temporalStabilization": {"method": "farneback_flow_aligned_edge_gated_blend", "currentWeight": 0.82, "historyWeight": 0.18, "blendedFrames": blended, "resetFrames": resets},
            "depthDirection": {"near": "white", "far": "black"},
            "audio": False,
            "burnedInOverlayPolicy": "promo sticker and cursor arrows inpainted (Telea r5) in verified overlay windows of the cleaned inference input; faint Y watermark kept (verified no depth artifact)",
            "elapsedSec": round(time.time() - started, 3)
        }
        stats_path.write_text(json.dumps(stats, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(stats, ensure_ascii=False), flush=True)
    finally:
        try:
            del raw
        except Exception:
            pass
        if work_path.exists():
            work_path.unlink()


if __name__ == "__main__":
    main()
