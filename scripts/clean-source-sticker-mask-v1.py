#!/usr/bin/env python3
"""Mask the burned-in promo sticker + arrow overlay for depth inference.

Reads the locked source video once, sequentially.  Frames inside the three
verified overlay windows get a fixed lower-left rectangle inpainted
(OpenCV Telea, radius 5) so the red "50% OFF" sticker and the white cursor
arrows cannot form a fixed rectangular fake-depth surface.  All other frames
are passed through unchanged.  Output is 2160x3840 60fps H.264 (CRF 12,
yuv420p), no audio, exactly the source frame count.

The faint bottom-right "Y" watermark was verified to produce no depth
artifact and is intentionally left untouched.

usage: clean-source-sticker-mask-v1.py INPUT OUTPUT STATS_JSON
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

EXPECTED_SOURCE_SHA = "6f6b69abe3e069d29012a56e6063d04fee46ee6527cd23600c8ad4e0378b70ff"
EXPECTED_FRAMES = 2398
FPS = 60.0

# Verified by full-file sequential ffmpeg decode scan (2026-08-27):
#   frames 12-14      (t=0.200-0.233)
#   frames 539-1165   (t=8.983-19.417)
#   frames 2224-2397  (t=37.067-39.950)
MASK_WINDOWS = [(12, 14), (539, 1165), (2224, 2397)]

# Sticker + roaming cursor arrows, source 2160x3840 coordinates.
MASK_X0, MASK_X1 = 90, 690
MASK_Y0, MASK_Y1 = 3080, 3420


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main() -> None:
    if len(sys.argv) != 4:
        raise RuntimeError("usage: clean-source-sticker-mask-v1.py INPUT OUTPUT STATS_JSON")
    source = Path(sys.argv[1]).resolve()
    output = Path(sys.argv[2]).resolve()
    stats_path = Path(sys.argv[3]).resolve()
    if sha256_file(source) != EXPECTED_SOURCE_SHA:
        raise RuntimeError("source SHA does not match the locked authority")
    if output.exists() or stats_path.exists():
        raise RuntimeError("refusing to overwrite an existing output")
    output.parent.mkdir(parents=True, exist_ok=True)
    stats_path.parent.mkdir(parents=True, exist_ok=True)

    capture = cv2.VideoCapture(str(source))
    if not capture.isOpened():
        raise RuntimeError("could not open source video")
    width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = float(capture.get(cv2.CAP_PROP_FPS))
    frame_count = int(capture.get(cv2.CAP_PROP_FRAME_COUNT))
    if (width, height) != (2160, 3840) or abs(fps - FPS) > 0.01 or frame_count != EXPECTED_FRAMES:
        raise RuntimeError("source metadata does not match the locked 2160x3840 60fps 2398-frame authority")

    writer = subprocess.Popen([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
        "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{width}x{height}",
        "-r", "60", "-i", "pipe:0", "-an", "-c:v", "libx264",
        "-preset", "fast", "-crf", "12", "-pix_fmt", "yuv420p", str(output)
    ], stdin=subprocess.PIPE)

    mask = np.zeros((height, width), dtype=np.uint8)
    mask[MASK_Y0:MASK_Y1, MASK_X0:MASK_X1] = 255
    windowed = set()
    for start, end in MASK_WINDOWS:
        windowed.update(range(start, end + 1))

    processed = 0
    masked_frames = 0
    started = time.time()
    while True:
        ok, frame = capture.read()
        if not ok:
            break
        if processed in windowed:
            frame = cv2.inpaint(frame, mask, 5, cv2.INPAINT_TELEA)
            masked_frames += 1
        writer.stdin.write(frame.tobytes())
        processed += 1
    capture.release()
    writer.stdin.close()
    if writer.wait() != 0:
        raise RuntimeError("ffmpeg writer failed")
    if processed != EXPECTED_FRAMES:
        raise RuntimeError(f"frame count mismatch: wrote {processed}, expected {EXPECTED_FRAMES}")

    stats = {
        "schemaVersion": 1,
        "inputPath": str(source),
        "inputSha256": EXPECTED_SOURCE_SHA,
        "outputPath": str(output),
        "outputSha256": sha256_file(output),
        "frameCount": processed,
        "maskedFrameCount": masked_frames,
        "maskWindows": [{"startFrame": s, "endFrame": e} for s, e in MASK_WINDOWS],
        "maskBox": {"x0": MASK_X0, "x1": MASK_X1, "y0": MASK_Y0, "y1": MASK_Y1},
        "method": "cv2.inpaint Telea radius 5, fixed lower-left rectangle, overlay windows only",
        "yWatermark": "verified no depth artifact; left untouched",
        "elapsedSec": round(time.time() - started, 3),
    }
    stats_path.write_text(json.dumps(stats, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
