#!/usr/bin/env python3
"""Compose a face-identity base with minimal eye/mouth expression ROIs.

This is deliberately a deterministic, fail-closed compositor for P07's opening
frame.  It never takes RGB pixels from the original source face: ``base`` is
the identity-preserving candidate and ``donor`` is the separately generated
expression candidate.  Only three landmark-bounded ROIs (two eyes and mouth)
may be blended from donor into base.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path
from typing import Any

import cv2
import numpy as np


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def highest_confidence_yunet_face(image: np.ndarray, model_path: Path) -> tuple[np.ndarray, np.ndarray, float]:
    detector = cv2.FaceDetectorYN.create(
        str(model_path),
        "",
        (image.shape[1], image.shape[0]),
        score_threshold=0.1,
        nms_threshold=0.3,
        top_k=5000,
    )
    _, faces = detector.detect(image)
    if faces is None or len(faces) == 0:
        raise RuntimeError("YuNet found no face")
    row = max(faces, key=lambda candidate: float(candidate[-1]))
    score = float(row[-1])
    bbox = np.array([row[0], row[1], row[0] + row[2], row[1] + row[3]], dtype=np.float32)
    points_5 = np.asarray(row[4:14], dtype=np.float32).reshape(5, 2)
    return bbox, points_5, score


def configure_facefusion(facefusion_app: Path) -> Any:
    sys.path.insert(0, str(facefusion_app))
    from facefusion import state_manager  # type: ignore[import-not-found]
    from facefusion.face_landmarker import detect_with_2dfan4  # type: ignore[import-not-found]

    state_manager.init_item("execution_device_ids", [0])
    state_manager.init_item("execution_providers", ["cpu"])
    state_manager.init_item("download_providers", ["github"])
    state_manager.init_item("face_landmarker_model", "2dfan4")
    return detect_with_2dfan4


def landmarks_68(
    image: np.ndarray,
    model_path: Path,
    detect_with_2dfan4: Any,
) -> tuple[np.ndarray, float, np.ndarray, float]:
    bbox, points_5, detection_score = highest_confidence_yunet_face(image, model_path)
    points_68, landmark_score = detect_with_2dfan4(image, bbox, 0)
    if points_68 is None or len(points_68) != 68:
        raise RuntimeError("2dfan4 did not return 68 landmarks")
    return np.asarray(points_68, dtype=np.float32), float(landmark_score), points_5, detection_score


def clamp_roi(mask: np.ndarray, x0: float, y0: float, x1: float, y1: float) -> np.ndarray:
    allowed = np.zeros_like(mask)
    height, width = mask.shape
    left = max(0, int(np.floor(x0)))
    top = max(0, int(np.floor(y0)))
    right = min(width, int(np.ceil(x1)))
    bottom = min(height, int(np.ceil(y1)))
    if left >= right or top >= bottom:
        raise RuntimeError("computed an empty ROI")
    allowed[top:bottom, left:right] = 1.0
    return mask * allowed


def eye_mask(
    base_points: np.ndarray,
    donor_points: np.ndarray,
    eye_slice: slice,
    interocular_distance: float,
    shape: tuple[int, int],
) -> tuple[np.ndarray, dict[str, float]]:
    height, width = shape
    base_eye = base_points[eye_slice]
    donor_eye = donor_points[eye_slice]
    union = np.vstack((base_eye, donor_eye))
    raw = np.zeros((height, width), dtype=np.uint8)
    hull = cv2.convexHull(np.round(union).astype(np.int32))
    cv2.fillConvexPoly(raw, hull, 255)

    eye_width = max(float(np.linalg.norm(base_eye[0] - base_eye[3])), 1.0)
    dilation_radius = max(4, int(round(0.075 * interocular_distance)))
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * dilation_radius + 1, 2 * dilation_radius + 1))
    raw = cv2.dilate(raw, kernel)
    raw = clamp_roi(
        raw.astype(np.float32) / 255.0,
        float(np.min(base_eye[:, 0]) - 0.18 * eye_width),
        float(np.min(base_eye[:, 1]) - 0.25 * eye_width),
        float(np.max(base_eye[:, 0]) + 0.18 * eye_width),
        float(np.max(base_eye[:, 1]) + 0.35 * eye_width),
    )
    sigma = max(1, int(round(0.020 * interocular_distance)))
    feathered = cv2.GaussianBlur(raw, (0, 0), sigmaX=sigma, sigmaY=sigma)
    feathered = np.clip(feathered * (raw > 0), 0.0, 1.0)
    return feathered, {
        "eye_width": eye_width,
        "dilation_radius": float(dilation_radius),
        "feather_sigma": float(sigma),
    }


def mouth_mask(
    base_points: np.ndarray,
    donor_points: np.ndarray,
    interocular_distance: float,
    shape: tuple[int, int],
) -> tuple[np.ndarray, dict[str, float]]:
    height, width = shape
    base_mouth = base_points[48:60]
    donor_mouth = donor_points[48:60]
    union = np.vstack((base_mouth, donor_mouth))
    raw = np.zeros((height, width), dtype=np.uint8)
    hull = cv2.convexHull(np.round(union).astype(np.int32))
    cv2.fillConvexPoly(raw, hull, 255)

    mouth_width = max(float(np.linalg.norm(base_points[54] - base_points[48])), 1.0)
    dilation_radius = max(4, int(round(0.060 * interocular_distance)))
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * dilation_radius + 1, 2 * dilation_radius + 1))
    raw = cv2.dilate(raw, kernel)
    raw = clamp_roi(
        raw.astype(np.float32) / 255.0,
        float(np.min(base_mouth[:, 0]) - 0.12 * mouth_width),
        float(np.min(base_mouth[:, 1]) - 0.10 * interocular_distance),
        float(np.max(base_mouth[:, 0]) + 0.12 * mouth_width),
        float(np.max(base_mouth[:, 1]) + 0.10 * interocular_distance),
    )
    sigma = max(1, int(round(0.018 * interocular_distance)))
    feathered = cv2.GaussianBlur(raw, (0, 0), sigmaX=sigma, sigmaY=sigma)
    feathered = np.clip(feathered * (raw > 0), 0.0, 1.0)
    return feathered, {
        "mouth_width": mouth_width,
        "dilation_radius": float(dilation_radius),
        "feather_sigma": float(sigma),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", type=Path, required=True)
    parser.add_argument("--donor", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--mask-output", type=Path, required=True)
    parser.add_argument("--audit-json", type=Path, required=True)
    parser.add_argument("--facefusion-app", type=Path, required=True)
    parser.add_argument("--yunet-model", type=Path, required=True)
    parser.add_argument("--minimum-landmark-score", type=float, default=0.70)
    parser.add_argument("--maximum-stable-rms", type=float, default=2.5)
    parser.add_argument("--maximum-support-ratio", type=float, default=0.015)
    parser.add_argument(
        "--regions",
        nargs="+",
        choices=("left-eye", "right-eye", "mouth"),
        default=("left-eye", "right-eye", "mouth"),
        help="expression ROIs to blend; default retains the v10a three-ROI plan",
    )
    parser.add_argument(
        "--registration",
        choices=("yunet-5", "right-eye"),
        default="yunet-5",
        help="global five-point registration or localized right-eye translation",
    )
    args = parser.parse_args()

    if any(path.exists() for path in (args.output, args.mask_output, args.audit_json)):
        raise RuntimeError("refusing to overwrite an existing output or audit artifact")
    if not args.facefusion_app.is_dir() or not args.yunet_model.is_file():
        raise RuntimeError("FaceFusion app or YuNet model is unavailable")

    base = cv2.imread(str(args.base), cv2.IMREAD_COLOR)
    donor = cv2.imread(str(args.donor), cv2.IMREAD_COLOR)
    if base is None or donor is None:
        raise RuntimeError("base or donor image could not be read")
    if base.shape != donor.shape or base.ndim != 3 or base.shape[2] != 3:
        raise RuntimeError("base and donor must be equal-size 3-channel images")

    detect_with_2dfan4 = configure_facefusion(args.facefusion_app)
    base_68, base_score, base_5, base_detection_score = landmarks_68(base, args.yunet_model, detect_with_2dfan4)
    donor_68, donor_score, donor_5, donor_detection_score = landmarks_68(donor, args.yunet_model, detect_with_2dfan4)
    if base_score < args.minimum_landmark_score or donor_score < args.minimum_landmark_score:
        raise RuntimeError(f"2dfan4 score below threshold: base={base_score:.6f}, donor={donor_score:.6f}")

    # Whole-face 68-point geometry legitimately changes when identity changes,
    # so it cannot be the registration target.  The default uses YuNet's five
    # shared spatial anchors.  A right-eye-only edit may instead use a local
    # translation, but only when the caller selects that one ROI.
    if args.registration == "yunet-5":
        affine, inliers = cv2.estimateAffinePartial2D(
            donor_5,
            base_5,
            method=cv2.LMEDS,
            refineIters=10,
        )
        if affine is None or inliers is None:
            raise RuntimeError("could not calculate a stable donor-to-base affine alignment")
        aligned_donor_5 = cv2.transform(donor_5.reshape(1, -1, 2), affine).reshape(-1, 2)
        anchor_errors = np.linalg.norm(aligned_donor_5 - base_5, axis=1)
        anchor_rms = float(np.sqrt(np.mean(anchor_errors**2)))
    else:
        if tuple(args.regions) != ("right-eye",):
            raise RuntimeError("right-eye registration is only permitted for a right-eye-only edit")
        eye_shift = np.mean(base_68[42:48], axis=0) - np.mean(donor_68[42:48], axis=0)
        affine = np.array([[1.0, 0.0, eye_shift[0]], [0.0, 1.0, eye_shift[1]]], dtype=np.float32)
        inliers = np.ones((6, 1), dtype=np.uint8)
        anchor_errors = np.linalg.norm(
            cv2.transform(donor_68[42:48].reshape(1, -1, 2), affine).reshape(-1, 2) - base_68[42:48],
            axis=1,
        )
        anchor_rms = float(np.sqrt(np.mean(anchor_errors**2)))
        aligned_donor_5 = cv2.transform(donor_5.reshape(1, -1, 2), affine).reshape(-1, 2)
    aligned_donor_68 = cv2.transform(donor_68.reshape(1, -1, 2), affine).reshape(-1, 2)
    if anchor_rms > args.maximum_stable_rms:
        raise RuntimeError(f"five-point anchor RMS {anchor_rms:.4f}px exceeds {args.maximum_stable_rms:.4f}px")

    height, width = base.shape[:2]
    aligned_donor = cv2.warpAffine(
        donor,
        affine,
        (width, height),
        flags=cv2.INTER_LINEAR,
        borderMode=cv2.BORDER_REPLICATE,
    )
    left_center = np.mean(base_68[36:42], axis=0)
    right_center = np.mean(base_68[42:48], axis=0)
    interocular_distance = float(np.linalg.norm(left_center - right_center))
    if interocular_distance <= 1.0:
        raise RuntimeError("invalid interocular distance")

    selected_regions = tuple(args.regions)
    empty = np.zeros((height, width), dtype=np.float32)
    left_eye, left_eye_meta = (
        eye_mask(base_68, aligned_donor_68, slice(36, 42), interocular_distance, (height, width))
        if "left-eye" in selected_regions
        else (empty.copy(), {"selected": False})
    )
    right_eye, right_eye_meta = (
        eye_mask(base_68, aligned_donor_68, slice(42, 48), interocular_distance, (height, width))
        if "right-eye" in selected_regions
        else (empty.copy(), {"selected": False})
    )
    mouth, mouth_meta = (
        mouth_mask(base_68, aligned_donor_68, interocular_distance, (height, width))
        if "mouth" in selected_regions
        else (empty.copy(), {"selected": False})
    )
    pairwise_overlap = {
        "left_right": int(np.count_nonzero((left_eye > 0) & (right_eye > 0))),
        "left_mouth": int(np.count_nonzero((left_eye > 0) & (mouth > 0))),
        "right_mouth": int(np.count_nonzero((right_eye > 0) & (mouth > 0))),
    }
    if any(pairwise_overlap.values()):
        raise RuntimeError(f"expression ROIs overlap: {pairwise_overlap}")

    alpha = np.maximum.reduce((left_eye, right_eye, mouth))
    support = alpha > 0
    support_ratio = float(np.count_nonzero(support) / alpha.size)
    if support_ratio >= args.maximum_support_ratio:
        raise RuntimeError(
            f"expression support ratio {support_ratio:.6f} exceeds {args.maximum_support_ratio:.6f}"
        )
    output = np.rint(alpha[:, :, None] * aligned_donor + (1.0 - alpha[:, :, None]) * base).astype(np.uint8)
    outside_change_count = int(np.count_nonzero(np.any(output != base, axis=2) & ~support))
    if outside_change_count:
        raise RuntimeError(f"deterministic blend changed {outside_change_count} pixels outside alpha support")

    args.output.parent.mkdir(parents=True, exist_ok=True)
    if not cv2.imwrite(str(args.output), output):
        raise RuntimeError("failed to write composite output")
    if not cv2.imwrite(str(args.mask_output), np.rint(alpha * 255.0).astype(np.uint8)):
        raise RuntimeError("failed to write alpha mask")

    audit = {
        "schema": "p07-identity-expression-composite-v1",
        "base": {"path": str(args.base), "sha256": sha256(args.base)},
        "donor": {"path": str(args.donor), "sha256": sha256(args.donor)},
        "output": {"path": str(args.output), "sha256": sha256(args.output)},
        "mask": {"path": str(args.mask_output), "sha256": sha256(args.mask_output)},
        "image": {"width": width, "height": height, "channels": 3},
        "yunet": {
            "base_detection_score": base_detection_score,
            "donor_detection_score": donor_detection_score,
            "base_points_5": base_5.tolist(),
            "donor_points_5": donor_5.tolist(),
        },
        "landmarks": {
            "base_score": base_score,
            "donor_score": donor_score,
            "alignment_source": args.registration,
            "anchor_rms_px": anchor_rms,
            "anchor_errors_px": anchor_errors.tolist(),
            "anchor_inliers": int(np.count_nonzero(inliers)),
            "base_68": base_68.tolist(),
            "donor_68": donor_68.tolist(),
            "aligned_donor_68": aligned_donor_68.tolist(),
        },
        "masks": {
            "selected_regions": selected_regions,
            "interocular_distance": interocular_distance,
            "support_pixels": int(np.count_nonzero(support)),
            "support_ratio": support_ratio,
            "pairwise_overlap_pixels": pairwise_overlap,
            "left_eye": left_eye_meta,
            "right_eye": right_eye_meta,
            "mouth": mouth_meta,
        },
        "invariants": {
            "outside_alpha_change_pixels": outside_change_count,
            "source_rgb_pixels_used": False,
            "base_rgb_pixels_preserved_when_alpha_zero": outside_change_count == 0,
        },
        "affine_donor_to_base": affine.tolist(),
    }
    args.audit_json.write_text(json.dumps(audit, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(audit, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
