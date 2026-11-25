#!/usr/bin/env python3
"""Render a P06 AR019 motion-control plate with a generic opaque face shield.

This is a privacy and non-head-preservation control, not a face-swap output.
The original source is used only to retain body, hand, bra/product, microphone,
subtitles, room and camera motion.  Every detected source facial landmark,
including eyebrows, eyes, nose, lips and contour, is covered by a single
opaque neutral colour before encoding.

The rendered shield is one fixed asymmetric template in source-pixel units. It
is translated only by the arithmetic centroid of the detected face contour.
It is never scaled, rotated, or reshaped from the source face.  Vision contour
geometry is used only for translation; full-landmark geometry is used a second
time only to prove coverage. No original face pixels, landmarks, or contour
shape are copied to the output.

The renderer fails before encoding if the generic shield touches any detected
hand bounding box or hand point.  Two independent Vision hand reports are
required: >=0.20 confidence is the main collision gate, while >=0.01 is a
conservative low-confidence gate.  A low-confidence observation with no
points is recorded for explicit visual review, never silently ignored.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
from fractions import Fraction
from pathlib import Path
from typing import Any, Iterable

import cv2
import numpy as np


SOURCE_BASENAME = "P06S01-AR019-raw-original-audio.mp4"
SOURCE_SHA256 = "711bd05498ab375e63126a1511e9edd7fcc1d62af9be85fc12ea0034afc4e250"
EXPECTED_WIDTH = 1080
EXPECTED_HEIGHT = 1920
EXPECTED_FPS = 30
EXPECTED_FRAMES = 146
NEUTRAL_BGR = (81, 75, 59)
HAND_PROTECTION_DILATION_PIXELS = 3

# (vertical offset from the contour-centroid, fixed left half-width,
# fixed right half-width).  This is one generic, source-independent template.
# The asymmetry is constant across every frame; it is not a copy of the source
# head profile. The wide fixed upper portion covers eyebrow/eye/nose/lip
# landmarks; the lower edge narrows before the hand/product approach.
GENERIC_SHIELD_PROFILE: tuple[tuple[int, int, int], ...] = (
    (-440, 180, 180),
    (-410, 230, 220),
    (-380, 270, 240),
    (-350, 300, 250),
    (-320, 330, 260),
    (-290, 350, 270),
    (-260, 360, 280),
    (-230, 360, 275),
    (-200, 370, 270),
    (-180, 370, 260),
    (-150, 340, 255),
    (-120, 350, 260),
    (-90, 330, 270),
    (-60, 320, 255),
    (-30, 310, 255),
    (0, 280, 240),
    (30, 280, 240),
    (60, 240, 230),
    (90, 240, 210),
    (120, 200, 200),
    (150, 175, 170),
    (180, 165, 170),
    (200, 125, 85),
    (220, 100, 72),
    (240, 95, 65),
)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def require_absent(label: str, paths: Iterable[Path]) -> None:
    for path in paths:
        if path.exists():
            raise RuntimeError(f"refusing to overwrite existing {label}: {path}")


def clamp(value: int, upper: int) -> int:
    return min(upper - 1, max(0, value))


def validate_source(source: Path) -> None:
    if source.name != SOURCE_BASENAME:
        raise RuntimeError(f"wrong source basename: {source.name}")
    if sha256(source) != SOURCE_SHA256:
        raise RuntimeError("source SHA-256 does not match locked P06 AR019 authority")
    capture = cv2.VideoCapture(str(source))
    try:
        contract = (
            int(capture.get(cv2.CAP_PROP_FRAME_WIDTH)),
            int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT)),
            round(capture.get(cv2.CAP_PROP_FPS)),
            int(capture.get(cv2.CAP_PROP_FRAME_COUNT)),
        )
    finally:
        capture.release()
    expected = (EXPECTED_WIDTH, EXPECTED_HEIGHT, EXPECTED_FPS, EXPECTED_FRAMES)
    if contract != expected:
        raise RuntimeError(f"unexpected raw source contract: {contract}, expected {expected}")


def load_json(path: Path, label: str) -> dict[str, Any]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise RuntimeError(f"cannot read {label}: {error}") from error
    if not isinstance(data, dict):
        raise RuntimeError(f"{label} must be a JSON object")
    return data


FULL_LANDMARK_REGIONS = (
    "allPoints",
    "faceContour",
    "leftEyebrow",
    "rightEyebrow",
    "leftEye",
    "rightEye",
    "nose",
    "noseCrest",
    "medianLine",
    "outerLips",
    "innerLips",
    "leftPupil",
    "rightPupil",
)


def validate_geometry_document(document: dict[str, Any]) -> list[dict[str, Any]]:
    contract = (
        document.get("frameCount"),
        document.get("width"),
        document.get("height"),
        document.get("frameRate"),
    )
    expected = (EXPECTED_FRAMES, EXPECTED_WIDTH, EXPECTED_HEIGHT, EXPECTED_FPS)
    if contract != expected:
        raise RuntimeError(f"unexpected face-geometry contract: {contract}, expected {expected}")
    declared_regions = document.get("requiredRegions")
    if not isinstance(declared_regions, list) or tuple(declared_regions) != FULL_LANDMARK_REGIONS:
        raise RuntimeError("face geometry must declare the complete fixed Vision landmark region set")
    frames = document.get("frames")
    if not isinstance(frames, list) or len(frames) != EXPECTED_FRAMES:
        raise RuntimeError("face geometry does not contain exactly 146 frames")
    for index, record in enumerate(frames):
        if not isinstance(record, dict) or record.get("frame") != index:
            raise RuntimeError(f"face geometry frame ordering is invalid at {index}")
        faces = record.get("faces")
        if not isinstance(faces, list) or len(faces) != 1:
            raise RuntimeError(f"frame {index}: expected exactly one Vision face")
        regions = faces[0].get("landmarkRegions") if isinstance(faces[0], dict) else None
        if not isinstance(regions, dict):
            raise RuntimeError(f"frame {index}: missing full facial-landmark regions")
        for region_name in FULL_LANDMARK_REGIONS:
            points = regions.get(region_name)
            if not isinstance(points, list) or not points:
                raise RuntimeError(f"frame {index}: missing {region_name} points")
            for point in points:
                if not isinstance(point, dict) or not isinstance(point.get("x"), (int, float)) or not isinstance(point.get("y"), (int, float)):
                    raise RuntimeError(f"frame {index}: invalid {region_name} point")
    return frames


def validate_hand_document(document: dict[str, Any], expected_minimum: float, label: str) -> list[dict[str, Any]]:
    contract = (
        document.get("frameCount"),
        document.get("width"),
        document.get("height"),
        document.get("frameRate"),
    )
    expected = (EXPECTED_FRAMES, EXPECTED_WIDTH, EXPECTED_HEIGHT, EXPECTED_FPS)
    if contract != expected:
        raise RuntimeError(f"unexpected {label} hand-geometry contract: {contract}, expected {expected}")
    actual_minimum = document.get("minimumConfidence")
    if not isinstance(actual_minimum, (int, float)) or abs(float(actual_minimum) - expected_minimum) > 0.0001:
        raise RuntimeError(f"{label} hand geometry confidence is {actual_minimum}, expected {expected_minimum}")
    frames = document.get("frames")
    if not isinstance(frames, list) or len(frames) != EXPECTED_FRAMES:
        raise RuntimeError(f"{label} hand geometry does not contain exactly 146 frames")
    for index, record in enumerate(frames):
        if not isinstance(record, dict) or record.get("frame") != index:
            raise RuntimeError(f"{label} hand geometry frame ordering is invalid at {index}")
        hands = record.get("hands")
        if not isinstance(hands, list) or not hands:
            raise RuntimeError(f"frame {index}: {label} Vision reported no hands; fail closed")
        for hand in hands:
            if not isinstance(hand, dict) or not isinstance(hand.get("points"), list):
                raise RuntimeError(f"frame {index}: invalid {label} hand record")
    return frames


def contour_centroid(contour: list[dict[str, Any]]) -> tuple[int, int]:
    # Translation only: no source-derived width, height, rotation, or silhouette
    # reaches the output mask.
    return (
        int(round(sum(float(point["x"]) for point in contour) / len(contour))),
        int(round(sum(float(point["y"]) for point in contour) / len(contour))),
    )


def generic_mask(contour: list[dict[str, Any]]) -> tuple[np.ndarray, np.ndarray, tuple[int, int]]:
    center_x, center_y = contour_centroid(contour)
    left = np.asarray(
        [[center_x - left_width, center_y + vertical] for vertical, left_width, _ in GENERIC_SHIELD_PROFILE],
        dtype=np.int32,
    )
    right = np.asarray(
        [[center_x + right_width, center_y + vertical] for vertical, _, right_width in reversed(GENERIC_SHIELD_PROFILE)],
        dtype=np.int32,
    )
    polygon = np.vstack((left, right))
    mask = np.zeros((EXPECTED_HEIGHT, EXPECTED_WIDTH), dtype=np.uint8)
    cv2.fillPoly(mask, [polygon], 255)
    return mask, polygon, (center_x, center_y)


def assert_full_face_coverage(mask: np.ndarray, regions: dict[str, Any], frame_index: int) -> tuple[float, int]:
    failures: list[tuple[str, int, int]] = []
    checked_point_count = 0
    distances: list[float] = []
    distance = cv2.distanceTransform(mask, cv2.DIST_L2, 3)
    for region_name in FULL_LANDMARK_REGIONS:
        points = regions[region_name]
        for point in points:
            checked_point_count += 1
            x = clamp(int(round(float(point["x"]))), EXPECTED_WIDTH)
            y = clamp(int(round(float(point["y"]))), EXPECTED_HEIGHT)
            if mask[y, x] != 255:
                failures.append((region_name, x, y))
            else:
                distances.append(float(distance[y, x]))
    if failures:
        raise RuntimeError(f"frame {frame_index}: generic shield leaks full facial-landmark points: {failures[:4]}")
    return min(distances), checked_point_count


def mask_intersects_bbox(mask: np.ndarray, bbox: list[Any]) -> bool:
    if len(bbox) != 4 or not all(isinstance(value, (int, float)) for value in bbox):
        raise RuntimeError("invalid hand bbox")
    x1, y1, x2, y2 = (int(round(float(value))) for value in bbox)
    x1, x2 = max(0, x1), min(EXPECTED_WIDTH - 1, x2)
    y1, y2 = max(0, y1), min(EXPECTED_HEIGHT - 1, y2)
    return x1 <= x2 and y1 <= y2 and bool(np.any(mask[y1:y2 + 1, x1:x2 + 1]))


def check_hand_collisions(mask: np.ndarray, hands: list[dict[str, Any]], frame_index: int, label: str) -> tuple[int, list[int]]:
    hand_count = 0
    empty_observations: list[int] = []
    for hand_index, hand in enumerate(hands):
        points = hand["points"]
        if not points:
            empty_observations.append(hand_index)
            continue
        hand_count += 1
        bbox = hand.get("bbox")
        if isinstance(bbox, list) and mask_intersects_bbox(mask, bbox):
            raise RuntimeError(f"frame {frame_index}: generic shield intersects {label} hand bbox {hand_index}")
        for point in points:
            if not isinstance(point, dict) or not isinstance(point.get("x"), (int, float)) or not isinstance(point.get("y"), (int, float)):
                raise RuntimeError(f"frame {frame_index}: invalid {label} hand point")
            x = clamp(int(round(float(point["x"]))), EXPECTED_WIDTH)
            y = clamp(int(round(float(point["y"]))), EXPECTED_HEIGHT)
            if mask[y, x] != 0:
                raise RuntimeError(f"frame {frame_index}: generic shield intersects {label} hand point {hand_index}")
    if hand_count == 0:
        raise RuntimeError(f"frame {frame_index}: {label} contains no usable hand points; fail closed")
    return hand_count, empty_observations


def tile_with_audit_overlay(frame: np.ndarray, mask: np.ndarray, polygon: np.ndarray, frame_index: int, hands: list[dict[str, Any]]) -> np.ndarray:
    preview = frame.copy()
    preview[mask == 255] = NEUTRAL_BGR
    cv2.polylines(preview, [polygon], True, (0, 255, 255), 4, cv2.LINE_AA)
    for hand in hands:
        bbox = hand.get("bbox")
        if isinstance(bbox, list) and len(bbox) == 4:
            x1, y1, x2, y2 = (int(round(float(value))) for value in bbox)
            cv2.rectangle(preview, (max(0, x1), max(0, y1)), (min(EXPECTED_WIDTH - 1, x2), min(EXPECTED_HEIGHT - 1, y2)), (0, 0, 255), 3, cv2.LINE_AA)
    thumbnail = cv2.resize(preview, (270, 480), interpolation=cv2.INTER_AREA)
    cv2.putText(thumbnail, f"f{frame_index:03d}", (8, 29), cv2.FONT_HERSHEY_SIMPLEX, 0.78, (255, 255, 255), 2, cv2.LINE_AA)
    return thumbnail


def write_page(tiles: list[np.ndarray], path: Path) -> None:
    blank = np.zeros_like(tiles[0])
    padded = tiles + [blank] * (16 - len(tiles))
    rows = [np.hstack(padded[row * 4:(row + 1) * 4]) for row in range(4)]
    if not cv2.imwrite(str(path), np.vstack(rows)):
        raise RuntimeError(f"cannot write audit page: {path}")


def frame_contract(output: Path) -> dict[str, Any]:
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(output)],
        check=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    data = json.loads(probe.stdout)
    streams = data.get("streams", [])
    video_streams = [stream for stream in streams if stream.get("codec_type") == "video"]
    audio_streams = [stream for stream in streams if stream.get("codec_type") == "audio"]
    if len(video_streams) != 1 or audio_streams:
        raise RuntimeError("output must contain exactly one video stream and no audio stream")
    stream = video_streams[0]
    width, height = int(stream.get("width", 0)), int(stream.get("height", 0))
    frame_rate = Fraction(str(stream.get("avg_frame_rate", "0/1")))
    frame_count = int(stream.get("nb_frames", 0))
    if (width, height, frame_rate, frame_count) != (EXPECTED_WIDTH, EXPECTED_HEIGHT, Fraction(EXPECTED_FPS, 1), EXPECTED_FRAMES):
        raise RuntimeError(f"unexpected encoded contract: {(width, height, frame_rate, frame_count)}")
    return {
        "width": width,
        "height": height,
        "fps": str(frame_rate),
        "frameCount": frame_count,
        "durationSeconds": float(data.get("format", {}).get("duration", 0.0)),
        "audioStreamCount": len(audio_streams),
        "sha256": sha256(output),
    }


def render(
    source: Path,
    face_frames: list[dict[str, Any]],
    hand_frames_high: list[dict[str, Any]],
    hand_frames_low: list[dict[str, Any]],
    output: Path,
    first_frame: Path,
    audit_dir: Path,
) -> dict[str, Any]:
    command = [
        "ffmpeg", "-n", "-hide_banner", "-loglevel", "error",
        "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{EXPECTED_WIDTH}x{EXPECTED_HEIGHT}",
        "-r", str(EXPECTED_FPS), "-i", "pipe:0",
        "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", str(EXPECTED_FPS),
        "-movflags", "+faststart", str(output),
    ]
    process = subprocess.Popen(command, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    capture = cv2.VideoCapture(str(source))
    audit_dir.mkdir(parents=False, exist_ok=False)
    pages: list[str] = []
    manual_review_frames: list[int] = []
    current_tiles: list[np.ndarray] = []
    min_full_face_interior = float("inf")
    full_landmark_point_count = 0
    hand_count_high = 0
    hand_count_low = 0
    preencode_outside_equal = True
    try:
        for frame_index in range(EXPECTED_FRAMES):
            ok, frame = capture.read()
            if not ok:
                raise RuntimeError(f"source decode ended at frame {frame_index}")
            if frame.shape != (EXPECTED_HEIGHT, EXPECTED_WIDTH, 3):
                raise RuntimeError(f"frame {frame_index}: unexpected decoded shape {frame.shape}")
            regions = face_frames[frame_index]["faces"][0]["landmarkRegions"]
            contour = regions["faceContour"]
            mask, polygon, _ = generic_mask(contour)
            min_interior, points_checked = assert_full_face_coverage(mask, regions, frame_index)
            min_full_face_interior = min(min_full_face_interior, min_interior)
            full_landmark_point_count += points_checked
            dilation_kernel = np.ones(
                (HAND_PROTECTION_DILATION_PIXELS * 2 + 1, HAND_PROTECTION_DILATION_PIXELS * 2 + 1),
                dtype=np.uint8,
            )
            hand_protection_mask = cv2.dilate(mask, dilation_kernel, iterations=1)
            count_high, empty_high = check_hand_collisions(hand_protection_mask, hand_frames_high[frame_index]["hands"], frame_index, "high-confidence (3px dilated shield)")
            count_low, empty_low = check_hand_collisions(hand_protection_mask, hand_frames_low[frame_index]["hands"], frame_index, "low-confidence (3px dilated shield)")
            hand_count_high += count_high
            hand_count_low += count_low
            if empty_high or empty_low:
                manual_review_frames.append(frame_index)
            rendered = frame.copy()
            rendered[mask == 255] = NEUTRAL_BGR
            if not np.array_equal(rendered[mask == 0], frame[mask == 0]):
                preencode_outside_equal = False
                raise RuntimeError(f"frame {frame_index}: source changed outside generic shield")
            if frame_index == 0 and not cv2.imwrite(str(first_frame), rendered):
                raise RuntimeError(f"cannot write first frame: {first_frame}")
            current_tiles.append(tile_with_audit_overlay(frame, mask, polygon, frame_index, hand_frames_high[frame_index]["hands"]))
            if len(current_tiles) == 16 or frame_index == EXPECTED_FRAMES - 1:
                page = audit_dir / f"all-frames-shield-overlay-page-{len(pages) + 1:02d}.png"
                write_page(current_tiles, page)
                pages.append(str(page))
                current_tiles = []
            if process.stdin is None:
                raise RuntimeError("ffmpeg raw-video stdin is unavailable")
            process.stdin.write(rendered.tobytes())
    except Exception:
        if process.stdin:
            process.stdin.close()
        process.wait()
        raise
    finally:
        capture.release()
    assert process.stdin is not None
    process.stdin.close()
    stderr = process.stderr.read().decode("utf-8", errors="replace") if process.stderr else ""
    if process.wait() != 0:
        raise RuntimeError(f"ffmpeg encode failed: {stderr[-2000:]}")
    manual_paths: list[str] = []
    for frame_index in manual_review_frames:
        capture = cv2.VideoCapture(str(source))
        capture.set(cv2.CAP_PROP_POS_FRAMES, frame_index)
        ok, frame = capture.read()
        capture.release()
        if not ok:
            raise RuntimeError(f"cannot decode manual-review frame {frame_index}")
        contour = face_frames[frame_index]["faces"][0]["landmarkRegions"]["faceContour"]
        mask, polygon, _ = generic_mask(contour)
        review = tile_with_audit_overlay(frame, mask, polygon, frame_index, hand_frames_high[frame_index]["hands"])
        path = audit_dir / f"manual-low-confidence-hand-review-f{frame_index:03d}.png"
        if not cv2.imwrite(str(path), review):
            raise RuntimeError(f"cannot write manual review frame: {path}")
        manual_paths.append(str(path))
    return {
        "preEncodeOutsideShieldByteEqual": preencode_outside_equal,
        "all146FullFacialLandmarkSetsCovered": True,
        "fullFacialLandmarkPointsChecked": full_landmark_point_count,
        "minimumFullFacialLandmarkInteriorPixels": min_full_face_interior,
        "handProtectionDilationPixels": HAND_PROTECTION_DILATION_PIXELS,
        "allDetectedHandBBoxesAndPointsClearAfterDilation": True,
        "highConfidenceHandObservations": hand_count_high,
        "lowConfidenceHandObservations": hand_count_low,
        "manualLowConfidenceHandReviewFrames": manual_review_frames,
        "auditPages": pages,
        "manualReviewImages": manual_paths,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--face-geometry", type=Path, required=True)
    parser.add_argument("--hand-geometry-high", type=Path, required=True)
    parser.add_argument("--hand-geometry-low", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--first-frame", type=Path, required=True)
    parser.add_argument("--stats", type=Path, required=True)
    parser.add_argument("--audit-dir", type=Path, required=True)
    args = parser.parse_args()

    require_absent("output artifact", (args.output, args.first_frame, args.stats, args.audit_dir))
    validate_source(args.source)
    face_document = load_json(args.face_geometry, "face geometry")
    high_document = load_json(args.hand_geometry_high, "high-confidence hand geometry")
    low_document = load_json(args.hand_geometry_low, "low-confidence hand geometry")
    face_frames = validate_geometry_document(face_document)
    hand_frames_high = validate_hand_document(high_document, 0.20, "high-confidence")
    hand_frames_low = validate_hand_document(low_document, 0.01, "low-confidence")
    render_report = render(
        args.source,
        face_frames,
        hand_frames_high,
        hand_frames_low,
        args.output,
        args.first_frame,
        args.audit_dir,
    )
    encoded = frame_contract(args.output)
    stats = {
        "version": "v26-generic-asymmetric-opaque-face-shield-full-landmark-and-dilated-hand-gate",
        "source": str(args.source),
        "sourceSha256": SOURCE_SHA256,
        "faceGeometry": {"path": str(args.face_geometry), "sha256": sha256(args.face_geometry)},
        "highConfidenceHandGeometry": {"path": str(args.hand_geometry_high), "sha256": sha256(args.hand_geometry_high)},
        "lowConfidenceHandGeometry": {"path": str(args.hand_geometry_low), "sha256": sha256(args.hand_geometry_low)},
        "maskContract": {
            "mode": "single fixed asymmetric opaque template translated by face-contour centroid only",
            "templateProfile": [list(item) for item in GENERIC_SHIELD_PROFILE],
            "opaqueBGR": list(NEUTRAL_BGR),
            "forbidden": ["source face pixels", "source face contour shape", "blur", "mosaic", "face-width scaling", "rotation tracking"],
        },
        "integrity": render_report,
        "output": encoded,
    }
    args.stats.write_text(json.dumps(stats, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"output": encoded, "integrity": render_report}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
