#!/usr/bin/env python3
"""Render read-only visual QA sheets for a reconstructed depth-control video."""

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


CHECK_FRAMES = (0, 43, 60, 83, 110, 119, 127, 135, 140, 200, 249, 255, 264, 276, 288, 299)
FINAL_SEQUENCE = (243, 247, 249, 250, 251, 252, 255, 264, 276, 288, 299)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def read_frames(path: Path) -> list[np.ndarray]:
    capture = cv2.VideoCapture(str(path))
    if not capture.isOpened():
        raise RuntimeError(f"Cannot open video: {path}")
    result: list[np.ndarray] = []
    while True:
        ok, frame = capture.read()
        if not ok:
            break
        result.append(cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY))
    capture.release()
    if len(result) != 300 or result[0].shape != (1280, 720):
        raise RuntimeError(f"Unexpected decoded profile for {path}: frames={len(result)} shape={result[0].shape if result else None}")
    return result


def label(canvas: np.ndarray, text: str, x: int, y: int) -> None:
    cv2.putText(canvas, text, (x + 4, y + 18), cv2.FONT_HERSHEY_SIMPLEX, 0.43, (235, 235, 235), 1, cv2.LINE_AA)


def write_comparison_sheet(base: list[np.ndarray], rebuilt: list[np.ndarray], output: Path, rebuilt_label: str) -> dict[str, object]:
    columns = 2
    panel_w, panel_h, title_h = 144, 256, 24
    group_w = panel_w * 3
    group_h = panel_h + title_h
    rows = int(np.ceil(len(CHECK_FRAMES) / columns))
    sheet = np.zeros((rows * group_h, columns * group_w, 3), dtype=np.uint8)
    report: list[dict[str, object]] = []
    for index, frame_index in enumerate(CHECK_FRAMES):
        row, column = divmod(index, columns)
        x0, y0 = column * group_w, row * group_h
        base_panel = cv2.resize(base[frame_index], (panel_w, panel_h), interpolation=cv2.INTER_AREA)
        rebuilt_panel = cv2.resize(rebuilt[frame_index], (panel_w, panel_h), interpolation=cv2.INTER_AREA)
        diff = cv2.absdiff(base[frame_index], rebuilt[frame_index])
        diff_panel = cv2.applyColorMap(cv2.resize(diff, (panel_w, panel_h), interpolation=cv2.INTER_AREA), cv2.COLORMAP_TURBO)
        sheet[y0 : y0 + panel_h, x0 : x0 + panel_w] = cv2.cvtColor(base_panel, cv2.COLOR_GRAY2BGR)
        sheet[y0 : y0 + panel_h, x0 + panel_w : x0 + panel_w * 2] = cv2.cvtColor(rebuilt_panel, cv2.COLOR_GRAY2BGR)
        sheet[y0 : y0 + panel_h, x0 + panel_w * 2 : x0 + panel_w * 3] = diff_panel
        label(sheet, f"f{frame_index:03d} base / {rebuilt_label} / diff", x0, y0 + panel_h)
        report.append(
            {
                "frame": frame_index,
                "timeSeconds": round(frame_index / 30.0, 3),
                "differencePixelsAtLeast20": int(np.count_nonzero(diff >= 20)),
                "maximumDifference": int(diff.max()),
            }
        )
    if not cv2.imwrite(str(output), sheet):
        raise RuntimeError("Could not write base-v13 comparison sheet")
    return {"comparisonFrames": report}


def write_temporal_sheet(rebuilt: list[np.ndarray], output: Path) -> None:
    columns = 4
    panel_w, panel_h, title_h = 180, 320, 24
    rows = int(np.ceil(len(FINAL_SEQUENCE) / columns))
    sheet = np.zeros((rows * (panel_h + title_h), columns * panel_w, 3), dtype=np.uint8)
    for index, frame_index in enumerate(FINAL_SEQUENCE):
        row, column = divmod(index, columns)
        x0, y0 = column * panel_w, row * (panel_h + title_h)
        panel = cv2.resize(rebuilt[frame_index], (panel_w, panel_h), interpolation=cv2.INTER_AREA)
        sheet[y0 : y0 + panel_h, x0 : x0 + panel_w] = cv2.cvtColor(panel, cv2.COLOR_GRAY2BGR)
        label(sheet, f"f{frame_index:03d} {frame_index / 30.0:.3f}s", x0, y0 + panel_h)
    if not cv2.imwrite(str(output), sheet):
        raise RuntimeError("Could not write final-row temporal sheet")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-depth-video", required=True, type=Path)
    parser.add_argument("--rebuilt-depth-video", required=True, type=Path)
    parser.add_argument("--metadata", required=True, type=Path)
    parser.add_argument("--output-dir", required=True, type=Path)
    parser.add_argument("--rebuilt-label", required=True)
    args = parser.parse_args()
    if args.output_dir.exists():
        raise FileExistsError(f"Check directory already exists: {args.output_dir}")
    if not args.metadata.is_file():
        raise FileNotFoundError(args.metadata)
    base = read_frames(args.base_depth_video)
    rebuilt = read_frames(args.rebuilt_depth_video)
    args.output_dir.mkdir(parents=True, exist_ok=False)
    comparison = write_comparison_sheet(
        base,
        rebuilt,
        args.output_dir / f"base-versus-{args.rebuilt_label}-adaptive-contact-sheet.png",
        args.rebuilt_label,
    )
    write_temporal_sheet(rebuilt, args.output_dir / "final-row-temporal-continuity-sheet.png")
    metadata = json.loads(args.metadata.read_text(encoding="utf-8"))
    report = {
        "kind": "adaptive_depth_rebuild_visual_qa",
        "baseDepthSha256": sha256(args.base_depth_video),
        "rebuiltDepthSha256": sha256(args.rebuilt_depth_video),
        "replacementFrameCountFromComposer": metadata["replacementFrameCount"],
        "checks": comparison,
        "visualInspectionRequired": "Inspect the two PNG sheets for continuous package volume, hand/counter occlusion, and absence of old circular-product contours. This report does not call the rebuilt MP4 a colour video.",
    }
    (args.output_dir / "adaptive-depth-rebuild-qa.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"checks": str(args.output_dir), "sampledComparisonFrames": len(CHECK_FRAMES)}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
