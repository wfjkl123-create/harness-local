#!/usr/bin/env python3
"""Remove only the S01 storyboard label; preserve original grid geometry."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

from PIL import Image

from repair_segment_001_storyboard_grid_v2 import remove_bottom_left_label


PROJECT = Path(__file__).resolve().parents[1] / "projects" / "black-shapewear-car-001"
SOURCE = PROJECT / "assets" / "candidates" / "segment-001-storyboard-v1.png"
OUTPUT = PROJECT / "assets" / "candidates" / "segment-001-storyboard-v3-clean.png"
PREVIEW = PROJECT / "assets" / "candidates" / "segment-001-storyboard-v3-clean-preview.jpg"
RECORD = PROJECT / "assets" / "candidates" / "segment-001-storyboard-cleanup-v3.json"
EXPECTED_SIZE = (1728, 2048)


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
        if source_image.size != EXPECTED_SIZE:
            raise ValueError(f"Unexpected source dimensions: {source_image.size}")
        cleaned, label_repair = remove_bottom_left_label(source_image)
        if cleaned.size != EXPECTED_SIZE:
            raise ValueError("Local label repair changed image geometry")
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
        "output": "assets/candidates/segment-001-storyboard-v3-clean.png",
        "preview": "assets/candidates/segment-001-storyboard-v3-clean-preview.jpg",
        "operation": "仅局部修复左下角AI生成标识；完整保留原图1728×2048及六格几何，不裁切、不缩放、不做生成重试。",
        "sourceSha256": sha256(SOURCE),
        "outputSha256": sha256(OUTPUT),
        "outputSize": list(EXPECTED_SIZE),
        "gridGeometryChanged": False,
        "labelRepair": label_repair,
        "generativeRetry": False,
    }
    RECORD.write_text(json.dumps(record, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(record, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
