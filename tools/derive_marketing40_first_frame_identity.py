#!/usr/bin/env python3
"""Derive a clean 9:16 first-frame identity control from the locked actor asset.

This is a deterministic crop and grade only.  It does not synthesize pixels,
and deliberately avoids the subtitle and watermark embedded in original frame 0.
"""

from pathlib import Path
import argparse

import cv2


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()

    image = cv2.imread(args.input, cv2.IMREAD_COLOR)
    if image is None:
        raise SystemExit(f"Cannot read input: {args.input}")

    height, width = image.shape[:2]
    target_ratio = 720 / 1280
    crop_width = int(round(height * target_ratio))
    if crop_width > width:
        raise SystemExit("Input is too narrow for a centered 9:16 crop")
    left = (width - crop_width) // 2
    crop = image[:, left:left + crop_width]
    result = cv2.resize(crop, (720, 1280), interpolation=cv2.INTER_LANCZOS4)

    # Very small warm grade so the clean identity asset does not fight the warm
    # wardrobe lighting defined by the depth controller and source prompt.
    graded = result.astype("float32")
    graded[:, :, 0] *= 0.95  # B
    graded[:, :, 1] *= 0.98  # G
    graded[:, :, 2] *= 1.03  # R
    result = cv2.convertScaleAbs(graded)

    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    if not cv2.imwrite(str(output), result):
        raise SystemExit(f"Cannot write output: {output}")


if __name__ == "__main__":
    main()
