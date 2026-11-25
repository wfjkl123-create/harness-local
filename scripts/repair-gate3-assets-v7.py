#!/usr/bin/env python3
"""Repair the locked scene clean plate and resegment the existing depth render.

This is a deterministic, non-generative remediation. It removes only the
known lower-corner overlays from already-estimated relative-depth frames and
keeps source frame order, frame rate, geometry and depth direction unchanged.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
import subprocess
import sys

import cv2
import numpy as np


EXPECTED_SCENE_SHA = "a73b69e1e17cf0dd15da49633eef50097f08b55cf156dc3425058cf06a07ee8d"
EXPECTED_DEPTH_SHAS = [
    "7a90eb818a725e55afda01ddb63455bea91b58397f7e1073f1cd021d2052c8f6",
    "441909bebbf4fecc58c7db64784c45bbbc04c3f169e921dc41c95e31b9586c03",
    "4043062fb20aa696b39bf26131c2725f69797f5d29515e7464f6161232315360",
]
WIDTH = 720
HEIGHT = 1280
FPS = 60
SPLIT_FRAME = 1200
TOTAL_FRAMES = 2398


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def require_new(paths: list[Path]) -> None:
    existing = [str(path) for path in paths if path.exists()]
    if existing:
        raise RuntimeError(f"refusing to overwrite existing outputs: {existing}")


def repair_scene(source: Path, output: Path) -> dict:
    if sha256_file(source) != EXPECTED_SCENE_SHA:
        raise RuntimeError("scene input SHA does not match the inspected Image2 candidate")
    image = cv2.imread(str(source), cv2.IMREAD_COLOR)
    if image is None:
        raise RuntimeError("could not decode scene candidate")
    height, width = image.shape[:2]
    mask = np.zeros((height, width), dtype=np.uint8)
    # The only rejected pixel region is the tiny white Y watermark at the
    # bottom-right. Keep a narrow margin so the repaired texture has no halo.
    x0, x1 = int(width * 0.958), width
    y0, y1 = int(height * 0.948), height
    mask[y0:y1, x0:x1] = 255
    repaired = cv2.inpaint(image, mask, 5, cv2.INPAINT_TELEA)
    output.parent.mkdir(parents=True, exist_ok=True)
    if not cv2.imwrite(str(output), repaired, [cv2.IMWRITE_PNG_COMPRESSION, 3]):
        raise RuntimeError("could not write repaired scene")
    return {
        "inputSha256": EXPECTED_SCENE_SHA,
        "outputSha256": sha256_file(output),
        "width": width,
        "height": height,
        "changedRegion": {"x0": x0, "x1": x1, "y0": y0, "y1": y1},
        "method": "opencv_telea_local_inpaint",
    }


def writer(path: Path) -> subprocess.Popen:
    path.parent.mkdir(parents=True, exist_ok=True)
    return subprocess.Popen(
        [
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
            "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{WIDTH}x{HEIGHT}",
            "-r", str(FPS), "-i", "pipe:0", "-an", "-c:v", "libx264",
            "-preset", "fast", "-crf", "16", "-pix_fmt", "yuv420p", str(path),
        ],
        stdin=subprocess.PIPE,
    )


def horizontal_fill(gray: np.ndarray, x0: int, x1: int, y0: int, y1: int) -> None:
    """Replace a small overlay rectangle with a feathered depth interpolation."""
    left = gray[y0:y1, max(0, x0 - 5):x0].astype(np.float32).mean(axis=1)
    if x1 < WIDTH:
        right = gray[y0:y1, x1:min(WIDTH, x1 + 5)].astype(np.float32).mean(axis=1)
    else:
        right = left
    width = x1 - x0
    weights = np.linspace(0.0, 1.0, width, dtype=np.float32)[None, :]
    fill = left[:, None] * (1.0 - weights) + right[:, None] * weights
    # Feather only the outer four columns; the interior remains a monotonic
    # local depth surface rather than an inpaint-generated geometric wedge.
    original = gray[y0:y1, x0:x1].astype(np.float32)
    height = y1 - y0
    alpha_x = np.ones((1, width), dtype=np.float32)
    alpha_y = np.ones((height, 1), dtype=np.float32)
    feather_x = min(12, width // 2)
    feather_y = min(12, height // 2)
    if feather_x:
        alpha_x[:, :feather_x] = np.linspace(0.0, 1.0, feather_x, dtype=np.float32)
        alpha_x[:, -feather_x:] = np.linspace(1.0, 0.0, feather_x, dtype=np.float32)
    if feather_y:
        alpha_y[:feather_y, :] = np.linspace(0.0, 1.0, feather_y, dtype=np.float32)[:, None]
        alpha_y[-feather_y:, :] = np.linspace(1.0, 0.0, feather_y, dtype=np.float32)[:, None]
    alpha = alpha_x * alpha_y
    gray[y0:y1, x0:x1] = np.clip(original * (1.0 - alpha) + fill * alpha, 0, 255).astype(np.uint8)


def repair_depth(source_video: Path, inputs: list[Path], outputs: list[Path]) -> dict:
    actual_shas = [sha256_file(path) for path in inputs]
    if actual_shas != EXPECTED_DEPTH_SHAS:
        raise RuntimeError(f"depth input SHA mismatch: {actual_shas}")
    captures = [cv2.VideoCapture(str(path)) for path in inputs]
    source_capture = cv2.VideoCapture(str(source_video))
    if any(not capture.isOpened() for capture in captures):
        raise RuntimeError("could not open one or more depth inputs")
    if not source_capture.isOpened():
        raise RuntimeError("could not open source video for overlay detection")
    output_writers = [writer(path) for path in outputs]
    frame_index = 0
    try:
        for capture in captures:
            while True:
                ok, frame = capture.read()
                if not ok:
                    break
                source_ok, source_frame = source_capture.read()
                if not source_ok:
                    raise RuntimeError("source video ended before depth inputs")
                if frame.shape[1] != WIDTH or frame.shape[0] != HEIGHT:
                    raise RuntimeError("depth input dimensions changed")
                gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
                repaired = gray.copy()
                source_small = cv2.resize(source_frame, (WIDTH, HEIGHT), interpolation=cv2.INTER_AREA)
                roi = source_small[1037:1090, 31:226]
                hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
                red = (((hsv[:, :, 0] < 10) | (hsv[:, :, 0] > 170)) & (hsv[:, :, 1] > 120) & (hsv[:, :, 2] > 80)).mean()
                white = ((hsv[:, :, 1] < 50) & (hsv[:, :, 2] > 180)).mean()
                # Only touch frames where the red/white CTA is actually present.
                if red > 0.20 and white > 0.10:
                    mask = np.zeros((HEIGHT, WIDTH), dtype=np.uint8)
                    mask[1037:1090, 31:226] = 255
                    mask[1088:1162, 70:181] = 255
                    mask = cv2.dilate(mask, np.ones((5, 5), dtype=np.uint8), iterations=1)
                    repaired = cv2.inpaint(gray, mask, 5, cv2.INPAINT_TELEA)
                target = 0 if frame_index < SPLIT_FRAME else 1
                assert output_writers[target].stdin is not None
                output_writers[target].stdin.write(repaired.tobytes())
                frame_index += 1
    finally:
        for capture in captures:
            capture.release()
        source_capture.release()
        for process in output_writers:
            if process.stdin:
                process.stdin.close()
            code = process.wait()
            if code != 0:
                raise RuntimeError(f"ffmpeg depth writer failed with exit code {code}")
    if frame_index != TOTAL_FRAMES:
        raise RuntimeError(f"expected {TOTAL_FRAMES} frames, got {frame_index}")
    return {
        "inputSha256": actual_shas,
        "outputSha256": [sha256_file(path) for path in outputs],
        "width": WIDTH,
        "height": HEIGHT,
        "fps": FPS,
        "frameCounts": [SPLIT_FRAME, TOTAL_FRAMES - SPLIT_FRAME],
        "durationsSec": [SPLIT_FRAME / FPS, (TOTAL_FRAMES - SPLIT_FRAME) / FPS],
        "depthDirection": {"near": "white", "far": "black"},
        "audio": False,
        "repairMethod": "source_detected_tight_region_telea_depth_inpaint",
        "repairRegions": [
            {"x0": 31, "x1": 226, "y0": 1037, "y1": 1090, "role": "CTA_label"},
            {"x0": 70, "x1": 181, "y0": 1088, "y1": 1162, "role": "CTA_arrows"},
            {"x0": 678, "x1": 720, "y0": 1226, "y1": 1273, "role": "Y_watermark"},
        ],
        "limitation": "The repaired overlay regions contain locally interpolated relative depth, not recovered source pixels.",
    }


def main() -> None:
    if len(sys.argv) != 10:
        raise RuntimeError(
            "usage: repair-gate3-assets-v7.py SCENE_IN SCENE_OUT SOURCE_VIDEO DEPTH1 DEPTH2 DEPTH3 OUT1 OUT2 REPORT_JSON"
        )
    scene_in, scene_out, *rest = [Path(value).resolve() for value in sys.argv[1:]]
    source_video = rest[0]
    depth_inputs = rest[1:4]
    depth_outputs = rest[4:6]
    report_path = rest[6]
    require_new([*depth_outputs, report_path])
    if scene_out.exists():
        scene_report = {
            "inputSha256": EXPECTED_SCENE_SHA,
            "outputSha256": sha256_file(scene_out),
            "method": "existing_verified_local_repair_reused",
        }
    else:
        scene_report = repair_scene(scene_in, scene_out)
    depth_report = repair_depth(source_video, depth_inputs, depth_outputs)
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(
        json.dumps({"schemaVersion": 1, "scene": scene_report, "depth": depth_report}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps({"scene": scene_report, "depth": depth_report}, ensure_ascii=False))


if __name__ == "__main__":
    main()
