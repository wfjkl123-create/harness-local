#!/usr/bin/env python3
"""Offline, deterministic monocular-depth conversion for a short video segment.

The input is read-only.  The output is a silent H.264 grayscale depth video:
nearer regions are white, farther regions black.  It intentionally avoids
per-frame contrast stretching, which would cause depth flicker.
"""

from __future__ import annotations
# BLOCKED-LOCAL-VIDEO-MODEL（2026-11-26 用户明令）：禁止在本地生成深度视频。
# 深度视频一律在 LibTV 画布点“深度动作捕捉”生成，见 docs/rules/production-lessons.md 第 3 条。
import sys as _blocked_sys
_blocked_sys.exit("已禁用：禁止本地生成深度视频，改用 LibTV。见 docs/rules/production-lessons.md 第 3 条。")


import argparse
import hashlib
import json
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np
import torch
from transformers import AutoImageProcessor, AutoModelForDepthEstimation


MODEL_ID = "depth-anything/Depth-Anything-V2-Small-hf"


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def choose_device() -> torch.device:
    if torch.backends.mps.is_available():
        return torch.device("mps")
    if torch.cuda.is_available():
        return torch.device("cuda")
    return torch.device("cpu")


def open_video(path: Path) -> tuple[cv2.VideoCapture, int, int, float, int]:
    capture = cv2.VideoCapture(str(path))
    if not capture.isOpened():
        raise RuntimeError(f"Cannot open input video: {path}")
    width = int(round(capture.get(cv2.CAP_PROP_FRAME_WIDTH)))
    height = int(round(capture.get(cv2.CAP_PROP_FRAME_HEIGHT)))
    fps = float(capture.get(cv2.CAP_PROP_FPS))
    frame_count = int(round(capture.get(cv2.CAP_PROP_FRAME_COUNT)))
    if width < 1 or height < 1 or fps <= 0 or frame_count < 1:
        raise RuntimeError("Input video has incomplete stream metadata")
    return capture, width, height, fps, frame_count


class DepthModel:
    def __init__(self) -> None:
        self.device = choose_device()
        self.processor = AutoImageProcessor.from_pretrained(MODEL_ID, local_files_only=True)
        self.model = AutoModelForDepthEstimation.from_pretrained(MODEL_ID, local_files_only=True)
        self.model.to(self.device)
        self.model.eval()

    def predict(self, frame_bgr: np.ndarray) -> np.ndarray:
        height, width = frame_bgr.shape[:2]
        frame_rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
        model_inputs = self.processor(images=frame_rgb, return_tensors="pt")
        model_inputs = {name: value.to(self.device) for name, value in model_inputs.items()}
        with torch.no_grad():
            prediction = self.model(**model_inputs).predicted_depth
            prediction = torch.nn.functional.interpolate(
                prediction.unsqueeze(1),
                size=(height, width),
                mode="bicubic",
                align_corners=False,
            ).squeeze(1).squeeze(0)
        return prediction.detach().float().cpu().numpy()


def collect_global_bounds(
    input_path: Path,
    model: DepthModel,
    frame_count: int,
    sample_stride: int,
    low_quantile: float,
    high_quantile: float,
) -> tuple[float, float]:
    capture, _, _, _, _ = open_video(input_path)
    samples: list[np.ndarray] = []
    index = 0
    try:
        while True:
            ok, frame = capture.read()
            if not ok:
                break
            if index % sample_stride == 0 or index == frame_count - 1:
                depth = model.predict(frame)
                # A regular lattice is sufficient for robust segment-wide percentiles.
                samples.append(depth[::8, ::8].astype(np.float32, copy=False).reshape(-1))
                print(f"bounds {index + 1}/{frame_count}", flush=True)
            index += 1
    finally:
        capture.release()
    if index != frame_count or not samples:
        raise RuntimeError(f"Decoded {index} frames while metadata declares {frame_count}")
    values = np.concatenate(samples)
    low, high = np.percentile(values, [low_quantile, high_quantile])
    if not np.isfinite(low) or not np.isfinite(high) or high <= low:
        raise RuntimeError("Could not derive usable global depth bounds")
    return float(low), float(high)


def aligned_previous_depth(
    previous_gray: np.ndarray,
    current_gray: np.ndarray,
    previous_depth: np.ndarray,
) -> tuple[np.ndarray, np.ndarray]:
    """Warp previous depth into current coordinates and return a confidence mask."""
    height, width = current_gray.shape
    small_width = max(1, width // 2)
    small_height = max(1, height // 2)
    previous_small = cv2.resize(previous_gray, (small_width, small_height), interpolation=cv2.INTER_AREA)
    current_small = cv2.resize(current_gray, (small_width, small_height), interpolation=cv2.INTER_AREA)
    flow_small = cv2.calcOpticalFlowFarneback(
        previous_small,
        current_small,
        None,
        pyr_scale=0.5,
        levels=3,
        winsize=15,
        iterations=3,
        poly_n=5,
        poly_sigma=1.2,
        flags=0,
    )
    flow = cv2.resize(flow_small, (width, height), interpolation=cv2.INTER_LINEAR) * 2.0
    grid_x, grid_y = np.meshgrid(
        np.arange(width, dtype=np.float32),
        np.arange(height, dtype=np.float32),
    )
    source_x = grid_x - flow[..., 0]
    source_y = grid_y - flow[..., 1]
    warped_depth = cv2.remap(
        previous_depth,
        source_x,
        source_y,
        interpolation=cv2.INTER_LINEAR,
        borderMode=cv2.BORDER_REPLICATE,
    )
    warped_previous_gray = cv2.remap(
        previous_gray,
        source_x,
        source_y,
        interpolation=cv2.INTER_LINEAR,
        borderMode=cv2.BORDER_REPLICATE,
    )
    inside = (source_x >= 0) & (source_x <= width - 1) & (source_y >= 0) & (source_y <= height - 1)
    photometric_delta = cv2.absdiff(current_gray, warped_previous_gray)
    confidence = inside & (photometric_delta <= 28)
    return warped_depth, confidence


def render_depth_video(
    input_path: Path,
    output_path: Path,
    model: DepthModel,
    low_bound: float,
    high_bound: float,
    expected_width: int,
    expected_height: int,
    expected_fps: float,
    expected_frames: int,
) -> dict[str, object]:
    capture, width, height, fps, frame_count = open_video(input_path)
    if (width, height, frame_count) != (expected_width, expected_height, expected_frames):
        raise RuntimeError("Input metadata changed between conversion passes")
    if abs(fps - expected_fps) > 0.001:
        raise RuntimeError("Input FPS changed between conversion passes")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    if output_path.exists():
        raise FileExistsError(f"Refusing to overwrite existing output: {output_path}")

    scale = max(1.0, 720.0 / min(width, height))
    output_width = int(round(width * scale))
    output_height = int(round(height * scale))
    output_width += output_width % 2
    output_height += output_height % 2

    ffmpeg = subprocess.Popen(
        [
            "ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-n",
            "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{output_width}x{output_height}",
            "-r", f"{fps:.9g}", "-i", "-", "-an", "-c:v", "libx264",
            "-preset", "medium", "-crf", "15", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
            str(output_path),
        ],
        stdin=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    if ffmpeg.stdin is None:
        raise RuntimeError("Could not open ffmpeg input stream")

    previous_gray: np.ndarray | None = None
    previous_depth: np.ndarray | None = None
    reset_count = 0
    index = 0
    try:
        while True:
            ok, frame = capture.read()
            if not ok:
                break
            current_depth = np.clip((model.predict(frame) - low_bound) / (high_bound - low_bound), 0.0, 1.0)
            current_gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            if previous_gray is not None and previous_depth is not None:
                warped_previous, confidence = aligned_previous_depth(previous_gray, current_gray, previous_depth)
                if float(confidence.mean()) >= 0.40:
                    # Current-frame weight stays at 0.80 or greater; history is capped at 0.20.
                    stabilized = current_depth.copy()
                    stabilized[confidence] = 0.80 * current_depth[confidence] + 0.20 * warped_previous[confidence]
                    current_depth = stabilized
                else:
                    reset_count += 1
            output_gray = np.rint(current_depth * 255.0).astype(np.uint8)
            if (output_width, output_height) != (width, height):
                output_gray = cv2.resize(
                    output_gray,
                    (output_width, output_height),
                    interpolation=cv2.INTER_CUBIC,
                )
            ffmpeg.stdin.write(output_gray.tobytes())
            previous_gray = current_gray
            previous_depth = current_depth
            index += 1
            if index % 10 == 0 or index == expected_frames:
                print(f"render {index}/{expected_frames}", flush=True)
    finally:
        capture.release()
        if ffmpeg.stdin is not None:
            ffmpeg.stdin.close()
    stderr = ffmpeg.stderr.read().decode("utf-8", errors="replace") if ffmpeg.stderr else ""
    result = ffmpeg.wait()
    if result != 0:
        raise RuntimeError(f"ffmpeg H.264 encode failed: {stderr.strip()}")
    if index != expected_frames:
        raise RuntimeError(f"Rendered {index} frames while metadata declares {expected_frames}")
    return {
        "frames": index,
        "temporalResets": reset_count,
        "outputWidth": output_width,
        "outputHeight": output_height,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--metadata", required=True, type=Path)
    parser.add_argument("--sample-stride", type=int, default=10)
    parser.add_argument("--low-quantile", type=float, default=2.0)
    parser.add_argument("--high-quantile", type=float, default=98.0)
    arguments = parser.parse_args()
    if arguments.sample_stride < 1:
        raise ValueError("--sample-stride must be positive")
    if not 0 <= arguments.low_quantile < arguments.high_quantile <= 100:
        raise ValueError("Quantiles must be ordered percentages")
    if not arguments.input.is_file():
        raise FileNotFoundError(arguments.input)
    if arguments.output.exists() or arguments.metadata.exists():
        raise FileExistsError("Output or metadata already exists; version the requested path instead")

    source_hash_before = sha256(arguments.input)
    _, width, height, fps, frame_count = open_video(arguments.input)
    model = DepthModel()
    print(json.dumps({"model": MODEL_ID, "device": str(model.device), "frameCount": frame_count}), flush=True)
    low_bound, high_bound = collect_global_bounds(
        arguments.input,
        model,
        frame_count,
        arguments.sample_stride,
        arguments.low_quantile,
        arguments.high_quantile,
    )
    render_details = render_depth_video(
        arguments.input,
        arguments.output,
        model,
        low_bound,
        high_bound,
        width,
        height,
        fps,
        frame_count,
    )
    source_hash_after = sha256(arguments.input)
    if source_hash_before != source_hash_after:
        raise RuntimeError("Source SHA-256 changed during conversion")
    metadata = {
        "schemaVersion": 1,
        "input": str(arguments.input),
        "inputSha256": source_hash_before,
        "output": str(arguments.output),
        "outputSha256": sha256(arguments.output),
        "model": MODEL_ID,
        "device": str(model.device),
        "frameCount": frame_count,
        "fps": fps,
        "sourceWidth": width,
        "sourceHeight": height,
        "width": render_details["outputWidth"],
        "height": render_details["outputHeight"],
        "depthEncoding": "near_white_far_black",
        "globalNormalization": {
            "lowPercentile": arguments.low_quantile,
            "highPercentile": arguments.high_quantile,
            "lowBound": low_bound,
            "highBound": high_bound,
            "sampleStrideFrames": arguments.sample_stride,
        },
        "temporalStabilization": {
            "method": "optical_flow_aligned_ema",
            "currentWeight": 0.80,
            "historyWeight": 0.20,
            "confidenceResetCount": render_details["temporalResets"],
        },
        "audio": "removed",
    }
    arguments.metadata.parent.mkdir(parents=True, exist_ok=True)
    arguments.metadata.write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(metadata, ensure_ascii=False), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
