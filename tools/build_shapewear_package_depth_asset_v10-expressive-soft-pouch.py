#!/usr/bin/env python3
"""Build a visibly flexible v10 shapewear-pouch camera-Z asset locally.

V10 is a one-piece, watertight Blender shell for the moving presentation beats.
It increases the *modelled* side-wave, asymmetric squeeze and vertical fold
channels of v9 without adding a separate rim, label, base bar or planar card.
All outputs are local camera-Z still assets; no image/video generation API is
called and no colour video is made.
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


HERE = Path(__file__).resolve().parent
V9_BUILDER = HERE / "build_shapewear_package_depth_asset_v9_soft_pouch.py"
SPEC = importlib.util.spec_from_file_location("shapewear_v9_builder", V9_BUILDER)
if SPEC is None or SPEC.loader is None:
    raise RuntimeError(f"Cannot load local v9 builder: {V9_BUILDER}")
v9 = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(v9)
base = v9.base


def gaussian(value: float, centre: float, width: float) -> float:
    return math.exp(-((value - centre) / width) ** 2)


def row_outline_v10(zn: float) -> tuple[float, float]:
    """Make the integrated film silhouette visibly soft at presentation scale."""
    shape_zn = max(zn, -0.38)
    half_width = 1.225
    scale = 1.0
    scale -= 0.092 * gaussian(shape_zn, 0.73, 0.115)  # soft shoulder pinch
    scale += 0.035 * gaussian(shape_zn, 0.26, 0.235)  # filled middle
    scale -= 0.060 * gaussian(shape_zn, -0.43, 0.205)  # local lower squeeze
    scale += 0.018 * math.sin(3.10 * math.pi * shape_zn + 0.38)
    scale += 0.010 * math.sin(6.40 * math.pi * shape_zn - 0.76)
    centre = 0.034 * math.sin(2.05 * math.pi * shape_zn - 0.18)
    centre += 0.026 * gaussian(shape_zn, -0.34, 0.19)
    centre -= 0.014 * gaussian(shape_zn, 0.60, 0.15)
    return half_width * scale, centre


def shell_z_v10(xn: float, zn: float, half_height: float) -> float:
    """Retain non-ruler-straight seal/boundary without a bottom depth band."""
    z = zn * half_height
    if zn > 0.88:
        top_weight = (zn - 0.88) / 0.12
        z += top_weight * (
            -0.035 * (1.0 - xn * xn)
            + 0.015 * math.sin(2.7 * math.pi * xn + 0.24)
        )
    # Apply bottom variation only to the one raster boundary row.  Spreading a
    # wrinkle vertically would create the prohibited horizontal base band.
    if zn < -0.995:
        z += 0.018 * (1.0 - xn * xn)
        z += 0.010 * math.sin(3.25 * math.pi * xn - 0.51)
    return z


def shell_y_v10(xn: float, zn: float, front: bool) -> float:
    """A bolder, asymmetric flexible-film volume from one continuous shell."""
    edge_x = max(0.0, 1.0 - abs(xn) ** 2.25)
    top_seal = gaussian(zn, 0.935, 0.060)
    top_body = 1.0 - 0.76 * top_seal

    broad_fill = 0.245 * (edge_x ** 0.78) * top_body
    # These are vertical fold valleys/ridges rather than horizontal bands.
    outer_centre = 0.900 + 0.030 * math.sin(1.85 * math.pi * zn + 0.52)
    inner_centre = 0.710 + 0.040 * math.sin(1.36 * math.pi * zn - 0.28)
    ridge_centre = 0.812 + 0.028 * math.sin(1.58 * math.pi * zn + 0.78)
    outer_fold = 0.132 * gaussian(abs(xn), outer_centre, 0.055)
    inner_fold = 0.094 * gaussian(abs(xn), inner_centre, 0.064)
    fold_ridge = 0.054 * gaussian(abs(xn), ridge_centre, 0.040)

    # Two local compression channels give the front a real soft-film reading
    # in a depth map.  Both vary across x and z, so neither forms a whole-row
    # stripe at the base after downsampling.
    left_compression = 0.060 * gaussian(xn, -0.27, 0.120) * gaussian(zn, 0.18, 0.28)
    right_compression = 0.046 * gaussian(xn, 0.30, 0.095) * gaussian(zn, -0.22, 0.22)
    diagonal_wrinkle = (
        0.038
        * math.sin(10.4 * xn + 5.6 * zn + 0.70)
        * gaussian(abs(xn), 0.47, 0.30)
        * gaussian(zn, 0.28, 0.34)
    )
    top_crease = 0.066 * gaussian(zn, 0.815, 0.033) * (0.22 + 0.78 * edge_x)

    if front:
        outward = 0.112 + broad_fill - outer_fold - inner_fold + fold_ridge
        outward -= left_compression + right_compression + top_crease
        outward += diagonal_wrinkle
        outward = outward * (1.0 - 0.70 * top_seal) + 0.055 * top_seal
        return -outward

    rear_fill = 0.095 * (edge_x ** 0.98) * top_body
    rear = 0.108 + rear_fill
    rear += 0.015 * math.sin(7.8 * xn - 0.32) * gaussian(zn, -0.28, 0.42) * edge_x
    rear = rear * (1.0 - 0.70 * top_seal) + 0.056 * top_seal
    return rear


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


def rewrite_v10_metadata(path: Path) -> None:
    metadata = json.loads(path.read_text(encoding="utf-8"))
    metadata["kind"] = "local_blender_shapewear_package_3d_depth_asset_v10_expressive_soft_pouch"
    metadata["status"] = "PENDING_168PX_PIXEL_ACCEPTANCE"
    metadata["supersedesWithoutOverwrite"] = "shapewear-package-3d-v9-soft-pouch-r6"
    metadata["builderScript"] = "tools/build_shapewear_package_depth_asset_v10-expressive-soft-pouch.py"
    metadata["builderScriptSha256"] = sha256(Path(__file__))
    metadata["baseRasterBuilder"] = str(v9.BASE_BUILDER.relative_to(Path.cwd()))
    metadata["baseRasterBuilderSha256"] = sha256(v9.BASE_BUILDER)
    metadata["visualPurpose"] = (
        "moving presentation and handheld depth beats requiring visibly flexible "
        "film deformation at final composite scale"
    )
    metadata["geometry"]["components"] = [
        "single rounded continuously closed front/rear shell",
        "broad central fill plus asymmetric local squeeze channels",
        "two tall fold valleys and a ridge on each side",
        "non-straight side silhouette with shoulder pinch and lower local tuck",
        "top heat seal compressed into the same shell",
        "bottom closure represented only by shell thickness and irregular alpha boundary",
        "no separate rim, label, panel, plinth or hard rectangular body",
    ]
    metadata["geometry"]["explicitlyAbsent"] = [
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
        "bottomBandRule": "no coherent full-width vertical depth transition in the bottom 28 percent, excluding the final alpha edge",
        "sideViewRule": "all views must retain visible flexible-film silhouette and non-trivial side-fold depth at final composite scale",
        "verticalOrientation": "top-left raster buffer is flipped exactly once before Blender bottom-up image write",
    }
    path.write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main() -> int:
    base.PACKAGE_COLLECTION = "SHAPEWEAR-PACKAGE-3D-V10-EXPRESSIVE-SOFT-POUCH"
    base.row_outline = row_outline_v10
    base.shell_z = shell_z_v10
    base.shell_y = shell_y_v10
    base.write_z_card = v9.write_z_card_v9
    result = base.main()
    rewrite_v10_metadata(metadata_path_from_argv())
    return result


if __name__ == "__main__":
    raise SystemExit(main())
