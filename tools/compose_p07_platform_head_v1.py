#!/usr/bin/env python3
"""Deterministically insert a platform-generated P07 head into the anonymized frame.

The script deliberately has no face-recognition or source-frame input.  It accepts
only the fully anonymized action-frame and the platform-generated candidate, then
records a pixel-preservation audit for all exterior pixels.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import cv2
import numpy as np


DEFAULT_POLYGON = (
    (306, 454), (350, 390), (421, 354), (511, 348), (594, 372),
    (653, 431), (693, 532), (714, 668), (712, 842), (685, 982),
    (637, 1086), (567, 1142), (485, 1150), (412, 1116), (353, 1035),
    (318, 913), (300, 766),
)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def parse_polygon(raw: str) -> np.ndarray:
    points: list[tuple[int, int]] = []
    for token in raw.split():
        x_text, y_text = token.split(",", 1)
        points.append((int(x_text), int(y_text)))
    if len(points) < 3:
        raise ValueError("polygon must contain at least three x,y points")
    return np.asarray(points, dtype=np.int32)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", required=True, type=Path)
    parser.add_argument("--generated-head", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--mask-output", required=True, type=Path)
    parser.add_argument("--audit-json", required=True, type=Path)
    parser.add_argument("--feather-px", type=int, default=18)
    parser.add_argument("--polygon", default="")
    args = parser.parse_args()

    for output in (args.output, args.mask_output, args.audit_json):
        if output.exists():
            raise FileExistsError(f"refusing to overwrite existing artifact: {output}")
    if args.feather_px < 2 or args.feather_px % 2:
        raise ValueError("--feather-px must be an even integer of at least 2")

    base = cv2.imread(str(args.base), cv2.IMREAD_COLOR)
    generated = cv2.imread(str(args.generated_head), cv2.IMREAD_COLOR)
    if base is None or generated is None:
        raise RuntimeError("could not load base or generated-head image")
    if base.shape != generated.shape:
        raise ValueError(f"image shapes differ: base={base.shape}, generated={generated.shape}")

    polygon = parse_polygon(args.polygon) if args.polygon else np.asarray(DEFAULT_POLYGON, dtype=np.int32)
    height, width = base.shape[:2]
    if np.any(polygon[:, 0] < 0) or np.any(polygon[:, 0] >= width) or np.any(polygon[:, 1] < 0) or np.any(polygon[:, 1] >= height):
        raise ValueError("polygon extends outside the image")

    hard_mask = np.zeros((height, width), dtype=np.uint8)
    cv2.fillPoly(hard_mask, [polygon], 255)
    alpha = cv2.GaussianBlur(hard_mask, (args.feather_px + 1, args.feather_px + 1), 0).astype(np.float32) / 255.0
    alpha_3 = alpha[:, :, None]
    output = np.rint(base.astype(np.float32) * (1.0 - alpha_3) + generated.astype(np.float32) * alpha_3).astype(np.uint8)

    support = alpha > 0.0
    changed = np.any(output != base, axis=2)
    outside_changed = int(np.count_nonzero(changed & ~support))
    if outside_changed:
        raise RuntimeError(f"pixel-preservation failure: {outside_changed} changed pixels outside alpha")

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.mask_output.parent.mkdir(parents=True, exist_ok=True)
    args.audit_json.parent.mkdir(parents=True, exist_ok=True)
    if not cv2.imwrite(str(args.output), output):
        raise RuntimeError("failed writing output")
    if not cv2.imwrite(str(args.mask_output), np.rint(alpha * 255.0).astype(np.uint8)):
        raise RuntimeError("failed writing alpha mask")

    ys, xs = np.where(support)
    audit = {
        "schema": "p07-platform-head-composite-v1",
        "base": {"path": str(args.base), "sha256": sha256(args.base)},
        "generated_head": {"path": str(args.generated_head), "sha256": sha256(args.generated_head)},
        "output": {"path": str(args.output), "sha256": sha256(args.output)},
        "mask": {"path": str(args.mask_output), "sha256": sha256(args.mask_output)},
        "image": {"width": width, "height": height, "channels": int(base.shape[2])},
        "composite": {
            "polygon": polygon.tolist(),
            "feather_px": args.feather_px,
            "support_pixels": int(np.count_nonzero(support)),
            "support_ratio": float(np.count_nonzero(support) / (height * width)),
            "support_bbox_xywh": [int(xs.min()), int(ys.min()), int(xs.max() - xs.min() + 1), int(ys.max() - ys.min() + 1)],
        },
        "invariants": {
            "source_rgb_pixels_used": False,
            "outside_alpha_change_pixels": outside_changed,
            "base_rgb_pixels_preserved_when_alpha_zero": outside_changed == 0,
            "only_platform_generated_head_rgb_used_inside_alpha": True,
        },
    }
    args.audit_json.write_text(json.dumps(audit, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(audit, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
