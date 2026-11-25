#!/usr/bin/env python3
"""Pixel-accept v9 camera-Z cards at their 168 px composite width."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import cv2
import numpy as np


VIEWS = ("front", "left-three-quarter", "right-three-quarter")


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def resize_like_compositor(card: np.ndarray, target_width: int) -> tuple[np.ndarray, np.ndarray]:
    depth = card[:, :, 0].astype(np.float32) / 65535.0
    alpha = card[:, :, 3].astype(np.float32) / 65535.0
    ys, xs = np.where(alpha > 0.02)
    padding = 3
    x0, x1 = max(0, int(xs.min()) - padding), min(card.shape[1], int(xs.max()) + 1 + padding)
    y0, y1 = max(0, int(ys.min()) - padding), min(card.shape[0], int(ys.max()) + 1 + padding)
    target_height = round((y1 - y0) * target_width / (x1 - x0))
    return (
        cv2.resize(depth[y0:y1, x0:x1], (target_width, target_height), interpolation=cv2.INTER_CUBIC),
        cv2.resize(alpha[y0:y1, x0:x1], (target_width, target_height), interpolation=cv2.INTER_CUBIC),
    )


def bottom_band_metrics(depth: np.ndarray, alpha: np.ndarray) -> dict[str, float | int | bool]:
    height = depth.shape[0]
    records: list[dict[str, float | int]] = []
    for row in range(int(height * 0.72) + 1, height - 5):
        valid = (alpha[row] > 0.95) & (alpha[row - 1] > 0.95)
        xs = np.where(valid)[0]
        if xs.size < 50:
            continue
        trim = max(2, int((int(xs.max()) - int(xs.min())) * 0.05))
        valid[: int(xs.min()) + trim] = False
        valid[int(xs.max()) - trim + 1 :] = False
        delta = depth[row, valid] - depth[row - 1, valid]
        records.append(
            {
                "row": row,
                "medianAbsAdjacentRowDelta": float(np.median(np.abs(delta))),
                "coherentSignedCoverage": float(max(np.mean(delta > 0.0015), np.mean(delta < -0.0015))),
                "strongDeltaCoverage": float(np.mean(np.abs(delta) > 0.0030)),
                "medianSignedDelta": float(np.median(delta)),
                "p90AbsDelta": float(np.quantile(np.abs(delta), 0.90)),
            }
        )
    if not records:
        raise RuntimeError("No valid bottom-zone rows for pixel acceptance")
    strongest = max(records, key=lambda item: float(item["medianAbsAdjacentRowDelta"]))
    band = (
        float(strongest["medianAbsAdjacentRowDelta"]) >= 0.0025
        and float(strongest["coherentSignedCoverage"]) >= 0.70
    )
    return {**strongest, "fullWidthBottomBandDetected": band}


def horizontal_profile_metrics(depth: np.ndarray, alpha: np.ndarray) -> dict[str, float | int]:
    height = depth.shape[0]
    start, end = int(height * 0.34), int(height * 0.70)
    body = np.where(alpha[start:end] > 0.95, depth[start:end], np.nan)
    with np.errstate(all="ignore"):
        profile = np.nanmedian(body, axis=0)
    valid = np.isfinite(profile)
    xs = np.where(valid)[0]
    lo, hi = int(xs.min()), int(xs.max())
    gradient = np.abs(np.diff(profile))
    side_span = int((hi - lo) * 0.35)
    return {
        "bodyProfileP5P95Range": float(np.nanquantile(profile, 0.95) - np.nanquantile(profile, 0.05)),
        "leftSideGradientColumnsOver0_004": int(np.count_nonzero(gradient[lo : lo + side_span] > 0.004)),
        "rightSideGradientColumnsOver0_004": int(np.count_nonzero(gradient[hi - side_span : hi] > 0.004)),
        "maxHorizontalGradient": float(np.nanmax(gradient)),
    }


def run(asset_dir: Path, output: Path, target_width: int) -> dict[str, object]:
    views: list[dict[str, object]] = []
    overall = True
    for view in VIEWS:
        z_path = asset_dir / f"package-{view}-z-depth.png"
        beauty_path = asset_dir / f"package-{view}-beauty.png"
        card = cv2.imread(str(z_path), cv2.IMREAD_UNCHANGED)
        beauty = cv2.imread(str(beauty_path), cv2.IMREAD_UNCHANGED)
        if card is None or beauty is None:
            raise FileNotFoundError(f"Missing v9 card or beauty inspection render for {view}")
        if card.shape != (720, 720, 4) or card.dtype != np.uint16:
            raise RuntimeError(f"{view} is not 720x720 16-bit RGBA")
        rgb_equal = bool(
            np.array_equal(card[:, :, 0], card[:, :, 1])
            and np.array_equal(card[:, :, 1], card[:, :, 2])
        )
        alpha_values = np.unique(card[:, :, 3]).tolist()
        z_alpha = card[:, :, 3] > 1000
        beauty_alpha = beauty[:, :, 3] > 1000
        alpha_iou = float(np.count_nonzero(z_alpha & beauty_alpha) / np.count_nonzero(z_alpha | beauty_alpha))
        depth, alpha = resize_like_compositor(card, target_width)
        bottom = bottom_band_metrics(depth, alpha)
        profile = horizontal_profile_metrics(depth, alpha)
        support = depth[alpha > 0.95]
        p2_p98 = float(np.quantile(support, 0.98) - np.quantile(support, 0.02))
        side_pass = True
        if view != "front":
            side_pass = (
                p2_p98 >= 0.25
                and float(profile["bodyProfileP5P95Range"]) >= 0.25
                and int(profile["leftSideGradientColumnsOver0_004"]) >= 2
                and int(profile["rightSideGradientColumnsOver0_004"]) >= 2
            )
        passed = (
            rgb_equal
            and alpha_values == [0, 65535]
            and alpha_iou >= 0.98
            and not bool(bottom["fullWidthBottomBandDetected"])
            and side_pass
        )
        overall = overall and passed
        views.append(
            {
                "view": view,
                "status": "PASS" if passed else "FAIL",
                "zDepth": str(z_path),
                "zDepthSha256": sha256(z_path),
                "sourceProfile": {"shape": list(card.shape), "dtype": str(card.dtype)},
                "rgbChannelsIdentical": rgb_equal,
                "alphaValues": alpha_values,
                "beautyAlphaIoU": alpha_iou,
                "resizedProfile": {"width": target_width, "height": int(depth.shape[0])},
                "bottomBand": bottom,
                "depthP2P98Range": p2_p98,
                "horizontalBodyProfile": profile,
                "sideThicknessAndFoldsPass": side_pass,
            }
        )
    result: dict[str, object] = {
        "kind": "v9_soft_pouch_camera_z_pixel_acceptance",
        "status": "PASS" if overall else "FAIL",
        "assetDirectory": str(asset_dir),
        "targetCompositeWidth": target_width,
        "thresholds": {
            "bottomBand": "FAIL only when median adjacent-row depth delta >= 0.0025 and same-signed coverage >= 0.70",
            "sideViewDepthP2P98Minimum": 0.25,
            "sideViewBodyProfileP5P95Minimum": 0.25,
            "beautyAlphaIoUMinimum": 0.98,
        },
        "views": views,
    }
    output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if not overall:
        raise RuntimeError(f"V9 pixel acceptance failed; see {output}")
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--asset-dir", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--target-width", type=int, default=168)
    args = parser.parse_args()
    if args.output.exists():
        raise FileExistsError(f"Versioned validation output exists: {args.output}")
    result = run(args.asset_dir, args.output, args.target_width)
    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
