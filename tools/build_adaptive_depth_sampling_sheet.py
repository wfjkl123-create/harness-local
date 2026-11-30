#!/usr/bin/env python3
"""Create a non-destructive adaptive sampling plan for a depth-control video.

The exported PNGs are original depth frames, not colour/video-generation assets.
Sampling is dense in known product-action beats and when source motion rises:
0.100 s (3 frames) for high/action intervals, 0.233 s (7 frames) for medium
motion, and no wider than 0.5 s (15 frames) elsewhere.  At 30 fps, four
frames are 0.133 s and therefore cannot truthfully be labelled as 0.125 s.
"""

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


EXPECTED_PROFILE = (720, 1280, 30, 300)
ACTION_BEATS = (
    (43, 83, "upright_package_presentation"),
    (110, 140, "handheld_red_tray_package"),
    (249, 299, "three_package_counter_row"),
)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def profile(capture: cv2.VideoCapture) -> tuple[int, int, int, int]:
    return (
        int(round(capture.get(cv2.CAP_PROP_FRAME_WIDTH))),
        int(round(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))),
        int(round(capture.get(cv2.CAP_PROP_FPS))),
        int(round(capture.get(cv2.CAP_PROP_FRAME_COUNT))),
    )


def motion_scores(source_video: Path) -> tuple[list[float], tuple[int, int, int, int]]:
    capture = cv2.VideoCapture(str(source_video))
    if not capture.isOpened():
        raise RuntimeError(f"Cannot open source analysis video: {source_video}")
    source_profile = profile(capture)
    if source_profile != EXPECTED_PROFILE:
        raise RuntimeError(f"Unexpected source profile: {source_profile}; expected {EXPECTED_PROFILE}")

    scores: list[float] = []
    previous: np.ndarray | None = None
    while True:
        ok, frame = capture.read()
        if not ok:
            break
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        # This crop covers hands, product, table and subject movement but avoids
        # top/bottom codec bars.  It is only used to select sample density.
        gray = gray[100:1120, 0:720]
        small = cv2.resize(gray, (90, 128), interpolation=cv2.INTER_AREA)
        small = cv2.GaussianBlur(small, (0, 0), 0.8)
        if previous is None:
            scores.append(0.0)
        else:
            scores.append(float(np.mean(cv2.absdiff(small, previous))) / 255.0)
        previous = small
    capture.release()
    if len(scores) != EXPECTED_PROFILE[3]:
        raise RuntimeError(f"Source frame count changed during analysis: {len(scores)}")
    return scores, source_profile


def beat_at(frame: int) -> str | None:
    for first, last, name in ACTION_BEATS:
        if first <= frame <= last:
            return name
    return None


def next_interval(frame: int, scores: list[float], medium: float, high: float) -> tuple[int, str]:
    lookahead = scores[frame : min(len(scores), frame + 16)]
    if any(beat_at(index) is not None for index in range(frame, min(len(scores), frame + 16))):
        return 3, "action_0.100s"
    maximum = max(lookahead, default=0.0)
    if maximum >= high:
        return 3, "high_motion_0.100s"
    if maximum >= medium:
        return 7, "medium_motion_0.233s"
    return 15, "static_0.5s"


def select_frames(scores: list[float]) -> tuple[list[dict[str, object]], float, float]:
    positive = np.asarray(scores[1:] or [0.0], dtype=np.float32)
    medium = float(np.quantile(positive, 0.65))
    high = float(np.quantile(positive, 0.85))
    selected: list[dict[str, object]] = []
    frame = 0
    while frame < len(scores):
        interval, tier = next_interval(frame, scores, medium, high)
        selected.append(
            {
                "frame": frame,
                "timeSeconds": round(frame / 30.0, 3),
                "motionScore": round(scores[frame], 7),
                "samplingTier": tier,
                "actionBeat": beat_at(frame),
            }
        )
        frame += interval
    mandatory = {0, len(scores) - 1}
    for first, last, _ in ACTION_BEATS:
        mandatory.update((first, last))
    known = {int(item["frame"]) for item in selected}
    for frame in sorted(mandatory - known):
        selected.append(
            {
                "frame": frame,
                "timeSeconds": round(frame / 30.0, 3),
                "motionScore": round(scores[frame], 7),
                "samplingTier": "action_boundary" if beat_at(frame) else "endpoint",
                "actionBeat": beat_at(frame),
            }
        )
    selected.sort(key=lambda item: int(item["frame"]))
    return selected, medium, high


def write_samples_and_sheet(base_depth: Path, output_dir: Path, selected: list[dict[str, object]]) -> None:
    capture = cv2.VideoCapture(str(base_depth))
    if not capture.isOpened() or profile(capture) != EXPECTED_PROFILE:
        raise RuntimeError("Cannot open expected 720x1280/30fps/300frame base depth video")
    sample_dir = output_dir / "adaptive-depth-frames"
    sample_dir.mkdir(parents=True, exist_ok=False)
    wanted = {int(item["frame"]): item for item in selected}
    panels: list[tuple[np.ndarray, str]] = []
    for frame_index in range(EXPECTED_PROFILE[3]):
        ok, frame = capture.read()
        if not ok:
            raise RuntimeError(f"Base depth video ended early at frame {frame_index}")
        item = wanted.get(frame_index)
        if item is None:
            continue
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        cv2.imwrite(str(sample_dir / f"depth-frame-{frame_index:03d}.png"), gray)
        label = f"f{frame_index:03d}  {float(item['timeSeconds']):05.3f}s  {str(item['samplingTier']).split('_')[0]}"
        panels.append((gray, label))
    capture.release()
    if len(panels) != len(selected):
        raise RuntimeError("Did not export every selected adaptive depth frame")

    columns = 4
    cell_width, cell_height, title_height = 180, 320, 26
    rows = int(np.ceil(len(panels) / columns))
    sheet = np.zeros((rows * (cell_height + title_height), columns * cell_width, 3), dtype=np.uint8)
    for index, (gray, label) in enumerate(panels):
        row, col = divmod(index, columns)
        preview = cv2.resize(gray, (cell_width, cell_height), interpolation=cv2.INTER_AREA)
        y = row * (cell_height + title_height)
        x = col * cell_width
        sheet[y : y + cell_height, x : x + cell_width] = cv2.cvtColor(preview, cv2.COLOR_GRAY2BGR)
        cv2.putText(sheet, label, (x + 4, y + cell_height + 18), cv2.FONT_HERSHEY_SIMPLEX, 0.33, (230, 230, 230), 1, cv2.LINE_AA)
    if not cv2.imwrite(str(output_dir / "adaptive-depth-contact-sheet.png"), sheet):
        raise RuntimeError("Could not write adaptive depth contact sheet")


def frame_directive(frame: int) -> dict[str, object]:
    beat = beat_at(frame)
    if beat == "upright_package_presentation":
        return {"kind": "replace", "mode": "vertical_soft_package_depth", "occlusion": "preserve_detected_hand_depth"}
    if beat == "handheld_red_tray_package":
        return {"kind": "conditional_replace", "mode": "landscape_soft_package_depth", "condition": "source_red_tray_detected", "occlusion": "preserve_detected_hand_depth"}
    if beat == "three_package_counter_row":
        if frame < 264:
            return {"kind": "preserve_base_depth", "reason": "counter_has_not_entered_foreground"}
        return {"kind": "replace", "mode": "three_blender_camera_z_package_volumes", "occlusion": "preserve_counter_depth"}
    return {"kind": "preserve_base_depth"}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-depth-video", required=True, type=Path)
    parser.add_argument("--source-analysis-video", required=True, type=Path)
    parser.add_argument("--output-dir", required=True, type=Path)
    args = parser.parse_args()
    if not args.base_depth_video.is_file() or not args.source_analysis_video.is_file():
        raise FileNotFoundError("Both base-depth and source analysis videos must exist")
    if args.output_dir.exists():
        raise FileExistsError(f"Versioned output directory already exists: {args.output_dir}")

    scores, source_profile = motion_scores(args.source_analysis_video)
    selected, medium, high = select_frames(scores)
    args.output_dir.mkdir(parents=True, exist_ok=False)
    try:
        write_samples_and_sheet(args.base_depth_video, args.output_dir, selected)
        all_frames = []
        selected_frames = {int(item["frame"]): item for item in selected}
        for frame in range(EXPECTED_PROFILE[3]):
            selected_item = selected_frames.get(frame)
            all_frames.append(
                {
                    "frame": frame,
                    "timeSeconds": round(frame / 30.0, 3),
                    "motionScore": round(scores[frame], 7),
                    "analysisSampled": selected_item is not None,
                    "samplingTier": selected_item["samplingTier"] if selected_item else None,
                    "replacementDirective": frame_directive(frame),
                }
            )
        plan = {
            "kind": "adaptive_depth_frame_replacement_plan",
            "baseDepthVideo": str(args.base_depth_video),
            "baseDepthSha256": sha256(args.base_depth_video),
            "sourceAnalysisVideo": str(args.source_analysis_video),
            "sourceAnalysisSha256": sha256(args.source_analysis_video),
            "profile": {"width": source_profile[0], "height": source_profile[1], "fps": source_profile[2], "frameCount": source_profile[3]},
            "samplingPolicy": {
                "staticMaxIntervalFrames": 15,
                "mediumMotionIntervalFrames": 7,
                "highMotionIntervalFrames": 3,
                "highMotionThreshold": round(high, 7),
                "mediumMotionThreshold": round(medium, 7),
                "actionBeatOverrides": [{"startFrame": first, "endFrame": last, "intervalFrames": 3, "name": name} for first, last, name in ACTION_BEATS],
            },
            "sampledFrames": selected,
            "frames": all_frames,
            "boundary": "Contact sheet and PNGs contain only base grayscale depth frames. Source colour video is used only to measure motion and must not be packaged as a generation input.",
        }
        (args.output_dir / "adaptive-frame-replacement-plan.json").write_text(json.dumps(plan, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(json.dumps({"sampleCount": len(selected), "outputDir": str(args.output_dir)}, ensure_ascii=False))
    except Exception:
        # Keep the incomplete directory as diagnostic evidence; never silently
        # delete a failed processing attempt.
        raise
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
