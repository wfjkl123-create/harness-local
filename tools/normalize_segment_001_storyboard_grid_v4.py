#!/usr/bin/env python3
"""Normalize measured S01 panel interiors to six exact 9:16 grid cells."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

from PIL import Image, ImageDraw

from repair_segment_001_storyboard_grid_v2 import remove_bottom_left_label


PROJECT = Path(__file__).resolve().parents[1] / "projects" / "black-shapewear-car-001"
SOURCE = PROJECT / "assets" / "candidates" / "segment-001-storyboard-v1.png"
OUTPUT = PROJECT / "assets" / "candidates" / "segment-001-storyboard-v4-clean.png"
PREVIEW = PROJECT / "assets" / "candidates" / "segment-001-storyboard-v4-clean-preview.jpg"
RECORD = PROJECT / "assets" / "candidates" / "segment-001-storyboard-cleanup-v4.json"
SIZE = (1728, 2048)
CELL = (576, 1024)
X_RANGES = [(4, 560), (565, 1118), (1122, 1723)]
Y_RANGES = [(4, 1022), (1026, 2047)]


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main() -> None:
    for path in (OUTPUT, PREVIEW, RECORD):
        if path.exists():
            raise FileExistsError(f"Refusing to overwrite existing evidence: {path}")
    if not SOURCE.is_file():
        raise FileNotFoundError(SOURCE)

    with Image.open(SOURCE) as source_image:
        source_image.load()
        if source_image.size != SIZE:
            raise ValueError(f"Unexpected source dimensions: {source_image.size}")
        repaired, label_repair = remove_bottom_left_label(source_image)
        sheet = Image.new("RGB", SIZE, "white")
        for row, (y0, y1) in enumerate(Y_RANGES):
            for column, (x0, x1) in enumerate(X_RANGES):
                panel = repaired.crop((x0, y0, x1, y1)).resize(CELL, Image.Resampling.LANCZOS)
                sheet.paste(panel, (column * CELL[0], row * CELL[1]))
        draw = ImageDraw.Draw(sheet)
        for x in (574, 575, 576, 577, 1150, 1151, 1152, 1153):
            draw.line((x, 0, x, SIZE[1] - 1), fill=(255, 255, 255), width=1)
        for y in (1022, 1023, 1024, 1025):
            draw.line((0, y, SIZE[0] - 1, y), fill=(255, 255, 255), width=1)
        sheet.save(OUTPUT, format="PNG", optimize=True)
        preview = sheet.copy()
        preview.thumbnail((1080, 1280), Image.Resampling.LANCZOS)
        preview.save(PREVIEW, format="JPEG", quality=88, optimize=True)

    with Image.open(OUTPUT) as verified:
        verified.verify()
    with Image.open(OUTPUT) as verified:
        if verified.size != SIZE:
            raise ValueError(f"Unexpected output dimensions: {verified.size}")
    if PREVIEW.stat().st_size >= 3 * 1024 * 1024:
        raise ValueError("Preview exceeds the 3 MB inspection limit")

    record = {
        "source": "assets/candidates/segment-001-storyboard-v1.png",
        "output": "assets/candidates/segment-001-storyboard-v4-clean.png",
        "preview": "assets/candidates/segment-001-storyboard-v4-clean-preview.jpg",
        "operation": "局部修复角标；按实测分隔线提取六个画面内部，分别归一到576×1024，再在固定边界重绘四像素白分隔线。不做生成重试。",
        "sourceSha256": sha256(SOURCE),
        "outputSha256": sha256(OUTPUT),
        "outputSize": list(SIZE),
        "cellSize": list(CELL),
        "sourceInteriorXRanges": [list(value) for value in X_RANGES],
        "sourceInteriorYRanges": [list(value) for value in Y_RANGES],
        "outputVerticalDividerX": [574, 577, 1150, 1153],
        "outputHorizontalDividerY": [1022, 1025],
        "labelRepair": label_repair,
        "generativeRetry": False,
    }
    RECORD.write_text(json.dumps(record, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(record, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
