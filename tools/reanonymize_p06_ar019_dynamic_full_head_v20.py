#!/usr/bin/env python3
"""Fail-closed, source-specific P06 AR019 full-head anonymization.

This intentionally is *not* a general-purpose head blur.  It accepts only the
known 146-frame P06 AR019 source, selects the upper presenter face on every
frame from YuNet's correctly-indexed confidence score, and refuses to emit an
output if a frame has no qualified source face or any of its five landmarks is
outside the opaque full-head mask.  It never falls back to an unrelated face.

The output is video-only: it is suitable as anonymous motion control, not as
an audio source.  Existing v17/v18 artifacts are never touched.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2
import numpy as np


EXPECTED_SOURCE_SHA256 = "711bd05498ab375e63126a1511e9edd7fcc1d62af9be85fc12ea0034afc4e250"
EXPECTED_SOURCE_BASENAME = "P06S01-AR019-raw-original-audio.mp4"
EXPECTED_WIDTH = 1080
EXPECTED_HEIGHT = 1920
EXPECTED_FPS = 30
EXPECTED_FRAMES = 146

# The presenter is the upper face in this fixed P06 shot.  At the ambiguous
# frames YuNet also detects bra/product/body texture lower in the image; that
# lower candidate must never become a mask source.
MIN_SCORE = 0.55
MIN_AREA = 100_000
MAX_FACE_RIGHT = 800
MAX_FACE_BOTTOM = 1300
MIN_FACE_TOP = 250


@dataclass(frozen=True)
class Candidate:
    source_index: int
    x: float
    y: float
    w: float
    h: float
    score: float
    landmarks: np.ndarray

    @property
    def area(self) -> float:
        return self.w * self.h

    @property
    def box(self) -> list[float]:
        return [self.x, self.y, self.w, self.h]


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def qualified_candidates(raw: np.ndarray | None) -> list[Candidate]:
    """Return only geometrically plausible P06 presenter-face candidates.

    YuNet stores confidence at index 14, not index 4 (which is an eye x
    coordinate).  Reading face[:5] as x/y/w/h/score was the v18 root cause.
    """
    if raw is None:
        return []
    candidates: list[Candidate] = []
    for source_index, face in enumerate(raw):
        x, y, w, h = (float(v) for v in face[:4])
        score = float(face[14])
        right, bottom = x + w, y + h
        if (
            score < MIN_SCORE
            or w * h < MIN_AREA
            or x < -50
            or y < MIN_FACE_TOP
            or right > MAX_FACE_RIGHT
            or bottom > MAX_FACE_BOTTOM
        ):
            continue
        landmarks = np.asarray(face[4:14], dtype=np.float32).reshape(5, 2)
        candidates.append(Candidate(source_index, x, y, w, h, score, landmarks))
    return candidates


def choose_presenter(candidates: list[Candidate]) -> Candidate:
    """Choose the topmost qualified face, deterministically.

    This is a deliberate source-specific contract.  In AR019 the presenter is
    the only head in the upper picture region; all false detections sit below
    it.  A missing candidate fails closed instead of copying a previous box.
    """
    if not candidates:
        raise RuntimeError("no qualified upper-presenter face; refusing to emit a possibly leaky frame")
    return min(candidates, key=lambda item: (item.y, -item.score, item.x))


def full_head_mask(shape: tuple[int, ...], landmarks: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Build an opaque head polygon: hairline, ears/sides and chin, no neck.

    Eye-to-mouth geometry adapts to the head turn in each decoded frame.  The
    lower point intentionally stops shortly below the mouth/chin plane rather
    than expanding as a generic ellipse into the neck, hand, bra or backdrop.
    """
    right_eye, left_eye, _nose, right_mouth, left_mouth = landmarks.astype(np.float64)
    eyes = (right_eye + left_eye) / 2.0
    mouth = (right_mouth + left_mouth) / 2.0
    vertical = mouth - eyes
    vertical_distance = float(np.linalg.norm(vertical))
    horizontal = left_eye - right_eye
    horizontal_distance = float(np.linalg.norm(horizontal))
    if vertical_distance < 8.0 or horizontal_distance < 8.0:
        raise RuntimeError("degenerate facial landmarks; refusing to emit a possibly leaky frame")
    vhat = vertical / vertical_distance
    uhat = horizontal / horizontal_distance
    points = np.array([
        eyes - 1.65 * vertical_distance * vhat - 1.25 * horizontal_distance * uhat,
        eyes - 1.65 * vertical_distance * vhat + 1.25 * horizontal_distance * uhat,
        eyes + 0.05 * vertical_distance * vhat + 1.45 * horizontal_distance * uhat,
        mouth + 0.18 * vertical_distance * vhat + 1.15 * horizontal_distance * uhat,
        mouth + 0.42 * vertical_distance * vhat,
        mouth + 0.18 * vertical_distance * vhat - 1.15 * horizontal_distance * uhat,
        eyes + 0.05 * vertical_distance * vhat - 1.45 * horizontal_distance * uhat,
    ])
    polygon = np.rint(points).astype(np.int32)
    height, width = shape[:2]
    polygon[:, 0] = np.clip(polygon[:, 0], 0, width - 1)
    polygon[:, 1] = np.clip(polygon[:, 1], 0, height - 1)
    mask = np.zeros((height, width), dtype=np.uint8)
    cv2.fillConvexPoly(mask, polygon, 255)
    # A 12px outward expansion protects the hairline, ears and polygon edge
    # without becoming a feathered, partially readable facial boundary.
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (25, 25))
    mask = cv2.dilate(mask, kernel)
    return mask, polygon


def scrub_inside_opaque_mask(frame: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """Render facial content unreadable only inside the binary mask."""
    height, width = frame.shape[:2]
    broad = cv2.GaussianBlur(frame, (241, 241), 0)
    coarse = cv2.resize(
        frame,
        (max(1, width // 120), max(1, height // 120)),
        interpolation=cv2.INTER_AREA,
    )
    coarse = cv2.resize(coarse, (width, height), interpolation=cv2.INTER_NEAREST)
    scrubbed = cv2.addWeighted(broad, 0.12, coarse, 0.88, 0)
    output = frame.copy()
    output[mask == 255] = scrubbed[mask == 255]
    return output


def fit_tile(image: np.ndarray, width: int, height: int, label: str) -> np.ndarray:
    """Letterbox an image into an audit tile with a high-contrast label."""
    tile = np.full((height, width, 3), 20, dtype=np.uint8)
    source_h, source_w = image.shape[:2]
    content_h = height - 28
    scale = min(width / source_w, content_h / source_h)
    rendered = cv2.resize(image, (max(1, int(source_w * scale)), max(1, int(source_h * scale))), interpolation=cv2.INTER_AREA)
    y = 28 + (content_h - rendered.shape[0]) // 2
    x = (width - rendered.shape[1]) // 2
    tile[y:y + rendered.shape[0], x:x + rendered.shape[1]] = rendered
    cv2.putText(tile, label, (7, 20), cv2.FONT_HERSHEY_SIMPLEX, 0.48, (240, 240, 240), 1, cv2.LINE_AA)
    return tile


def make_grid(tiles: list[np.ndarray], columns: int, gap: int = 6) -> np.ndarray:
    if not tiles:
        raise RuntimeError("empty audit grid")
    tile_h, tile_w = tiles[0].shape[:2]
    rows = (len(tiles) + columns - 1) // columns
    grid = np.full((rows * tile_h + (rows + 1) * gap, columns * tile_w + (columns + 1) * gap, 3), 15, dtype=np.uint8)
    for index, tile in enumerate(tiles):
        row, column = divmod(index, columns)
        y = gap + row * (tile_h + gap)
        x = gap + column * (tile_w + gap)
        grid[y:y + tile_h, x:x + tile_w] = tile
    return grid


def crop_for_audit(frame: np.ndarray, mask: np.ndarray, margin: int = 48) -> tuple[np.ndarray, tuple[int, int, int, int]]:
    points = cv2.findNonZero(mask)
    if points is None:
        raise RuntimeError("empty mask during audit")
    x, y, width, height = cv2.boundingRect(points)
    x1 = max(0, x - margin)
    y1 = max(0, y - margin)
    x2 = min(frame.shape[1], x + width + margin)
    y2 = min(frame.shape[0], y + height + margin)
    return frame[y1:y2, x1:x2], (x1, y1, x2, y2)


def outline_mask(frame: np.ndarray, mask: np.ndarray) -> np.ndarray:
    outlined = frame.copy()
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    cv2.drawContours(outlined, contours, -1, (0, 230, 0), 4, cv2.LINE_AA)
    return outlined


def validate_output(output: Path) -> dict[str, Any]:
    probe = cv2.VideoCapture(str(output))
    width = int(probe.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(probe.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = probe.get(cv2.CAP_PROP_FPS)
    frames = int(probe.get(cv2.CAP_PROP_FRAME_COUNT))
    probe.release()
    command = [
        "ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=codec_type",
        "-of", "json", str(output),
    ]
    result = subprocess.run(command, check=True, text=True, stdout=subprocess.PIPE)
    audio_stream_count = len(json.loads(result.stdout).get("streams", []))
    if (width, height, round(fps), frames, audio_stream_count) != (EXPECTED_WIDTH, EXPECTED_HEIGHT, EXPECTED_FPS, EXPECTED_FRAMES, 0):
        raise RuntimeError(
            f"unexpected output contract: {width}x{height}, fps={fps}, frames={frames}, audio={audio_stream_count}"
        )
    return {
        "width": width,
        "height": height,
        "fps": fps,
        "frameCount": frames,
        "audioStreamCount": audio_stream_count,
        "sha256": sha256(output),
    }


def render_audits(
    source: Path,
    output: Path,
    records: list[dict[str, Any]],
    audit_dir: Path,
) -> dict[str, Any]:
    """Create all-frame output grids and raw/mask/output ambiguity evidence."""
    audit_dir.mkdir(parents=True, exist_ok=False)
    raw_cap = cv2.VideoCapture(str(source))
    output_cap = cv2.VideoCapture(str(output))
    all_head_tiles: list[np.ndarray] = []
    grid_paths: list[str] = []
    ambiguity_tiles: list[np.ndarray] = []
    critical_paths: list[str] = []
    ambiguity_indices = {record["frame"] for record in records if record["candidateCount"] > 1}
    critical_indices = {71, 126}
    try:
        for record in records:
            ok_raw, raw_frame = raw_cap.read()
            ok_out, output_frame = output_cap.read()
            if not ok_raw or not ok_out:
                raise RuntimeError(f"audit decode ended at frame {record['frame']}")
            mask = np.asarray(record["mask"], dtype=np.uint8)
            crop, (x1, y1, x2, y2) = crop_for_audit(output_frame, mask)
            all_head_tiles.append(fit_tile(crop, 260, 390, f"f{record['frame']:03d}  opaque={record['opaqueLandmarkCoverage']}/5"))
            if len(all_head_tiles) == 16 or record["frame"] == records[-1]["frame"]:
                first_frame = record["frame"] - len(all_head_tiles) + 1
                path = audit_dir / f"all-frame-head-grid-{first_frame:03d}-{record['frame']:03d}.png"
                if not cv2.imwrite(str(path), make_grid(all_head_tiles, 4)):
                    raise RuntimeError(f"unable to write {path}")
                grid_paths.append(str(path))
                all_head_tiles = []
            if record["frame"] in ambiguity_indices or record["frame"] in critical_indices:
                raw_crop = raw_frame[y1:y2, x1:x2]
                mask_crop = cv2.cvtColor(mask[y1:y2, x1:x2], cv2.COLOR_GRAY2BGR)
                output_crop = output_frame[y1:y2, x1:x2]
                raw_with_scope = outline_mask(raw_frame, mask)[y1:y2, x1:x2]
                label = f"f{record['frame']:03d} candidates={record['candidateCount']} coverage={record['opaqueLandmarkCoverage']}/5"
                panel = np.hstack([
                    fit_tile(raw_with_scope, 220, 270, label + " raw+scope"),
                    fit_tile(mask_crop, 220, 270, "opaque mask"),
                    fit_tile(output_crop, 220, 270, "v20 output"),
                ])
                if record["frame"] in ambiguity_indices:
                    ambiguity_tiles.append(panel)
                if record["frame"] in critical_indices:
                    critical_path = audit_dir / f"critical-f{record['frame']:03d}-raw-mask-output.png"
                    if not cv2.imwrite(str(critical_path), panel):
                        raise RuntimeError(f"unable to write {critical_path}")
                    critical_paths.append(str(critical_path))
    finally:
        raw_cap.release()
        output_cap.release()
    ambiguity_path = audit_dir / "ambiguity-frames-raw-mask-output-grid.png"
    if not cv2.imwrite(str(ambiguity_path), make_grid(ambiguity_tiles, 2)):
        raise RuntimeError(f"unable to write {ambiguity_path}")
    return {
        "allFrameHeadGrids": grid_paths,
        "ambiguityGrid": str(ambiguity_path),
        "criticalFrames": critical_paths,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--stats", type=Path, required=True)
    parser.add_argument("--audit-dir", type=Path, required=True)
    args = parser.parse_args()

    if args.source.name != EXPECTED_SOURCE_BASENAME:
        raise SystemExit(f"unexpected source basename: {args.source.name}")
    if sha256(args.source) != EXPECTED_SOURCE_SHA256:
        raise SystemExit("source SHA-256 does not match locked P06 AR019 authority")
    for target in (args.output, args.stats):
        if target.exists():
            raise SystemExit(f"refusing to overwrite existing artifact: {target}")
    if args.audit_dir.exists():
        raise SystemExit(f"refusing to overwrite existing audit directory: {args.audit_dir}")
    if not args.model.is_file():
        raise SystemExit(f"missing YuNet model: {args.model}")

    cv2.setNumThreads(1)
    cap = cv2.VideoCapture(str(args.source))
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = cap.get(cv2.CAP_PROP_FPS)
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    if (width, height, round(fps), total) != (EXPECTED_WIDTH, EXPECTED_HEIGHT, EXPECTED_FPS, EXPECTED_FRAMES):
        raise SystemExit(f"unexpected source contract: {width}x{height}, fps={fps}, frames={total}")

    detector = cv2.FaceDetectorYN.create(str(args.model), "", (width, height), MIN_SCORE, 0.3, 5000)
    temporary = args.output.with_name(args.output.stem + ".temporary-video-only.mp4")
    writer = cv2.VideoWriter(str(temporary), cv2.VideoWriter_fourcc(*"mp4v"), fps, (width, height))
    if not writer.isOpened():
        raise SystemExit("unable to create temporary video")

    records: list[dict[str, Any]] = []
    try:
        for frame_index in range(total):
            ok, frame = cap.read()
            if not ok:
                raise RuntimeError(f"source decode ended at frame {frame_index}")
            _, raw = detector.detect(frame)
            candidates = qualified_candidates(raw)
            selected = choose_presenter(candidates)
            mask, polygon = full_head_mask(frame.shape, selected.landmarks)
            landmark_coverage = int(sum(mask[int(round(y)), int(round(x))] == 255 for x, y in selected.landmarks))
            if landmark_coverage != 5:
                raise RuntimeError(f"frame {frame_index}: only {landmark_coverage}/5 landmarks are inside opaque mask")
            if not np.all(mask[np.clip(np.rint(selected.landmarks[:, 1]).astype(int), 0, height - 1), np.clip(np.rint(selected.landmarks[:, 0]).astype(int), 0, width - 1)] == 255):
                raise RuntimeError(f"frame {frame_index}: opaque landmark coverage invariant failed")
            output_frame = scrub_inside_opaque_mask(frame, mask)
            writer.write(output_frame)
            records.append({
                "frame": frame_index,
                "candidateCount": len(candidates),
                "selectedCandidateSourceIndex": selected.source_index,
                "selectedBox": [round(value, 2) for value in selected.box],
                "selectedScore": round(selected.score, 6),
                "selectedLandmarks": [[round(float(x), 2), round(float(y), 2)] for x, y in selected.landmarks],
                "opaqueLandmarkCoverage": landmark_coverage,
                "mask": mask,
                "polygon": polygon.tolist(),
            })
    except Exception:
        writer.release()
        cap.release()
        if temporary.exists():
            temporary.unlink()
        raise
    writer.release()
    cap.release()

    subprocess.run([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-n",
        "-i", str(temporary), "-map", "0:v:0", "-c:v", "libx264", "-crf", "16",
        "-preset", "medium", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", str(args.output),
    ], check=True)
    temporary.unlink()

    output_contract = validate_output(args.output)
    audit_files = render_audits(args.source, args.output, records, args.audit_dir)
    compact_records = [{key: value for key, value in record.items() if key not in {"mask", "polygon"}} for record in records]
    stats = {
        "version": "v20-source-specific-dynamic-opaque-full-head",
        "source": str(args.source),
        "sourceSha256": EXPECTED_SOURCE_SHA256,
        "selectionContract": {
            "detector": "YuNet face_detection_yunet_2023mar.onnx",
            "confidenceIndex": 14,
            "minimumScore": MIN_SCORE,
            "minimumArea": MIN_AREA,
            "sourceSpecificRule": "choose the topmost qualified upper-presenter face; never bridge or reuse another face",
            "ambiguousFrames": [record["frame"] for record in compact_records if record["candidateCount"] > 1],
        },
        "maskContract": {
            "mode": "binary opaque landmark-driven polygon plus 12px dilation",
            "coverage": "hairline, ear/side plane, facial plane and chin; lower edge is limited before neck",
            "processing": "241px Gaussian plus 120px coarse mosaic strictly where mask==255; no feathered alpha",
        },
        "validation": {
            "selectedFaceFrames": len(compact_records),
            "expectedFrames": EXPECTED_FRAMES,
            "landmarksPerFrame": 5,
            "opaqueLandmarkCoverageTotal": sum(record["opaqueLandmarkCoverage"] for record in compact_records),
            "opaqueLandmarkCoverageExpected": EXPECTED_FRAMES * 5,
            "allFramesPassOpaqueLandmarkCoverage": all(record["opaqueLandmarkCoverage"] == 5 for record in compact_records),
        },
        "perFrame": compact_records,
        "output": {"path": str(args.output), **output_contract},
        "auditFiles": audit_files,
    }
    args.stats.write_text(json.dumps(stats, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "output": str(args.output),
        "sha256": output_contract["sha256"],
        "frames": output_contract["frameCount"],
        "opaqueLandmarks": f"{stats['validation']['opaqueLandmarkCoverageTotal']}/{stats['validation']['opaqueLandmarkCoverageExpected']}",
        "ambiguousFrames": stats["selectionContract"]["ambiguousFrames"],
        "audit": audit_files,
    }, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"FAIL: {error}", file=sys.stderr)
        raise
