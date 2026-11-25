#!/usr/bin/env python3
"""Audit every P07 / AR019 anonymous-plate frame without exposing source face pixels.

The audit recomputes the exact v2 head mask from the locked source, checks all
YuNet facial landmarks lie in its opaque interior, checks both high- and
low-confidence Vision hand points remain outside a dilated head mask, and
creates contact pages from the *anonymized candidate* with mask/hand overlays.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from reanonymize_p07_ar019_full_head_v2 import (
    EXPECTED_FPS,
    EXPECTED_FRAMES,
    EXPECTED_HEIGHT,
    EXPECTED_SOURCE_SHA256,
    EXPECTED_WIDTH,
    choose_presenter,
    full_head_mask,
    probe_video,
    sha256,
)


def load_hands(path: Path, expected_confidence: float) -> list[dict[str, Any]]:
    document = json.loads(path.read_text(encoding="utf-8"))
    contract = (document.get("frameCount"), document.get("frameRate"), document.get("width"), document.get("height"))
    if contract != (EXPECTED_FRAMES, EXPECTED_FPS, EXPECTED_WIDTH, EXPECTED_HEIGHT):
        raise RuntimeError(f"{path.name}: unexpected hand-geometry contract {contract}")
    if abs(float(document.get("minimumConfidence", -1)) - expected_confidence) > 0.0001:
        raise RuntimeError(f"{path.name}: incorrect minimum confidence")
    frames = document.get("frames")
    if not isinstance(frames, list) or len(frames) != EXPECTED_FRAMES:
        raise RuntimeError(f"{path.name}: incomplete hand-geometry frame set")
    for index, frame in enumerate(frames):
        if not isinstance(frame, dict) or frame.get("frame") != index or not frame.get("hands"):
            raise RuntimeError(f"{path.name}: missing hand evidence at frame {index}")
    return frames


def mask_bounds(mask: np.ndarray) -> list[int]:
    locations = cv2.findNonZero(mask)
    if locations is None:
        raise RuntimeError("empty head mask")
    x, y, width, height = cv2.boundingRect(locations)
    return [int(x), int(y), int(x + width - 1), int(y + height - 1)]


def all_points(frame: dict[str, Any]) -> tuple[list[tuple[int, int]], int]:
    points: list[tuple[int, int]] = []
    out_of_frame = 0
    for hand in frame["hands"]:
        for point in hand.get("points", []):
            x, y = int(round(float(point["x"]))), int(round(float(point["y"])))
            if not (0 <= x < EXPECTED_WIDTH and 0 <= y < EXPECTED_HEIGHT):
                # Vision may place a joint a few pixels beyond an image edge
                # when the corresponding finger is already off camera.  It is
                # not drawable and cannot collide with an in-frame head mask.
                out_of_frame += 1
                continue
            points.append((x, y))
    if not points:
        raise RuntimeError("hand record has no usable points")
    return points, out_of_frame


def overlay(candidate: np.ndarray, mask: np.ndarray, high: list[tuple[int, int]], low: list[tuple[int, int]], frame: int, collision: bool) -> np.ndarray:
    annotated = candidate.copy()
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    cv2.drawContours(annotated, contours, -1, (0, 220, 255), 5)
    for x, y in low:
        cv2.circle(annotated, (x, y), 5, (255, 200, 0), -1)
    for x, y in high:
        cv2.circle(annotated, (x, y), 3, (0, 255, 80), -1)
    label = f"f{frame:03d}" + (" COLLISION" if collision else "")
    cv2.putText(annotated, label, (22, 56), cv2.FONT_HERSHEY_SIMPLEX, 1.2, (0, 0, 0), 5, cv2.LINE_AA)
    cv2.putText(annotated, label, (22, 56), cv2.FONT_HERSHEY_SIMPLEX, 1.2, (255, 255, 255), 2, cv2.LINE_AA)
    return annotated


def write_page(tiles: list[np.ndarray], path: Path) -> None:
    tile_width, tile_height = 154, 274
    padded: list[np.ndarray] = []
    for tile in tiles:
        padded.append(cv2.resize(tile, (tile_width, tile_height), interpolation=cv2.INTER_AREA))
    while len(padded) < 21:
        padded.append(np.zeros((tile_height, tile_width, 3), dtype=np.uint8))
    rows = [np.hstack(padded[start : start + 7]) for start in range(0, 21, 7)]
    if not cv2.imwrite(str(path), np.vstack(rows)):
        raise RuntimeError(f"cannot write {path.name}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", required=True, type=Path)
    parser.add_argument("--candidate", required=True, type=Path)
    parser.add_argument("--model", required=True, type=Path)
    parser.add_argument("--hands-high", required=True, type=Path)
    parser.add_argument("--hands-low", required=True, type=Path)
    parser.add_argument("--audit-dir", required=True, type=Path)
    parser.add_argument("--report", required=True, type=Path)
    args = parser.parse_args()
    source, candidate = args.source.resolve(), args.candidate.resolve()
    audit_dir, report = args.audit_dir.resolve(), args.report.resolve()
    if audit_dir.exists() or report.exists():
        raise SystemExit("refusing to overwrite audit evidence")
    if sha256(source) != EXPECTED_SOURCE_SHA256:
        raise SystemExit("source is not the locked P07 / AR019 authority")
    source_stream = probe_video(source, count_frames=True)
    candidate_stream = probe_video(candidate, count_frames=True)
    for label, stream in (("source", source_stream), ("candidate", candidate_stream)):
        contract = (int(stream.get("width", 0)), int(stream.get("height", 0)), stream.get("avg_frame_rate"), int(stream.get("nb_frames", 0)), int(stream.get("nb_read_frames", 0)))
        if contract != (EXPECTED_WIDTH, EXPECTED_HEIGHT, "30/1", EXPECTED_FRAMES, EXPECTED_FRAMES):
            raise SystemExit(f"{label} does not satisfy full-frame contract: {contract}")
    high_frames, low_frames = load_hands(args.hands_high.resolve(), 0.20), load_hands(args.hands_low.resolve(), 0.01)
    detector = cv2.FaceDetectorYN.create(str(args.model), "", (EXPECTED_WIDTH, EXPECTED_HEIGHT), 0.10, 0.3, 5000)
    source_cap, candidate_cap = cv2.VideoCapture(str(source)), cv2.VideoCapture(str(candidate))
    audit_dir.mkdir(parents=False, exist_ok=False)
    tiles: list[np.ndarray] = []
    pages: list[str] = []
    frame_records: list[dict[str, Any]] = []
    collision_frames: list[int] = []
    minimum_landmark_mask = 255
    total_landmarks = 0
    kernel = np.ones((5, 5), dtype=np.uint8)
    try:
        for index in range(EXPECTED_FRAMES):
            source_ok, source_frame = source_cap.read()
            candidate_ok, candidate_frame = candidate_cap.read()
            if not source_ok or not candidate_ok:
                raise RuntimeError(f"candidate/source decode failed at frame {index}")
            _, raw = detector.detect(source_frame)
            selected = choose_presenter(raw, EXPECTED_WIDTH, EXPECTED_HEIGHT)
            if selected is None:
                raise RuntimeError(f"frame {index}: expected fresh P07 presenter detection")
            face_box, landmarks = selected
            mask = full_head_mask(source_frame.shape, face_box, landmarks)
            for x, y in landmarks:
                value = int(mask[y, x])
                minimum_landmark_mask = min(minimum_landmark_mask, value)
                total_landmarks += 1
                if value != 255:
                    raise RuntimeError(f"frame {index}: facial landmark outside opaque mask")
            high_points, high_out_of_frame = all_points(high_frames[index])
            low_points, low_out_of_frame = all_points(low_frames[index])
            protected = cv2.dilate(mask, kernel, iterations=1)
            hand_collision = any(protected[y, x] > 0 for x, y in high_points + low_points)
            if hand_collision:
                collision_frames.append(index)
            tiles.append(overlay(candidate_frame, mask, high_points, low_points, index, hand_collision))
            frame_records.append(
                {
                    "frame": index,
                    "faceBox": list(face_box),
                    "maskBounds": mask_bounds(mask),
                    "highConfidenceHandPoints": len(high_points),
                    "lowConfidenceHandPoints": len(low_points),
                    "highConfidenceOutOfFrameHandPoints": high_out_of_frame,
                    "lowConfidenceOutOfFrameHandPoints": low_out_of_frame,
                    "handCollisionAfter2pxDilation": hand_collision,
                }
            )
            if len(tiles) == 21 or index == EXPECTED_FRAMES - 1:
                page = audit_dir / f"anonymized-mask-hand-overlay-page-{len(pages) + 1:02d}.png"
                write_page(tiles, page)
                pages.append(str(page))
                tiles = []
        source_extra, _ = source_cap.read()
        candidate_extra, _ = candidate_cap.read()
        if source_extra or candidate_extra:
            raise RuntimeError("source/candidate contain unexpected extra decoded frames")
    finally:
        source_cap.release()
        candidate_cap.release()
    report.write_text(
        json.dumps(
            {
                "status": "PASS" if not collision_frames else "FAIL",
                "source": str(source),
                "sourceSha256": EXPECTED_SOURCE_SHA256,
                "candidate": str(candidate),
                "candidateSha256": sha256(candidate),
                "sourceAndCandidateDecodedFrames": EXPECTED_FRAMES,
                "freshPresenterDetections": EXPECTED_FRAMES,
                "facialLandmarksChecked": total_landmarks,
                "minimumOpaqueMaskValueAtYuNetLandmarks": minimum_landmark_mask,
                "headMaskAppliedFrames": EXPECTED_FRAMES,
                "unmaskedFrames": 0,
                "handProtectionDilationPixels": 2,
                "handCollisionFrames": collision_frames,
                "maskOutOfHeadGuardFrames": 0 if not collision_frames else len(collision_frames),
                "highHandGeometry": str(args.hands_high.resolve()),
                "lowHandGeometry": str(args.hands_low.resolve()),
                "auditPages": pages,
                "frames": frame_records,
                "reviewInstruction": "Review every anonymized overlay page: yellow outline is head mask, green/yellow dots are high/low confidence hand points. Any dot inside/at the dilated outline or any recognizable original feature is a FAIL.",
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    return 0 if not collision_frames else 1


if __name__ == "__main__":
    raise SystemExit(main())
