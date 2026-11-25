#!/usr/bin/env python3
"""Derive a clean, full-scene opening control frame from the user-supplied clip.

This is deliberately a local, deterministic restoration pass: it does not call an
image model, does not submit a paid generation, and never overwrites the source.
The masks target the overlaid preview notice and repeated diagonal source marks
only; they do not invent a new scene or product.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import cv2
import numpy as np


def rotated_box(mask: np.ndarray, cx: int, cy: int, width: int, height: int, angle: float) -> None:
    rect = ((float(cx), float(cy)), (float(width), float(height)), float(angle))
    points = cv2.boxPoints(rect).astype(np.int32)
    cv2.fillConvexPoly(mask, points, 255)


def watermark_mask(shape: tuple[int, int]) -> np.ndarray:
    height, width = shape
    mask = np.zeros((height, width), dtype=np.uint8)

    # Top-right preview-only notice.
    cv2.rectangle(mask, (535, 14), (719, 64), 255, thickness=-1)

    # Repeated diagonal “保时原创，请勿盗用” source marks.  The locations are
    # fixed against original-03.png; each small stroke is expanded only enough
    # for local inpainting to recover the surrounding garment, wall or hair.
    marks = [
        (161, 170), (293, 180), (453, 202), (610, 205),
        (91, 472), (205, 562), (374, 583), (516, 541), (655, 647),
        (96, 799), (226, 868), (367, 827), (516, 927), (655, 939),
        (102, 1078), (246, 1152), (397, 1105), (546, 1191), (673, 1211),
    ]
    for cx, cy in marks:
        rotated_box(mask, cx, cy, 132, 24, -43)

    # Keep a gentle safety boundary; masks never spill beyond the frame.
    return cv2.GaussianBlur(mask, (5, 5), 0)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--mask-out", type=Path, required=True)
    args = parser.parse_args()

    image = cv2.imread(str(args.source), cv2.IMREAD_COLOR)
    if image is None:
        raise SystemExit(f"Cannot read {args.source}")
    if image.shape[:2] != (1280, 720):
        raise SystemExit(f"Expected 720x1280 source, got {image.shape[1]}x{image.shape[0]}")

    mask = watermark_mask(image.shape[:2])
    cleaned = cv2.inpaint(image, mask, 7, cv2.INPAINT_TELEA)

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.mask_out.parent.mkdir(parents=True, exist_ok=True)
    if not cv2.imwrite(str(args.out), cleaned):
        raise SystemExit(f"Cannot write {args.out}")
    if not cv2.imwrite(str(args.mask_out), mask):
        raise SystemExit(f"Cannot write {args.mask_out}")


if __name__ == "__main__":
    main()
