#!/usr/bin/env python3
"""Repair S01 storyboard label and panel geometry without generative retries."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter


PROJECT = Path(__file__).resolve().parents[1] / "projects" / "black-shapewear-car-001"
SOURCE = PROJECT / "assets" / "candidates" / "segment-001-storyboard-v1.png"
OUTPUT = PROJECT / "assets" / "candidates" / "segment-001-storyboard-v2-clean.png"
PREVIEW = PROJECT / "assets" / "candidates" / "segment-001-storyboard-v2-clean-preview.jpg"
RECORD = PROJECT / "assets" / "candidates" / "segment-001-storyboard-cleanup-v2.json"
EXPECTED_SIZE = (1728, 2048)
CELL_SIZE = (576, 1024)
SPLIT_Y = 1080


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def remove_bottom_left_label(image: Image.Image) -> tuple[Image.Image, dict]:
    """Diffuse only bright label strokes inside smooth black-shorts pixels."""
    array = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    x0, y0, x1, y1 = 8, 1930, 205, 2040
    local = array[y0 - 1:y1 + 1, x0 - 1:x1 + 1].copy()
    luminance = local[1:-1, 1:-1].mean(axis=2)
    mask_image = Image.fromarray(np.where(luminance > 70, 255, 0).astype(np.uint8))
    mask_image = mask_image.filter(ImageFilter.MaxFilter(7))
    mask = np.zeros(local.shape[:2], dtype=bool)
    mask[1:-1, 1:-1] = np.asarray(mask_image) > 0
    if not mask.any():
        raise ValueError("No label pixels detected in the bounded repair region")

    original = local.copy()
    for _ in range(600):
        average = (
            np.roll(local, 1, axis=0) + np.roll(local, -1, axis=0)
            + np.roll(local, 1, axis=1) + np.roll(local, -1, axis=1)
        ) / 4.0
        local[mask] = average[mask]
    repaired = array
    repaired[y0 - 1:y1 + 1, x0 - 1:x1 + 1] = np.where(
        mask[..., None], local, original
    )
    return Image.fromarray(np.clip(repaired, 0, 255).astype(np.uint8)), {
        "method": "bounded bright-stroke mask with 7-pixel dilation and harmonic diffusion",
        "region": [x0, y0, x1, y1],
        "maskedPixels": int(mask.sum()),
        "iterations": 600,
    }


def normalize_grid(image: Image.Image) -> Image.Image:
    """Center-crop each source cell to 9:16, then restore 1728 x 2048."""
    sheet = Image.new("RGB", EXPECTED_SIZE)
    for row in range(2):
        for column in range(3):
            left = column * 576
            if row == 0:
                box = (left, 28, left + 576, 1052)
            else:
                box = (left + 16, SPLIT_Y, left + 560, 2048)
            panel = image.crop(box).resize(CELL_SIZE, Image.Resampling.LANCZOS)
            sheet.paste(panel, (column * 576, row * 1024))
    return sheet


def main() -> None:
    for path in (OUTPUT, PREVIEW, RECORD):
        if path.exists():
            raise FileExistsError(f"Refusing to overwrite existing evidence: {path}")
    if not SOURCE.is_file():
        raise FileNotFoundError(SOURCE)

    with Image.open(SOURCE) as source_image:
        source_image.load()
        if source_image.size != EXPECTED_SIZE:
            raise ValueError(f"Unexpected source dimensions: {source_image.size}")
        label_repaired, label_repair = remove_bottom_left_label(source_image)
        cleaned = normalize_grid(label_repaired)
        cleaned.save(OUTPUT, format="PNG", optimize=True)
        preview = cleaned.copy()
        preview.thumbnail((1080, 1280), Image.Resampling.LANCZOS)
        preview.save(PREVIEW, format="JPEG", quality=88, optimize=True)

    with Image.open(OUTPUT) as verified:
        verified.verify()
    with Image.open(OUTPUT) as verified:
        if verified.size != EXPECTED_SIZE:
            raise ValueError(f"Unexpected output dimensions: {verified.size}")
    if PREVIEW.stat().st_size >= 3 * 1024 * 1024:
        raise ValueError("Preview exceeds the 3 MB inspection limit")

    record = {
        "source": "assets/candidates/segment-001-storyboard-v1.png",
        "output": "assets/candidates/segment-001-storyboard-v2-clean.png",
        "preview": "assets/candidates/segment-001-storyboard-v2-clean-preview.jpg",
        "operation": "局部确定性修复左下角AI生成标识；将上下六格分别中心裁切为9:16并恢复1728×2048，不做生成重试，不覆盖原图或v1失败证据。",
        "sourceSha256": sha256(SOURCE),
        "outputSha256": sha256(OUTPUT),
        "outputSize": list(EXPECTED_SIZE),
        "cellSize": list(CELL_SIZE),
        "sourceSplitY": SPLIT_Y,
        "topCropRelativeY": [28, 1052],
        "bottomCropRelativeX": [16, 560],
        "labelRepair": label_repair,
        "generativeRetry": False,
    }
    RECORD.write_text(json.dumps(record, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(record, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
