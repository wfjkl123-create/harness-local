#!/usr/bin/env python3
"""Build v9 soft-pouch camera-Z assets without a horizontal bottom depth band.

This local Blender wrapper reuses the proven watertight raster/export machinery
from the versioned v8 builder but replaces the pouch surface function.  V9's
body volume is predominantly horizontal (side folds + central bulge); it does
not decay toward the bottom, so no complete horizontal Z band is introduced.
"""

from __future__ import annotations
# BLOCKED-LOCAL-VIDEO-MODEL（2026-11-26 用户明令）：禁止在本地生成深度视频。
# 深度视频一律在 LibTV 画布点“深度动作捕捉”生成，见 docs/rules/production-lessons.md 第 3 条。
import sys as _blocked_sys
_blocked_sys.exit("已禁用：禁止本地生成深度视频，改用 LibTV。见 docs/rules/production-lessons.md 第 3 条。")


import hashlib
import importlib.util
import json
import math
from pathlib import Path
import sys

import numpy as np


HERE = Path(__file__).resolve().parent
BASE_BUILDER = HERE / "build_shapewear_package_depth_asset_v8_soft_pouch.py"
SPEC = importlib.util.spec_from_file_location("shapewear_v8_base", BASE_BUILDER)
if SPEC is None or SPEC.loader is None:
    raise RuntimeError(f"Cannot load local base builder: {BASE_BUILDER}")
base = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(base)


def gaussian(value: float, centre: float, width: float) -> float:
    return math.exp(-((value - centre) / width) ** 2)


def row_outline_v9(zn: float) -> tuple[float, float]:
    """Soft side silhouette with no abrupt whole-row narrowing at the base."""
    # Hold the lowest 27 percent at one cross-section.  Any row-wise width
    # change here becomes a coherent camera-Z transition after yaw rotation.
    shape_zn = max(zn, -0.45)
    half_width = 1.225
    scale = 1.0
    scale -= 0.050 * gaussian(shape_zn, 0.77, 0.105)
    scale += 0.018 * gaussian(shape_zn, 0.34, 0.26)
    # A broad lower-body tuck, not a narrow bottom-edge pinch.  The latter
    # becomes a horizontal camera-Z band after a three-quarter rotation.
    scale -= 0.036 * gaussian(shape_zn, -0.62, 0.235)
    scale += 0.010 * gaussian(shape_zn, -0.24, 0.28)
    scale += 0.0065 * math.sin(2.45 * math.pi * shape_zn + 0.42)
    centre = 0.012 * math.sin(2.15 * math.pi * shape_zn - 0.32)
    centre += 0.008 * gaussian(shape_zn, -0.50, 0.22)
    return half_width * scale, centre


def shell_z_v9(xn: float, zn: float, half_height: float) -> float:
    """Keep bottom irregularity on the boundary row, never in the body rows."""
    z = zn * half_height
    if zn > 0.88:
        top_weight = (zn - 0.88) / 0.12
        z += top_weight * (
            -0.026 * (1.0 - xn * xn)
            + 0.009 * math.sin(2.3 * math.pi * xn + 0.30)
        )
    # With nz=91 only the last sampled boundary row reaches this condition.
    # V8 spread the displacement over the lowest 12 percent of the shell,
    # turning the outline wave into a complete horizontal camera-Z band.
    if zn < -0.995:
        z += 0.014 * (1.0 - xn * xn)
        z += 0.005 * math.sin(2.7 * math.pi * xn - 0.55)
    return z


def shell_y_v9(xn: float, zn: float, front: bool) -> float:
    """Signed v9 shell depth with no bottom-directed vertical envelope."""
    edge_x = max(0.0, 1.0 - abs(xn) ** 2.35)

    # Only the top heat seal compresses the volume.  There is deliberately no
    # abs(zn)-based bottom decay: that decay was the source of the rejected
    # full-width horizontal Z band in v8.
    top_seal = gaussian(zn, 0.935, 0.060)
    top_body = 1.0 - 0.78 * top_seal

    # Wide, soft central fill persists unchanged to the bottom boundary.  No
    # periodic vertical term is allowed: even a slow one can become a visible
    # full-width row after percentile-normalised camera-Z encoding.
    broad_fill = 0.185 * (edge_x ** 0.88) * top_body

    # Two distinct, mostly vertical side-fold valleys with a separating ridge.
    # Their centres wander slightly so neither side reads as a machined edge.
    outer_centre = 0.905 + 0.014 * math.sin(1.8 * math.pi * zn + 0.45)
    inner_centre = 0.742 + 0.017 * math.sin(1.45 * math.pi * zn - 0.30)
    ridge_centre = 0.827 + 0.012 * math.sin(1.60 * math.pi * zn + 0.80)
    outer_fold = 0.086 * gaussian(abs(xn), outer_centre, 0.050)
    inner_fold = 0.055 * gaussian(abs(xn), inner_centre, 0.067)
    fold_ridge = 0.036 * gaussian(abs(xn), ridge_centre, 0.042)

    # No lower-body Z wrinkle is permitted.  Even two individually local
    # wrinkles can align in phase after downsampling and form a full-width row.
    upper_wrinkle = (
        0.020
        * math.sin(9.2 * xn + 0.85)
        * gaussian(zn, 0.67, 0.14)
        * edge_x
    )
    top_crease = 0.052 * gaussian(zn, 0.820, 0.032) * (0.22 + 0.78 * edge_x)

    if front:
        outward = 0.108 + broad_fill - outer_fold - inner_fold + fold_ridge
        outward -= top_crease
        outward += upper_wrinkle
        outward = outward * (1.0 - 0.70 * top_seal) + 0.053 * top_seal
        return -outward

    rear_fill = 0.076 * (edge_x ** 1.06) * top_body
    rear = 0.108 + rear_fill
    rear += 0.006 * math.sin(7.2 * xn - 0.35) * gaussian(zn, -0.45, 0.38) * edge_x
    rear = rear * (1.0 - 0.70 * top_seal) + 0.055 * top_seal
    return rear


def write_z_card_v9(
    z_buffer: np.ndarray,
    output: Path,
    near: float,
    far: float,
) -> None:
    """Write camera-Z with transparent-edge RGB padding for clean resizing.

    Alpha remains the exact rasterized silhouette.  Only RGB outside Alpha is
    extended from the nearest covered depths.  This prevents transparent-zero
    RGB from bleeding into the pouch when depth and Alpha are resized apart.
    """
    height, width = z_buffer.shape
    covered = np.isfinite(z_buffer)
    normalised = np.zeros((height, width), dtype=np.float32)
    normalised[covered] = np.clip(
        (far - z_buffer[covered]) / max(1e-6, far - near), 0.0, 1.0
    )

    padded = normalised.copy()
    known = covered.copy()
    for _ in range(16):
        total = np.zeros_like(padded)
        count = np.zeros_like(padded, dtype=np.uint8)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)):
            shifted_values = np.roll(np.roll(padded, dy, axis=0), dx, axis=1)
            shifted_known = np.roll(np.roll(known, dy, axis=0), dx, axis=1)
            # Prevent np.roll wraparound from joining opposite image edges.
            if dy < 0:
                shifted_known[dy:, :] = False
            elif dy > 0:
                shifted_known[:dy, :] = False
            if dx < 0:
                shifted_known[:, dx:] = False
            elif dx > 0:
                shifted_known[:, :dx] = False
            total += shifted_values * shifted_known
            count += shifted_known.astype(np.uint8)
        new = (~known) & (count > 0)
        padded[new] = total[new] / count[new]
        known[new] = True

    rgba = np.zeros((height, width, 4), dtype=np.float32)
    rgba[:, :, 0:3] = padded[:, :, None]
    rgba[:, :, 3] = covered.astype(np.float32)
    image = base.bpy.data.images.new(
        f"Z-CARD | {output.stem}", width=width, height=height, alpha=True, float_buffer=True
    )
    # camera_z_buffer uses top-left image coordinates; Blender's image pixel
    # buffer is bottom-up.  Without this flip, the top heat seal is exported at
    # the bottom and is misread as a complete horizontal base/plinth.
    image.pixels = np.flipud(rgba).reshape(-1).tolist()
    image.filepath_raw = str(output)
    image.file_format = "PNG"
    image.save()
    base.bpy.data.images.remove(image)
    if not output.is_file():
        raise RuntimeError(f"Blender did not write v9 Z-depth card: {output}")


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def metadata_path_from_argv() -> Path:
    if "--metadata" not in sys.argv:
        raise RuntimeError("Missing --metadata argument")
    return Path(sys.argv[sys.argv.index("--metadata") + 1])


def rewrite_v9_metadata(path: Path) -> None:
    metadata = json.loads(path.read_text(encoding="utf-8"))
    metadata["kind"] = "local_blender_shapewear_package_3d_depth_asset_v9_soft_pouch"
    metadata["status"] = "PENDING_168PX_PIXEL_ACCEPTANCE"
    metadata["supersedesWithoutOverwrite"] = "shapewear-package-3d-v8-soft-pouch-r4"
    metadata["builderScript"] = "tools/build_shapewear_package_depth_asset_v9_soft_pouch.py"
    metadata["builderScriptSha256"] = sha256(Path(__file__))
    metadata["baseRasterBuilder"] = str(BASE_BUILDER.relative_to(Path.cwd()))
    metadata["baseRasterBuilderSha256"] = sha256(BASE_BUILDER)
    metadata["geometry"]["components"] = [
        "single rounded continuously closed front/rear shell",
        "central broad fill that does not decay toward the bottom",
        "two vertically readable fold valleys plus a ridge on each side",
        "slightly wandering fold centres and non-straight side silhouette",
        "top heat seal compressed into the same shell",
        "bottom closure represented only by shell thickness and irregular Alpha boundary",
        "no lower-body Z crease; bottom variation exists only in the final Alpha boundary",
    ]
    metadata["geometry"]["explicitlyAbsent"] = [
        "bottom-directed vertical fill envelope",
        "complete horizontal bottom crease",
        "horizontal bottom depth bar or plinth",
        "separate top or bottom geometry",
        "hard rectangular body",
        "front label block",
        "large oval",
        "billboard or texture-card geometry",
    ]
    metadata["pixelAcceptance"] = {
        "targetWidth": 168,
        "status": "PENDING",
        "bottomBandRule": "no coherent full-width vertical depth transition in the bottom 28 percent, excluding the final Alpha edge",
        "sideViewRule": "left/right three-quarter resized cards must retain non-trivial P2-P98 depth range and visible side-fold profile",
        "transparentRgbPaddingPixels": 16,
        "transparentRgbPaddingPurpose": "prevent zero-RGB outside Alpha from creating a false bottom band during separate depth/Alpha resize",
        "verticalOrientation": "top-left raster buffer is vertically flipped exactly once before Blender bottom-up image write",
    }
    path.write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main() -> int:
    base.PACKAGE_COLLECTION = "SHAPEWEAR-PACKAGE-3D-V9-SOFT-POUCH"
    base.row_outline = row_outline_v9
    base.shell_z = shell_z_v9
    base.shell_y = shell_y_v9
    base.write_z_card = write_z_card_v9
    result = base.main()
    rewrite_v9_metadata(metadata_path_from_argv())
    return result


if __name__ == "__main__":
    raise SystemExit(main())
