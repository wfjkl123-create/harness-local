#!/usr/bin/env python3
"""Derive a clean, 9:16 first-frame control image from the supplied source.

This is a deterministic local restoration: it removes the on-screen subtitle
and the visible repeated watermark regions by reframing before inpainting.
It does not call an image/video generation service.
"""

from pathlib import Path
import cv2
import numpy as np


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / (
    "projects/marketing40-shapewear-onefold-001/outputs/depth/"
    "marketing40-first10s/first-frame-source-000.png"
)
OUT = ROOT / (
    "projects/marketing40-shapewear-onefold-001/outputs/depth/"
    "marketing40-first10s/first-frame-clean-control-v1.png"
)
MASK_OUT = ROOT / (
    "projects/marketing40-shapewear-onefold-001/outputs/depth/"
    "marketing40-first10s/first-frame-clean-control-v1.mask.png"
)


def rotated_box(mask: np.ndarray, center: tuple[int, int], size: tuple[int, int], angle: float) -> None:
    box = cv2.boxPoints((center, size, angle)).astype(np.int32)
    cv2.fillConvexPoly(mask, box, 255)


def main() -> None:
    source = cv2.imread(str(SOURCE), cv2.IMREAD_COLOR)
    if source is None:
        raise SystemExit(f"Unreadable source: {SOURCE}")

    # The original lower third contains the large burned-in caption.  A tight
    # 9:16 crop preserves the phone's low-angle close-up while excluding it.
    crop = source[0:700, 326:720].copy()  # 394 x 700 ~= 9:16
    crop = cv2.resize(crop, (720, 1280), interpolation=cv2.INTER_LANCZOS4)

    # Repeated light-grey diagonal watermarks within the retained crop.  The
    # masks are deliberately constrained around letters, not facial features.
    mask = np.zeros(crop.shape[:2], dtype=np.uint8)
    for center, size, angle in [
        ((80, 160), (130, 34), -39),
        ((440, 265), (134, 34), -39),
        ((137, 548), (138, 34), -39),
        ((510, 717), (132, 34), -39),
        ((455, 944), (135, 34), -39),
        ((103, 1060), (132, 34), -39),
    ]:
        rotated_box(mask, center, size, angle)

    # A slightly expanded mask lets Telea replace anti-aliased edge pixels.
    mask = cv2.dilate(mask, np.ones((5, 5), dtype=np.uint8), iterations=1)
    restored = cv2.inpaint(crop, mask, 5, cv2.INPAINT_TELEA)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    if not cv2.imwrite(str(OUT), restored):
        raise SystemExit(f"Could not write: {OUT}")
    if not cv2.imwrite(str(MASK_OUT), mask):
        raise SystemExit(f"Could not write: {MASK_OUT}")
    print(OUT)
    print(MASK_OUT)


if __name__ == "__main__":
    main()
