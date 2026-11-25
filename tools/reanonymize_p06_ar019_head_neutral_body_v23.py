#!/usr/bin/env python3
"""Build the v23 P06 body-motion plate without source head geometry.

This is intentionally a different control route from v17-v22.  It does not
blur, mosaic, track, or otherwise preserve the source presenter's head.  A
single fixed, source-independent, opaque neutral zone replaces the entire
upper head/face area in every frame.  The zone is chosen once before decoding
and never changes per frame, so its outline cannot transmit source face or
head motion.  The source is used only outside that neutral zone for body,
hands, product, microphone, subtitles, background, and camera rhythm.

The v23 plate is motion control only.  It is not a target-person first frame
and must be paired with a newly generated target-person opening image made
from the direct face card plus this plate.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import sys
from pathlib import Path
from typing import Any

import cv2
import numpy as np


SOURCE_SHA256 = "711bd05498ab375e63126a1511e9edd7fcc1d62af9be85fc12ea0034afc4e250"
EXPECTED_WIDTH = 1080
EXPECTED_HEIGHT = 1920
EXPECTED_FPS = 30
EXPECTED_FRAMES = 146

# This one rectangle is a fixed constant, not a face-detection output.  An
# independent all-frame geometry audit established that it covers the whole
# P06 head and near-hair union at x=0..865, y=222..1239.  A smaller stepped
# shape would leave source hair/head geometry at the right edge.  The tradeoff
# is intentional: it also obscures part of a raised hand in some frames, which
# the target-person opening frame / video model must reconstruct rather than
# reusing source head conditions.  It does not reach the microphone or the
# subtitle band.
NEUTRAL_ZONE = (0, 220, 870, 1025, 90)
NEUTRAL_BGR = (84, 76, 62)  # muted blue-grey, deliberately unrelated to source pixels


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def require_new(path: Path, label: str) -> None:
    if path.exists():
        raise RuntimeError(f"refusing to overwrite {label}: {path}")


def rounded_rectangle_mask() -> np.ndarray:
    """Return the exact same non-face mask for every output frame."""
    mask = np.zeros((EXPECTED_HEIGHT, EXPECTED_WIDTH), dtype=np.uint8)
    x, y, width, height, radius = NEUTRAL_ZONE
    cv2.rectangle(mask, (x + radius, y), (x + width - radius, y + height), 255, thickness=-1)
    cv2.rectangle(mask, (x, y + radius), (x + width, y + height - radius), 255, thickness=-1)
    for center in ((x + radius, y + radius), (x + width - radius, y + radius),
                   (x + radius, y + height - radius), (x + width - radius, y + height - radius)):
        cv2.circle(mask, center, radius, 255, thickness=-1)
    return mask


def validate_source(source: Path) -> None:
    if source.name != "P06S01-AR019-raw-original-audio.mp4":
        raise RuntimeError(f"wrong source basename: {source.name}")
    if sha256(source) != SOURCE_SHA256:
        raise RuntimeError("source SHA-256 does not match locked P06 AR019 raw input")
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


def load_face_contours(geometry_path: Path, static_mask: np.ndarray) -> dict[str, Any]:
    """Use raw-frame Vision evidence only to prove a fixed mask covers the face.

    The detector never feeds shape or position into the rendered mask.
    """
    document = json.loads(geometry_path.read_text(encoding="utf-8"))
    if (document.get("frameCount"), document.get("width"), document.get("height"), document.get("frameRate")) != (
        EXPECTED_FRAMES, EXPECTED_WIDTH, EXPECTED_HEIGHT, EXPECTED_FPS
    ):
        raise RuntimeError("Vision geometry contract does not match P06")
    records = document.get("frames")
    if not isinstance(records, list) or len(records) != EXPECTED_FRAMES:
        raise RuntimeError("Vision geometry does not cover all P06 frames")
    failures: list[int] = []
    extrema = {"minX": EXPECTED_WIDTH, "minY": EXPECTED_HEIGHT, "maxX": 0, "maxY": 0}
    for expected_frame, record in enumerate(records):
        if record.get("frame") != expected_frame:
            raise RuntimeError("Vision frame ordering is invalid")
        faces = record.get("faces")
        if not isinstance(faces, list) or len(faces) != 1:
            raise RuntimeError(f"frame {expected_frame}: expected exactly one Vision face")
        contour = faces[0].get("faceContour")
        if not isinstance(contour, list) or len(contour) < 12:
            raise RuntimeError(f"frame {expected_frame}: missing Vision face contour")
        points = np.asarray([[round(float(point["x"])), round(float(point["y"]))] for point in contour], dtype=np.int32)
        if np.any(points[:, 0] < 0) or np.any(points[:, 0] >= EXPECTED_WIDTH) or np.any(points[:, 1] < 0) or np.any(points[:, 1] >= EXPECTED_HEIGHT):
            raise RuntimeError(f"frame {expected_frame}: Vision contour leaves image")
        extrema["minX"] = min(extrema["minX"], int(points[:, 0].min()))
        extrema["minY"] = min(extrema["minY"], int(points[:, 1].min()))
        extrema["maxX"] = max(extrema["maxX"], int(points[:, 0].max()))
        extrema["maxY"] = max(extrema["maxY"], int(points[:, 1].max()))
        if np.any(static_mask[points[:, 1], points[:, 0]] != 255):
            failures.append(expected_frame)
    if failures:
        raise RuntimeError(f"fixed neutral mask fails to cover Vision contours in frames: {failures[:12]}")
    return {"all146FaceContoursCovered": True, "contourExtrema": extrema}


def encode_frames(source: Path, output: Path, frame_png: Path, static_mask: np.ndarray) -> dict[str, Any]:
    command = [
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{EXPECTED_WIDTH}x{EXPECTED_HEIGHT}",
        "-r", str(EXPECTED_FPS), "-i", "pipe:0", "-an",
        "-c:v", "libx264", "-crf", "14", "-preset", "medium", "-pix_fmt", "yuv420p",
        "-movflags", "+faststart", str(output),
    ]
    process = subprocess.Popen(command, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    capture = cv2.VideoCapture(str(source))
    frames = 0
    protected_outside_equal = True
    try:
        while True:
            ok, frame = capture.read()
            if not ok:
                break
            if frame.shape != (EXPECTED_HEIGHT, EXPECTED_WIDTH, 3):
                raise RuntimeError(f"unexpected decoded frame shape at {frames}: {frame.shape}")
            rendered = frame.copy()
            rendered[static_mask == 255] = NEUTRAL_BGR
            if not np.array_equal(rendered[static_mask == 0], frame[static_mask == 0]):
                protected_outside_equal = False
                raise RuntimeError(f"frame {frames}: source changed outside the fixed neutral zone")
            if frames == 0 and not cv2.imwrite(str(frame_png), rendered):
                raise RuntimeError(f"cannot write first-frame body plate: {frame_png}")
            assert process.stdin is not None
            process.stdin.write(np.ascontiguousarray(rendered).tobytes())
            frames += 1
    finally:
        capture.release()
        if process.stdin is not None:
            process.stdin.close()
    stderr = process.stderr.read().decode("utf-8", errors="replace") if process.stderr else ""
    return_code = process.wait()
    if return_code:
        raise RuntimeError(f"ffmpeg encode failed: {stderr[-1600:]}")
    if frames != EXPECTED_FRAMES:
        raise RuntimeError(f"decoded {frames} raw frames, expected {EXPECTED_FRAMES}")
    return {"encodedFrames": frames, "outsideFixedZoneByteEqualBeforeEncode": protected_outside_equal}


def validate_output(output: Path) -> dict[str, Any]:
    capture = cv2.VideoCapture(str(output))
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
        raise RuntimeError(f"unexpected encoded output contract: {contract}, expected {expected}")
    audio_probe = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=codec_type", "-of", "json", str(output)],
        check=True, text=True, stdout=subprocess.PIPE,
    )
    audio_count = len(json.loads(audio_probe.stdout).get("streams", []))
    if audio_count:
        raise RuntimeError("v23 body plate must be video-only; found an audio stream")
    return {"width": contract[0], "height": contract[1], "fps": contract[2], "frameCount": contract[3], "audioStreamCount": audio_count, "sha256": sha256(output)}


def render_audit_grid(output: Path, static_mask: np.ndarray, audit_png: Path) -> None:
    capture = cv2.VideoCapture(str(output))
    tiles: list[np.ndarray] = []
    wanted = {0, 18, 36, 54, 72, 90, 108, 126, 145}
    index = 0
    try:
        while True:
            ok, frame = capture.read()
            if not ok:
                break
            if index in wanted:
                preview = frame.copy()
                contours, _ = cv2.findContours(static_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
                cv2.drawContours(preview, contours, -1, (0, 255, 255), 4, cv2.LINE_AA)
                thumb = cv2.resize(preview, (216, 384), interpolation=cv2.INTER_AREA)
                cv2.putText(thumb, f"f{index:03d}", (8, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2, cv2.LINE_AA)
                tiles.append(thumb)
            index += 1
    finally:
        capture.release()
    if len(tiles) != len(wanted):
        raise RuntimeError("audit decode did not reach every requested v23 frame")
    gap, columns = 6, 3
    rows = (len(tiles) + columns - 1) // columns
    grid = np.full((rows * 384 + (rows + 1) * gap, columns * 216 + (columns + 1) * gap, 3), 16, dtype=np.uint8)
    for index, tile in enumerate(tiles):
        row, column = divmod(index, columns)
        y, x = gap + row * (384 + gap), gap + column * (216 + gap)
        grid[y:y + 384, x:x + 216] = tile
    if not cv2.imwrite(str(audit_png), grid):
        raise RuntimeError(f"cannot write audit grid: {audit_png}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--vision-geometry", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--first-frame", type=Path, required=True)
    parser.add_argument("--audit", type=Path, required=True)
    parser.add_argument("--metadata", type=Path, required=True)
    args = parser.parse_args()

    for path, label in ((args.output, "output video"), (args.first_frame, "first-frame plate"), (args.audit, "audit grid"), (args.metadata, "metadata")):
        require_new(path, label)
    validate_source(args.source)
    static_mask = rounded_rectangle_mask()
    contour_audit = load_face_contours(args.vision_geometry, static_mask)
    encode_audit = encode_frames(args.source, args.output, args.first_frame, static_mask)
    output_audit = validate_output(args.output)
    render_audit_grid(args.output, static_mask, args.audit)
    metadata = {
        "controlRouteVersion": "p06-v23-head-neutral-body-plate",
        "source": {"path": str(args.source), "sha256": SOURCE_SHA256},
        "render": {
            "maskPolicy": "fixed-source-independent-opaque-neutral-zone",
            "maskRectangle": {"x": NEUTRAL_ZONE[0], "y": NEUTRAL_ZONE[1], "width": NEUTRAL_ZONE[2], "height": NEUTRAL_ZONE[3], "cornerRadius": NEUTRAL_ZONE[4]},
            "neutralBgr": list(NEUTRAL_BGR),
            "forbidden": ["blur", "mosaic", "source-face-pixels", "source-head-contour", "per-frame-face-tracking"],
        },
        "validation": {**contour_audit, **encode_audit, **output_audit},
        "artifacts": {"output": str(args.output), "firstFrame": str(args.first_frame), "audit": str(args.audit)},
    }
    args.metadata.write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(metadata, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"ERROR: {error}", file=sys.stderr)
        raise SystemExit(2)
