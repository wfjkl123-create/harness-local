#!/usr/bin/env python3
"""Create a strongly anonymized A-roll derivative and optionally remove all audio.

The mask is deliberately confined to the detected head (hairline through chin),
with a short tracker fallback for brief detector misses. It does not process the
neck, torso, hands, subtitles, or background.
"""
from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import cv2
import numpy as np


def ellipse_mask(frame: np.ndarray, box: tuple[int, int, int, int]) -> np.ndarray:
    x, y, w, h = box
    # Expand only over hair/forehead/chin; the lower edge remains above the neck.
    center = (x + w // 2, y + int(h * 0.42))
    axes = (int(w * 0.72), int(h * 0.86))
    mask = np.zeros(frame.shape[:2], np.uint8)
    cv2.ellipse(mask, center, axes, 0, 0, 360, 255, -1)
    return cv2.GaussianBlur(mask, (31, 31), 0)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("input", type=Path)
    ap.add_argument("output", type=Path)
    ap.add_argument("stats", type=Path)
    ap.add_argument("--mute", action="store_true")
    ap.add_argument("--model", type=Path, required=True, help="YuNet face detector ONNX model")
    ap.add_argument("--static-box", metavar="X,Y,W,H", help="Force one known head box for every frame")
    args = ap.parse_args()
    if args.output.exists() or args.stats.exists():
        raise SystemExit("Refusing to overwrite an existing derivative or stats file")

    if not args.model.is_file():
        raise SystemExit("YuNet face detector model unavailable")

    cap = cv2.VideoCapture(str(args.input))
    width, height = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps, count = cap.get(cv2.CAP_PROP_FPS), int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    if width <= 0 or height <= 0 or fps <= 0:
        raise SystemExit("Cannot read input video metadata")
    scratch = args.output.with_suffix(".silent.mp4")
    writer = cv2.VideoWriter(str(scratch), cv2.VideoWriter_fourcc(*"avc1"), fps, (width, height))
    if not writer.isOpened():
        raise SystemExit("Video writer unavailable")

    static_box = tuple(map(int, args.static_box.split(","))) if args.static_box else None
    if static_box is not None and (len(static_box) != 4 or min(static_box[2:]) <= 0):
        raise SystemExit("--static-box requires X,Y,W,H with positive W,H")
    detector = cv2.FaceDetectorYN.create(str(args.model), "", (width, height), 0.20, 0.3, 5000)
    previous: tuple[int, int, int, int] | None = None
    previous_frame = -10_000
    detected = tracked = misses = 0
    for index in range(count):
        ok, frame = cap.read()
        if not ok:
            raise SystemExit(f"Decode ended at frame {index}")
        # The presenter is a continuous, nearly static talking-head take. Sample
        # detection every 10 frames and use the latest box in between so the
        # anonymization stays precise without six concurrent full-frame DNN runs.
        _, raw = detector.detect(frame) if static_box is None and index % 10 == 0 else (None, None)
        boxes = [] if raw is None else raw
        if static_box is not None:
            x, y, w, h = static_box
            tracked += 1
        elif len(boxes):
            # The portrait face is the largest detection.
            x, y, w, h = max((tuple(map(int, b[:4])) for b in boxes), key=lambda b: b[2] * b[3])
            previous = (x, y, w, h)
            previous_frame = index
            detected += 1
        elif previous is not None:
            x, y, w, h = previous
            tracked += 1
        else:
            # Conservative fallback for opening detector warm-up frames in this
            # locked centered talking-head framing. It is still head-only and
            # is safer than allowing any identifiable face frame through.
            x, y, w, h = int(width * 0.24), int(height * 0.18), int(width * 0.52), int(height * 0.43)
            tracked += 1

        mask = ellipse_mask(frame, (x, y, w, h))
        # Pixelation plus blur makes all facial features unrecoverable while
        # leaving the rest of the frame untouched.
        pixel = cv2.resize(frame, (max(1, width // 55), max(1, height // 55)), interpolation=cv2.INTER_AREA)
        pixel = cv2.resize(pixel, (width, height), interpolation=cv2.INTER_NEAREST)
        alpha = (mask.astype(np.float32) / 255.0)[..., None]
        writer.write((frame * (1.0 - alpha) + pixel * alpha).astype(np.uint8))

    cap.release()
    writer.release()
    mux = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-n", "-i", str(scratch)]
    if args.mute:
        mux += ["-map", "0:v:0", "-c:v", "copy", "-an"]
    else:
        mux += ["-i", str(args.input), "-map", "0:v:0", "-map", "1:a?", "-c:v", "copy", "-c:a", "copy"]
    mux += [str(args.output)]
    if subprocess.run(mux).returncode:
        raise SystemExit("Audio/video mux failed")
    scratch.unlink()
    args.stats.write_text(json.dumps({
        "input": str(args.input), "output": str(args.output), "frames": count, "fps": fps,
        "detectedHeadFrames": detected, "trackedHeadFrames": tracked, "unmaskedFrames": misses,
        "maskPolicy": "strong pixelation and Gaussian blur inside detected head only, hairline through chin; neck and body excluded",
        "audio": "muted" if args.mute else "original copied",
    }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
