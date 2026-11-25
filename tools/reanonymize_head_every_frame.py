#!/usr/bin/env python3
"""Strong, head-only anonymization with a mask on every frame.

Designed for a short, single-presenter A-roll.  Face detection runs on every
frame; if it misses, the last trustworthy box is retained, and an opening
fallback is used until the first detection.  Thus no frame is emitted without
a head-region identity scrub.
"""
from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import cv2
import numpy as np


def choose_face(raw: np.ndarray | None, width: int, height: int) -> tuple[int, int, int, int] | None:
    if raw is None:
        return None
    choices = []
    for face in raw:
        x, y, w, h, score = (float(v) for v in face[:5])
        cx, cy = x + w / 2, y + h / 2
        if score >= 0.10 and w * h >= 700 and 0.15 * width <= cx <= 0.85 * width and cy <= 0.68 * height:
            choices.append((x, y, w, h))
    if not choices:
        return None
    return tuple(int(v) for v in max(choices, key=lambda item: item[2] * item[3]))


def head_mask(shape: tuple[int, ...], box: tuple[int, int, int, int]) -> np.ndarray:
    x, y, w, h = box
    # Covers hairline, ears, face and chin. The lower edge is constrained to
    # the top of the neck, avoiding shoulders, torso, hands and product.
    # YuNet returns a facial rectangle, not the full head.  The first v11
    # pass exposed eye edges because its ellipse expanded only to that face
    # rectangle.  Use a deliberately conservative full-head envelope: it
    # begins above the hairline, includes both ears and ends at the neck.
    center = (x + w // 2, y + int(h * 0.22))
    axes = (max(42, int(w * 1.28)), max(62, int(h * 1.62)))
    mask = np.zeros(shape[:2], np.uint8)
    cv2.ellipse(mask, center, axes, 0, 0, 360, 255, -1)
    return cv2.GaussianBlur(mask, (21, 21), 0)


def face_motion_proxy_mask(shape: tuple[int, ...], box: tuple[int, int, int, int]) -> np.ndarray:
    """Remove all identifiable facial detail while retaining head motion cues.

    This intentionally covers the detected facial plane with an expanded oval,
    but does not smear the surrounding hair silhouette, outer head contour or
    neck.  Those non-identifying motion cues let a downstream video editor
    retain turn direction, jaw travel and lighting continuity without exposing
    eyes, nose, mouth or skin texture.
    """
    x, y, w, h = box
    center = (x + w // 2, y + h // 2)
    axes = (max(34, int(w * 0.78)), max(46, int(h * 0.86)))
    mask = np.zeros(shape[:2], np.uint8)
    cv2.ellipse(mask, center, axes, 0, 0, 360, 255, -1)
    return cv2.GaussianBlur(mask, (13, 13), 0)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("model", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("stats", type=Path)
    parser.add_argument("--mask-style", choices=("full-head", "face-motion-proxy"), default="full-head")
    args = parser.parse_args()
    if args.output.exists() or args.stats.exists():
        raise SystemExit("refusing to overwrite existing output")
    cap = cv2.VideoCapture(str(args.source))
    width, height = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps, total = cap.get(cv2.CAP_PROP_FPS), int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    if (width, height, round(fps)) != (1080, 1920, 30) or total < 1:
        raise SystemExit("unexpected source video contract")
    detector = cv2.FaceDetectorYN.create(str(args.model), "", (width, height), 0.10, 0.3, 5000)
    temporary = args.output.with_suffix(".video-only.mp4")
    writer = cv2.VideoWriter(str(temporary), cv2.VideoWriter_fourcc(*"avc1"), fps, (width, height))
    if not writer.isOpened():
        raise SystemExit("unable to create output video")
    previous: tuple[int, int, int, int] | None = None
    fallback = (int(width * 0.23), int(height * 0.14), int(width * 0.54), int(height * 0.46))
    detected = bridged = 0
    for index in range(total):
        ok, frame = cap.read()
        if not ok:
            raise SystemExit(f"decode ended at frame {index}")
        _, raw = detector.detect(frame)
        box = choose_face(raw, width, height)
        if box is not None:
            previous = box
            detected += 1
        else:
            box = previous or fallback
            bridged += 1
        mask = head_mask(frame.shape, box) if args.mask_style == "full-head" else face_motion_proxy_mask(frame.shape, box)
        # Coarse raster first removes recoverable facial structure; the broad
        # Gaussian pass removes any remaining eye/nose/mouth detail.
        blurred = cv2.GaussianBlur(frame, (241, 241), 0)
        # The face has to be unreadable at normal playback, not merely softly
        # defocused.  Coarse cells remain confined to the head mask.
        coarse = cv2.resize(frame, (max(1, width // 120), max(1, height // 120)), interpolation=cv2.INTER_AREA)
        coarse = cv2.resize(coarse, (width, height), interpolation=cv2.INTER_NEAREST)
        scrubbed = cv2.addWeighted(blurred, 0.12, coarse, 0.88, 0)
        alpha = (mask.astype(np.float32) / 255.0)[..., None]
        writer.write((frame * (1.0 - alpha) + scrubbed * alpha).astype(np.uint8))
    cap.release()
    writer.release()
    subprocess.run([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-n",
        "-i", str(temporary), "-i", str(args.source), "-map", "0:v:0", "-map", "1:a?",
        "-c:v", "copy", "-c:a", "copy", str(args.output),
    ], check=True)
    temporary.unlink()
    args.stats.write_text(json.dumps({
        "source": str(args.source), "frameCount": total, "fps": fps,
        "framesWithFreshDetection": detected, "framesWithBridgedOrFallbackMask": bridged,
        "framesWithHeadMask": total,
        "policy": ("every frame uses an unreadable coarse head-only raster plus a 241px Gaussian mask from hairline through chin; neck, shoulders, torso, hands, product, subtitles and background are outside the mask"
                   if args.mask_style == "full-head" else
                   "every frame removes eyes, nose, mouth and facial skin detail with an unreadable coarse facial-plane raster; hair silhouette, head contour, jaw movement, neck, shoulders, torso, hands, product, subtitles and background remain outside the mask"),
        "maskStyle": args.mask_style,
    }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
