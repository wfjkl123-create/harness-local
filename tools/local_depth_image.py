#!/usr/bin/env python3
"""Offline monochrome depth conversion for one still image, without overwriting it."""

from __future__ import annotations
# BLOCKED-LOCAL-VIDEO-MODEL（2026-11-26 用户明令）：禁止在本地生成深度视频。
# 深度视频一律在 LibTV 画布点“深度动作捕捉”生成，见 docs/rules/production-lessons.md 第 3 条。
import sys as _blocked_sys
_blocked_sys.exit("已禁用：禁止本地生成深度视频，改用 LibTV。见 docs/rules/production-lessons.md 第 3 条。")


import argparse
import hashlib
import json
from pathlib import Path

import cv2
import numpy as np

from local_depth_video import DepthModel


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--metadata", required=True, type=Path)
    parser.add_argument("--low-quantile", type=float, default=2.0)
    parser.add_argument("--high-quantile", type=float, default=98.0)
    arguments = parser.parse_args()
    if not 0 <= arguments.low_quantile < arguments.high_quantile <= 100:
        raise ValueError("Quantiles must be ordered percentages")
    if not arguments.input.is_file():
        raise FileNotFoundError(arguments.input)
    if arguments.output.exists() or arguments.metadata.exists():
        raise FileExistsError("Output or metadata already exists; version the requested path instead")

    source_hash_before = sha256(arguments.input)
    source = cv2.imread(str(arguments.input), cv2.IMREAD_COLOR)
    if source is None:
        raise RuntimeError(f"Cannot decode input image: {arguments.input}")
    height, width = source.shape[:2]
    model = DepthModel()
    depth = model.predict(source)
    low_bound, high_bound = np.percentile(depth, [arguments.low_quantile, arguments.high_quantile])
    if not np.isfinite(low_bound) or not np.isfinite(high_bound) or high_bound <= low_bound:
        raise RuntimeError("Could not derive usable depth range")
    gray = np.rint(np.clip((depth - low_bound) / (high_bound - low_bound), 0.0, 1.0) * 255.0).astype(np.uint8)
    arguments.output.parent.mkdir(parents=True, exist_ok=True)
    if not cv2.imwrite(str(arguments.output), gray):
        raise RuntimeError(f"Could not write output: {arguments.output}")
    source_hash_after = sha256(arguments.input)
    if source_hash_before != source_hash_after:
        raise RuntimeError("Source SHA-256 changed during conversion")
    metadata = {
        "schemaVersion": 1,
        "input": str(arguments.input),
        "inputSha256": source_hash_before,
        "output": str(arguments.output),
        "outputSha256": sha256(arguments.output),
        "model": "depth-anything/Depth-Anything-V2-Small-hf",
        "device": str(model.device),
        "width": width,
        "height": height,
        "depthEncoding": "near_white_far_black",
        "globalNormalization": {
            "scope": "single_source_image",
            "lowPercentile": arguments.low_quantile,
            "highPercentile": arguments.high_quantile,
            "lowBound": float(low_bound),
            "highBound": float(high_bound),
        },
        "colorMode": "pure_grayscale_depth_only",
    }
    arguments.metadata.parent.mkdir(parents=True, exist_ok=True)
    arguments.metadata.write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(metadata, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
