#!/usr/bin/env python3
"""P06 AR019 v21 anonymous control: Vision contour/lips/jaw fail-closed.

v20 was invalid because it relied on a single YuNet box whose lower boundary
stopped above an open mouth at f126. This program takes only the locked raw
AR019 input and requires per-frame macOS Vision faceContour, outerLips and
innerLips geometry. YuNet is used only as an independent raw-frame anchor
cross-check; it never defines the lower face boundary.

The binary mask has three semantic components: Vision face contour, a hair-cap
union above it, and explicit oral/jaw guards. Its lower edge is exactly Vision
jawBottom + 12px (within the requested +8..16px band), so it cannot grow into
neck/body while still covering lower lips, open mouth and teeth.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from reanonymize_p06_ar019_dynamic_full_head_v20 import (
    EXPECTED_FPS,
    EXPECTED_FRAMES,
    EXPECTED_HEIGHT,
    EXPECTED_SOURCE_BASENAME,
    EXPECTED_SOURCE_SHA256,
    EXPECTED_WIDTH,
    Candidate,
    crop_for_audit,
    fit_tile,
    make_grid,
    qualified_candidates,
    render_audits,
    scrub_inside_opaque_mask,
    sha256,
    validate_output,
)


LOWER_EDGE_OFFSET = 12
ORAL_GUARD_RADIUS = 18
FINAL_MASK_EROSION = 5
JAW_GUARD_HEIGHT = 45


@dataclass(frozen=True)
class VisionFace:
    bbox: np.ndarray
    contour: np.ndarray
    outer_lips: np.ndarray
    inner_lips: np.ndarray

    @property
    def jaw_bottom(self) -> np.ndarray:
        return self.contour[np.argmax(self.contour[:, 1])]


def require_new(path: Path, label: str) -> None:
    if path.exists():
        raise RuntimeError(f"refusing to overwrite {label}: {path}")


def as_points(value: Any, label: str, frame: int) -> np.ndarray:
    if not isinstance(value, list) or not value:
        raise RuntimeError(f"frame {frame}: Vision {label} is unavailable")
    try:
        points = np.asarray([[float(point["x"]), float(point["y"])] for point in value], dtype=np.float64)
    except (KeyError, TypeError, ValueError) as error:
        raise RuntimeError(f"frame {frame}: malformed Vision {label}") from error
    if points.ndim != 2 or points.shape[1] != 2 or not np.isfinite(points).all():
        raise RuntimeError(f"frame {frame}: invalid Vision {label}")
    return points


def run_vision_geometry(source: Path, detector: Path, output: Path) -> list[VisionFace]:
    require_new(output, "Vision geometry")
    result = subprocess.run(
        ["swift", str(detector), str(source), str(output), str(EXPECTED_FRAMES), str(EXPECTED_FPS)],
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    if result.returncode:
        raise RuntimeError(f"Vision geometry detector failed: {result.stderr[-1600:]}")
    try:
        document = json.loads(output.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise RuntimeError("Vision geometry output is unreadable") from error
    expected = (EXPECTED_FRAMES, EXPECTED_WIDTH, EXPECTED_HEIGHT, EXPECTED_FPS)
    observed = (document.get("frameCount"), document.get("width"), document.get("height"), document.get("frameRate"))
    if observed != expected or document.get("sourcePath") != str(source):
        raise RuntimeError(f"Vision geometry contract mismatch: {observed}")
    frames = document.get("frames")
    if not isinstance(frames, list) or len(frames) != EXPECTED_FRAMES:
        raise RuntimeError("Vision geometry lacks the full 146-frame track")
    faces_out: list[VisionFace] = []
    for frame, record in enumerate(frames):
        if record.get("frame") != frame:
            raise RuntimeError(f"Vision geometry frame index mismatch at {frame}")
        faces = record.get("faces")
        if not isinstance(faces, list) or len(faces) != 1:
            count = len(faces) if isinstance(faces, list) else "invalid"
            raise RuntimeError(f"frame {frame}: expected exactly one Vision face, got {count}")
        face = faces[0]
        bbox = np.asarray(face.get("bbox"), dtype=np.float64)
        if bbox.shape != (4,) or not np.isfinite(bbox).all() or bbox[2] < 120 or bbox[3] < 120:
            raise RuntimeError(f"frame {frame}: invalid Vision face bbox")
        contour = as_points(face.get("faceContour"), "faceContour", frame)
        outer_lips = as_points(face.get("outerLips"), "outerLips", frame)
        inner_lips = as_points(face.get("innerLips"), "innerLips", frame)
        if len(contour) < 12 or len(outer_lips) < 8 or len(inner_lips) < 4:
            raise RuntimeError(f"frame {frame}: insufficient Vision contour/lip geometry")
        # Vision's face bounding box is an inner-face detection rectangle, not
        # a promise that the full faceContour (including cheeks and jaw) sits
        # inside it.  AR019's valid frame 0 already extends its contour about
        # 28 px beyond the left box edge.  Validate the contour directly in
        # image space instead of rejecting valid jaw geometry by this false
        # assumption.
        contour_min = contour.min(axis=0)
        contour_max = contour.max(axis=0)
        contour_span = contour_max - contour_min
        if (
            contour_min[0] < 0 or contour_max[0] >= EXPECTED_WIDTH
            or contour_min[1] < 0 or contour_max[1] >= EXPECTED_HEIGHT
            or contour_span[0] < 150 or contour_span[1] < 200
            or not point_in_box(outer_lips, np.array([contour_min[0], contour_min[1], contour_span[0], contour_span[1]]), margin=24)
            or not point_in_box(inner_lips, np.array([contour_min[0], contour_min[1], contour_span[0], contour_span[1]]), margin=24)
        ):
            raise RuntimeError(f"frame {frame}: Vision contour/lip geometry is implausible")
        faces_out.append(VisionFace(bbox=bbox, contour=contour, outer_lips=outer_lips, inner_lips=inner_lips))
    return faces_out


def point_in_box(points: np.ndarray, bbox: np.ndarray, margin: float = 4.0) -> bool:
    x, y, width, height = bbox
    return bool(
        np.all(points[:, 0] >= x - margin)
        and np.all(points[:, 0] <= x + width + margin)
        and np.all(points[:, 1] >= y - margin)
        and np.all(points[:, 1] <= y + height + margin)
    )


def yunet_crosscheck(face: VisionFace, candidates: list[Candidate], frame: int) -> Candidate:
    """Require a separate detector to agree on the same raw source face."""
    matching = [candidate for candidate in candidates if point_in_box(candidate.landmarks, face.bbox)]
    if not matching:
        raise RuntimeError(f"frame {frame}: Vision geometry is not matched by any qualified YuNet face")
    vision_center = np.array([face.bbox[0] + face.bbox[2] / 2.0, face.bbox[1] + face.bbox[3] / 2.0])
    return min(
        matching,
        key=lambda candidate: float(np.linalg.norm(np.array([candidate.x + candidate.w / 2, candidate.y + candidate.h / 2]) - vision_center)),
    )


def binary_polygon(shape: tuple[int, ...], points: np.ndarray) -> np.ndarray:
    height, width = shape[:2]
    polygon = np.rint(points).astype(np.int32)
    polygon[:, 0] = np.clip(polygon[:, 0], 0, width - 1)
    polygon[:, 1] = np.clip(polygon[:, 1], 0, height - 1)
    mask = np.zeros((height, width), dtype=np.uint8)
    cv2.fillPoly(mask, [polygon], 255)
    return mask


def hair_cap_mask(shape: tuple[int, ...], face: VisionFace) -> np.ndarray:
    """Cover hairline/ears above the Vision contour without body pixels."""
    height, width = shape[:2]
    x, y, bbox_width, bbox_height = face.bbox
    center = (round(x + bbox_width / 2.0), round(y + 0.17 * bbox_height))
    axes = (max(24, round(0.62 * bbox_width)), max(24, round(0.58 * bbox_height)))
    cap = np.zeros((height, width), dtype=np.uint8)
    cv2.ellipse(cap, center, axes, 0.0, 0.0, 360.0, 255, thickness=-1)
    return cap


def oral_guard_mask(shape: tuple[int, ...], face: VisionFace) -> np.ndarray:
    lips = np.vstack([face.outer_lips, face.inner_lips])
    hull = cv2.convexHull(np.rint(lips).astype(np.int32)).reshape(-1, 2)
    guard = binary_polygon(shape, hull)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (ORAL_GUARD_RADIUS * 2 + 1, ORAL_GUARD_RADIUS * 2 + 1))
    return cv2.dilate(guard, kernel)


def jaw_guard_mask(shape: tuple[int, ...], face: VisionFace, lower_limit: int) -> np.ndarray:
    """A 45px interior lower-jaw guard, ending before the +12px mask edge."""
    jaw = face.jaw_bottom
    _x, _y, bbox_width, _bbox_height = face.bbox
    center_x = float(jaw[0])
    top_y = max(0.0, float(jaw[1]) - JAW_GUARD_HEIGHT)
    bottom_y = min(float(lower_limit - 7), float(jaw[1]) + 4.0)
    if bottom_y <= top_y:
        raise RuntimeError("jaw guard has no interior height")
    points = np.array([
        [center_x - 0.33 * bbox_width, top_y],
        [center_x + 0.33 * bbox_width, top_y],
        [center_x + 0.17 * bbox_width, bottom_y],
        [center_x - 0.17 * bbox_width, bottom_y],
    ])
    return binary_polygon(shape, points)


def lower_edge_band_mask(shape: tuple[int, ...], face: VisionFace, lower_limit: int) -> np.ndarray:
    """Seal a narrow tapered chin tip to the jaw+12px lower edge."""
    jaw = face.jaw_bottom
    _x, _y, bbox_width, _bbox_height = face.bbox
    center_x = float(jaw[0])
    points = np.array([
        [center_x - 0.17 * bbox_width, float(jaw[1]) - 8.0],
        [center_x + 0.17 * bbox_width, float(jaw[1]) - 8.0],
        [center_x + 0.10 * bbox_width, float(lower_limit)],
        [center_x - 0.10 * bbox_width, float(lower_limit)],
    ])
    return binary_polygon(shape, points)


def build_mask(shape: tuple[int, ...], face: VisionFace) -> tuple[np.ndarray, np.ndarray, np.ndarray, int]:
    jaw_bottom_y = float(face.jaw_bottom[1])
    lower_limit = min(shape[0] - 1, round(jaw_bottom_y + LOWER_EDGE_OFFSET))
    face_region = binary_polygon(shape, face.contour)
    oral_guard = oral_guard_mask(shape, face)
    jaw_guard = jaw_guard_mask(shape, face, lower_limit)
    lower_band = lower_edge_band_mask(shape, face, lower_limit)
    final_mask = face_region | hair_cap_mask(shape, face) | oral_guard | jaw_guard | lower_band
    final_mask = cv2.dilate(final_mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (25, 25)))
    final_mask[lower_limit + 1:, :] = 0
    if not np.any(final_mask[lower_limit] == 255):
        raise RuntimeError("final mask does not reach jaw-bottom lower boundary")
    return final_mask, oral_guard, jaw_guard, lower_limit


def mask_coverage(mask: np.ndarray, guard: np.ndarray, erosion_px: int) -> tuple[int, int]:
    eroded = cv2.erode(mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (erosion_px * 2 + 1, erosion_px * 2 + 1)))
    expected = int(np.count_nonzero(guard == 255))
    covered = int(np.count_nonzero((guard == 255) & (eroded == 255)))
    return covered, expected


def overlay_guard_boundaries(image: np.ndarray, mask: np.ndarray, oral: np.ndarray, jaw: np.ndarray) -> np.ndarray:
    overlay = image.copy()
    for guard, color, thickness in ((mask, (0, 230, 0), 3), (oral, (0, 230, 230), 2), (jaw, (255, 210, 0), 2)):
        contours, _ = cv2.findContours(guard, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        cv2.drawContours(overlay, contours, -1, color, thickness, cv2.LINE_AA)
    return overlay


def render_guard_audits(source: Path, output: Path, records: list[dict[str, Any]], audit_dir: Path) -> dict[str, Any]:
    """Write all-frame guard-boundary grids and native-resolution f126 evidence."""
    raw_cap = cv2.VideoCapture(str(source))
    out_cap = cv2.VideoCapture(str(output))
    tiles: list[np.ndarray] = []
    grids: list[str] = []
    native: dict[str, str] = {}
    try:
        for record in records:
            ok_raw, raw = raw_cap.read()
            ok_out, anonymized = out_cap.read()
            if not ok_raw or not ok_out:
                raise RuntimeError(f"guard audit decode ended at f{record['frame']:03d}")
            mask = np.asarray(record["mask"], dtype=np.uint8)
            oral = np.asarray(record["oralGuard"], dtype=np.uint8)
            jaw = np.asarray(record["jawGuard"], dtype=np.uint8)
            overlay = overlay_guard_boundaries(anonymized, mask, oral, jaw)
            crop, _bounds = crop_for_audit(overlay, mask, margin=52)
            label = f"f{record['frame']:03d} jaw+12={record['lowerEdgeY']} oral={record['oralGuardCoverage']}/{record['oralGuardExpected']} jaw={record['jawGuardCoverage']}/{record['jawGuardExpected']}"
            tiles.append(fit_tile(crop, 310, 430, label))
            if len(tiles) == 16 or record["frame"] == records[-1]["frame"]:
                first = record["frame"] - len(tiles) + 1
                path = audit_dir / f"all-frame-guard-boundary-grid-{first:03d}-{record['frame']:03d}.png"
                if not cv2.imwrite(str(path), make_grid(tiles, 4)):
                    raise RuntimeError(f"cannot write {path}")
                grids.append(str(path))
                tiles = []
            if record["frame"] == 126:
                raw_overlay = overlay_guard_boundaries(raw, mask, oral, jaw)
                native_paths = {
                    "rawGuardBoundaryNative": str(audit_dir / "critical-f126-raw-guard-boundary-native-1080x1920.png"),
                    "opaqueMaskNative": str(audit_dir / "critical-f126-opaque-mask-native-1080x1920.png"),
                    "outputNative": str(audit_dir / "critical-f126-v21-output-native-1080x1920.png"),
                    "outputGuardBoundaryNative": str(audit_dir / "critical-f126-v21-output-guard-boundary-native-1080x1920.png"),
                }
                mask_rgb = cv2.cvtColor(mask, cv2.COLOR_GRAY2BGR)
                for panel, path in ((raw_overlay, native_paths["rawGuardBoundaryNative"]), (mask_rgb, native_paths["opaqueMaskNative"]), (anonymized, native_paths["outputNative"]), (overlay, native_paths["outputGuardBoundaryNative"])):
                    if not cv2.imwrite(path, panel):
                        raise RuntimeError(f"cannot write native audit: {path}")
                native = native_paths
    finally:
        raw_cap.release()
        out_cap.release()
    if not native:
        raise RuntimeError("did not write f126 native guard audit")
    return {"allFrameGuardBoundaryGrids": grids, "f126Native": native}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--vision-detector", type=Path, required=True)
    parser.add_argument("--yunet-model", type=Path, required=True)
    parser.add_argument("--vision-geometry", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--stats", type=Path, required=True)
    parser.add_argument("--audit-dir", type=Path, required=True)
    args = parser.parse_args()

    if args.source.name != EXPECTED_SOURCE_BASENAME or sha256(args.source) != EXPECTED_SOURCE_SHA256:
        raise SystemExit("source is not the locked raw P06 AR019 authority")
    for path, label in ((args.output, "output"), (args.stats, "stats"), (args.vision_geometry, "Vision geometry")):
        require_new(path, label)
    if args.audit_dir.exists():
        raise SystemExit(f"refusing to overwrite audit directory: {args.audit_dir}")
    if not args.vision_detector.is_file() or not args.yunet_model.is_file():
        raise SystemExit("missing Vision or YuNet detector input")

    vision_faces = run_vision_geometry(args.source, args.vision_detector, args.vision_geometry)
    cap = cv2.VideoCapture(str(args.source))
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = cap.get(cv2.CAP_PROP_FPS)
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    if (width, height, round(fps), total) != (EXPECTED_WIDTH, EXPECTED_HEIGHT, EXPECTED_FPS, EXPECTED_FRAMES):
        raise RuntimeError("raw video contract changed after Vision detection")
    cv2.setNumThreads(1)
    yunet = cv2.FaceDetectorYN.create(str(args.yunet_model), "", (width, height), 0.55, 0.3, 5000)
    temporary = args.output.with_name(args.output.stem + ".temporary-video-only.mp4")
    writer = cv2.VideoWriter(str(temporary), cv2.VideoWriter_fourcc(*"mp4v"), fps, (width, height))
    if not writer.isOpened():
        raise RuntimeError("unable to create temporary output")

    records: list[dict[str, Any]] = []
    try:
        for index in range(total):
            ok, frame = cap.read()
            if not ok:
                raise RuntimeError(f"raw decode ended at frame {index}")
            _ok, raw = yunet.detect(frame)
            candidates = qualified_candidates(raw)
            matched = yunet_crosscheck(vision_faces[index], candidates, index)
            mask, oral_guard, jaw_guard, lower_edge = build_mask(frame.shape, vision_faces[index])
            oral_covered, oral_expected = mask_coverage(mask, oral_guard, FINAL_MASK_EROSION)
            jaw_covered, jaw_expected = mask_coverage(mask, jaw_guard, FINAL_MASK_EROSION)
            lower_min = round(float(vision_faces[index].jaw_bottom[1]) + 8)
            lower_max = round(float(vision_faces[index].jaw_bottom[1]) + 16)
            if oral_covered != oral_expected:
                raise RuntimeError(f"f{index:03d}: oral guard {oral_covered}/{oral_expected} is not inside eroded final mask")
            if jaw_covered != jaw_expected:
                raise RuntimeError(f"f{index:03d}: jaw-bottom 45px guard {jaw_covered}/{jaw_expected} is not inside eroded final mask")
            if not lower_min <= lower_edge <= lower_max:
                raise RuntimeError(f"f{index:03d}: lower edge {lower_edge} not in jaw+8..16 band")
            xs = np.clip(np.rint(matched.landmarks[:, 0]).astype(int), 0, width - 1)
            ys = np.clip(np.rint(matched.landmarks[:, 1]).astype(int), 0, height - 1)
            landmark_coverage = int(np.count_nonzero(mask[ys, xs] == 255))
            if landmark_coverage != 5:
                raise RuntimeError(f"f{index:03d}: matched YuNet facial landmarks are not fully opaque")
            writer.write(scrub_inside_opaque_mask(frame, mask))
            records.append({
                "frame": index,
                "candidateCount": len(candidates),
                "selectedCandidateSourceIndex": matched.source_index,
                "selectedBox": [round(value, 2) for value in matched.box],
                "selectedScore": round(matched.score, 6),
                "selectedLandmarks": [[round(float(x), 2), round(float(y), 2)] for x, y in matched.landmarks],
                "opaqueLandmarkCoverage": landmark_coverage,
                "oralGuardCoverage": oral_covered,
                "oralGuardExpected": oral_expected,
                "jawGuardCoverage": jaw_covered,
                "jawGuardExpected": jaw_expected,
                "jawBottom": [round(float(value), 2) for value in vision_faces[index].jaw_bottom],
                "lowerEdgeY": lower_edge,
                "visionBBox": [round(float(value), 2) for value in vision_faces[index].bbox],
                "mask": mask,
                "oralGuard": oral_guard,
                "jawGuard": jaw_guard,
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
    audit_files["guardBoundaryEvidence"] = render_guard_audits(args.source, args.output, records, args.audit_dir)
    compact_records = [{key: value for key, value in record.items() if key not in {"mask", "oralGuard", "jawGuard"}} for record in records]
    stats = {
        "version": "v21-vision-faceContour-outerLips-innerLips-jawBottom-opaque-control",
        "supersedes": "v20 invalid: f126 lower lip/open mouth/teeth exposed below a primary-only YuNet mask",
        "source": str(args.source),
        "sourceSha256": EXPECTED_SOURCE_SHA256,
        "visionGeometry": {"path": str(args.vision_geometry), "sha256": sha256(args.vision_geometry), "detector": "macOS Vision VNDetectFaceLandmarksRequest"},
        "maskContract": {
            "mode": "binary opaque Vision faceContour + hair-cap + oral guard + jaw-bottom guard",
            "oralGuard": f"outerLips/innerLips convex hull dilated {ORAL_GUARD_RADIUS}px inside an eroded final mask",
            "jawGuard": f"interior {JAW_GUARD_HEIGHT}px jaw-bottom region inside eroded final mask",
            "lowerEdge": f"Vision jawBottom + {LOWER_EDGE_OFFSET}px, constrained per frame to jaw+8..16",
            "processing": "241px Gaussian plus 120px coarse mosaic only where final binary mask equals 255",
        },
        "validation": {
            "frames": len(compact_records),
            "visionFullGeometryFrames": len(vision_faces),
            "matchedYuNetFaceFrames": len(compact_records),
            "oralGuardCoveredTotal": sum(record["oralGuardCoverage"] for record in compact_records),
            "oralGuardExpectedTotal": sum(record["oralGuardExpected"] for record in compact_records),
            "jawGuardCoveredTotal": sum(record["jawGuardCoverage"] for record in compact_records),
            "jawGuardExpectedTotal": sum(record["jawGuardExpected"] for record in compact_records),
            "allOralGuardsInsideErodedMask": all(record["oralGuardCoverage"] == record["oralGuardExpected"] for record in compact_records),
            "allJawGuardsInsideErodedMask": all(record["jawGuardCoverage"] == record["jawGuardExpected"] for record in compact_records),
            "allLowerEdgesInJawPlus8To16": all(round(record["jawBottom"][1] + 8) <= record["lowerEdgeY"] <= round(record["jawBottom"][1] + 16) for record in compact_records),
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
        "oral": f"{stats['validation']['oralGuardCoveredTotal']}/{stats['validation']['oralGuardExpectedTotal']}",
        "jaw": f"{stats['validation']['jawGuardCoveredTotal']}/{stats['validation']['jawGuardExpectedTotal']}",
        "audit": audit_files,
    }, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"FAIL: {error}", file=sys.stderr)
        raise
