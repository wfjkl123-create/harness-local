#!/usr/bin/env python3
"""Derive one temporally stable, audio-free relative-depth video for the locked source.

The source is never modified.  Depth Anything V2 Small estimates every source
frame once, then the entire 9.833s clip shares a single robust P2-P98 range.
The output remains 720x1280, 30fps, and exactly 295 frames.  The two LibTV
reference containers are cut and padded deterministically only after this
authoritative full-depth file has passed its technical checks.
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


EXPECTED_SHA = "2e15380ff9c8952ccee00ccdd92947ad010954980e4ee31e640bbd17fa7c29db"
EXPECTED_WIDTH = 720
EXPECTED_HEIGHT = 1280
EXPECTED_FPS = 30.0
EXPECTED_FRAMES = 295
BATCH_SIZE = 4


def fail(message: str) -> None:
    raise RuntimeError(message)


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def required_empty(path: Path, label: str) -> None:
    if path.exists():
        fail(f"{label} already exists; refusing to overwrite: {path}")


def create_writer(path: Path) -> subprocess.Popen:
    return subprocess.Popen([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-n",
        "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{EXPECTED_WIDTH}x{EXPECTED_HEIGHT}",
        "-r", "30", "-i", "pipe:0", "-an", "-c:v", "libx264", "-preset", "fast",
        "-crf", "16", "-pix_fmt", "yuv420p", str(path)
    ], stdin=subprocess.PIPE)


def verify_metadata(source: Path) -> tuple[float, int, int, int]:
    capture = cv2.VideoCapture(str(source))
    if not capture.isOpened():
        fail("could not open locked source video")
    fps = float(capture.get(cv2.CAP_PROP_FPS))
    frames = int(capture.get(cv2.CAP_PROP_FRAME_COUNT))
    width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
    capture.release()
    if abs(fps - EXPECTED_FPS) > 0.01:
        fail(f"source fps {fps} does not match locked {EXPECTED_FPS}")
    if (width, height) != (EXPECTED_WIDTH, EXPECTED_HEIGHT):
        fail(f"source dimensions {width}x{height} do not match locked authority")
    if frames != EXPECTED_FRAMES:
        fail(f"source frame count {frames} does not match locked {EXPECTED_FRAMES}")
    return fps, frames, width, height


def load_model() -> tuple[AutoImageProcessor, AutoModelForDepthEstimation, str, str]:
    root = Path("/Users/wangfan/.cache/huggingface/hub/models--depth-anything--Depth-Anything-V2-Small-hf/snapshots")
    snapshots = sorted(path for path in root.iterdir() if path.is_dir())
    if len(snapshots) != 1:
        fail("expected exactly one local Depth Anything V2 Small snapshot")
    device = "mps" if torch.backends.mps.is_available() else "cpu"
    processor = AutoImageProcessor.from_pretrained(snapshots[0], local_files_only=True)
    model = AutoModelForDepthEstimation.from_pretrained(snapshots[0], local_files_only=True).to(device).eval()
    return processor, model, device, snapshots[0].name


def main() -> None:
    if len(sys.argv) != 4:
        fail("usage: derive-summer-bra-depth-v1.py INPUT OUTPUT_FULL_DEPTH_MP4 STATS_JSON")
    source = Path(sys.argv[1]).resolve()
    output = Path(sys.argv[2]).resolve()
    stats_path = Path(sys.argv[3]).resolve()
    if not source.is_file():
        fail("source video does not exist")
    if sha256_file(source) != EXPECTED_SHA:
        fail("source SHA does not match the locked authority")
    required_empty(output, "depth output")
    required_empty(stats_path, "depth stats")
    output.parent.mkdir(parents=True, exist_ok=True)
    stats_path.parent.mkdir(parents=True, exist_ok=True)
    fps, frame_count, width, height = verify_metadata(source)
    processor, model, device, snapshot = load_model()
    raw_path = stats_path.with_suffix(".raw-depth-f16.dat")
    required_empty(raw_path, "temporary raw depth store")
    raw = np.memmap(raw_path, dtype=np.float16, mode="w+", shape=(frame_count, height, width))
    sampled: list[np.ndarray] = []
    processed = 0
    started = time.time()
    capture = cv2.VideoCapture(str(source))
    try:
        while processed < frame_count:
            frames = []
            for _ in range(min(BATCH_SIZE, frame_count - processed)):
                ok, frame = capture.read()
                if not ok:
                    break
                frames.append(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
            if not frames:
                break
            inputs = processor(images=frames, return_tensors="pt")
            inputs = {key: value.to(device) for key, value in inputs.items()}
            with torch.inference_mode():
                predicted = model(**inputs).predicted_depth
                predicted = F.interpolate(
                    predicted.unsqueeze(1), size=(height, width),
                    mode="bicubic", align_corners=False
                ).squeeze(1)
            if device == "mps":
                torch.mps.synchronize()
            batch = predicted.detach().float().cpu().numpy()
            for item in batch:
                raw[processed] = item.astype(np.float16)
                sampled.append(item[::16, ::16].reshape(-1).astype(np.float32))
                processed += 1
            if processed % 60 == 0 or processed == frame_count:
                print(f"inference {processed}/{frame_count} elapsed={time.time() - started:.1f}s", flush=True)
        if processed != frame_count:
            fail(f"decoded {processed} frames but locked source contains {frame_count}")
        raw.flush()
        sample_values = np.concatenate(sampled)
        low, high = np.percentile(sample_values, [2, 98])
        del sample_values, sampled
        if not np.isfinite(low) or not np.isfinite(high) or high <= low:
            fail("global P2-P98 depth range is invalid")

        writer = create_writer(output)
        capture.release()
        capture = cv2.VideoCapture(str(source))
        if not capture.isOpened():
            fail("could not reopen locked source for temporal stabilization")
        prev_gray_small = None
        prev_depth = None
        grid_x, grid_y = np.meshgrid(
            np.arange(width, dtype=np.float32), np.arange(height, dtype=np.float32)
        )
        blended = 0
        resets = 0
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
                        flow = cv2.resize(flow, (width, height), interpolation=cv2.INTER_LINEAR)
                        flow[..., 0] *= width / 180.0
                        flow[..., 1] *= height / 320.0
                        warped = cv2.remap(
                            prev_depth, grid_x - flow[..., 0], grid_y - flow[..., 1],
                            interpolation=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE
                        )
                        agreement = np.abs(current - warped) < 0.12
                        current = np.where(agreement, current * 0.82 + warped * 0.18, current)
                        blended += 1
                    else:
                        resets += 1
                prev_gray_small = gray_small
                prev_depth = current
                if writer.stdin is None:
                    fail("ffmpeg writer did not expose stdin")
                writer.stdin.write(np.round(current * 255.0).astype(np.uint8).tobytes())
                if (index + 1) % 60 == 0 or index + 1 == frame_count:
                    print(f"encode {index + 1}/{frame_count}", flush=True)
        finally:
            capture.release()
            if writer.stdin:
                writer.stdin.close()
            if writer.wait() != 0:
                fail("ffmpeg depth writer failed")

        stats = {
            "schemaVersion": 1,
            "inputPath": str(source),
            "inputSha256": EXPECTED_SHA,
            "model": "depth-anything/Depth-Anything-V2-Small-hf",
            "modelSnapshot": snapshot,
            "device": device,
            "source": {"width": width, "height": height, "fps": fps, "frameCount": frame_count},
            "output": {"width": width, "height": height, "fps": EXPECTED_FPS, "frameCount": frame_count, "audio": False},
            "globalNormalization": {"percentiles": [2, 98], "low": float(low), "high": float(high), "perFrameStretch": False},
            "temporalStabilization": {
                "method": "farneback_flow_aligned_edge_gated_blend",
                "currentWeight": 0.82,
                "historyWeight": 0.18,
                "blendedFrames": blended,
                "resetFrames": resets
            },
            "depthDirection": {"near": "white", "far": "black"},
            "burnedInOverlayPolicy": "source overlays retained; no artificial mask or inpainting was applied",
            "outputSha256": sha256_file(output),
            "elapsedSec": round(time.time() - started, 3)
        }
        stats_path.write_text(json.dumps(stats, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(stats, ensure_ascii=False), flush=True)
    finally:
        try:
            capture.release()
        except Exception:
            pass
        try:
            del raw
        except Exception:
            pass
        if raw_path.exists():
            raw_path.unlink()


if __name__ == "__main__":
    main()
