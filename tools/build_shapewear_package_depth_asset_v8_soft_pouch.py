#!/usr/bin/env python3
"""Build the versioned v8 soft-pouch camera-Z asset locally in Blender.

V8 deliberately uses one continuous watertight shell.  The top heat seal,
bottom fold, side gussets, broad fill and compression creases are deformations
of that shell; there are no separate bars, plinths, labels, ovals or cards.
The script performs no network request and creates no colour video.
"""

from __future__ import annotations
# BLOCKED-LOCAL-VIDEO-MODEL（2026-11-26 用户明令）：禁止在本地生成深度视频。
# 深度视频一律在 LibTV 画布点“深度动作捕捉”生成，见 docs/rules/production-lessons.md 第 3 条。
import sys as _blocked_sys
_blocked_sys.exit("已禁用：禁止本地生成深度视频，改用 LibTV。见 docs/rules/production-lessons.md 第 3 条。")


import argparse
import hashlib
import json
import math
from pathlib import Path
import struct
import sys

import bpy
import mathutils
import numpy as np


PACKAGE_COLLECTION = "SHAPEWEAR-PACKAGE-3D-V8-SOFT-POUCH"


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def look_at(obj: bpy.types.Object, target: tuple[float, float, float]) -> None:
    direction = mathutils.Vector(target) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def make_material(
    name: str,
    rgba: tuple[float, float, float, float],
    roughness: float,
) -> bpy.types.Material:
    material = bpy.data.materials.new(name)
    material.diffuse_color = rgba
    material.use_nodes = True
    bsdf = material.node_tree.nodes.get("Principled BSDF")
    if bsdf is not None:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = 0.0
    return material


def gaussian(value: float, centre: float, width: float) -> float:
    return math.exp(-((value - centre) / width) ** 2)


def row_outline(zn: float) -> tuple[float, float]:
    """Return half-width and centre offset for a visibly soft silhouette.

    The changes are intentionally several pixels wide after a 180 px resize:
    a gentle shoulder pinch, lower-body tuck, slight middle fill and asymmetric
    waviness.  They remain packaging-scale, not a decorative scalloped edge.
    """
    half_width = 1.225
    scale = 1.0
    scale -= 0.050 * gaussian(zn, 0.77, 0.105)
    scale += 0.018 * gaussian(zn, 0.34, 0.26)
    scale -= 0.044 * gaussian(zn, -0.70, 0.145)
    scale += 0.012 * gaussian(zn, -0.28, 0.25)
    scale -= 0.028 * gaussian(abs(zn), 0.965, 0.050)
    scale += 0.0070 * math.sin(2.65 * math.pi * zn + 0.45)
    centre = 0.012 * math.sin(2.20 * math.pi * zn - 0.35)
    centre += 0.009 * gaussian(zn, -0.54, 0.18)
    return half_width * scale, centre


def shell_z(xn: float, zn: float, half_height: float) -> float:
    """Give the integrated seal and fold subtly non-ruler-straight edges."""
    z = zn * half_height
    if zn > 0.88:
        top_weight = (zn - 0.88) / 0.12
        z += top_weight * (
            -0.026 * (1.0 - xn * xn)
            + 0.009 * math.sin(2.3 * math.pi * xn + 0.30)
        )
    if zn < -0.88:
        bottom_weight = (-zn - 0.88) / 0.12
        z += bottom_weight * (
            0.035 * (1.0 - xn * xn)
            + 0.012 * math.sin(2.7 * math.pi * xn - 0.55)
        )
    return z


def shell_y(xn: float, zn: float, front: bool) -> float:
    """Signed shell depth for a filled flexible pouch, camera on negative Y."""
    edge_x = max(0.0, 1.0 - abs(xn) ** 2.35)
    edge_z = max(0.0, 1.0 - abs(zn) ** 2.05)

    # Wide, low-amplitude fill: this is a single global pouch volume, not an
    # ellipse sitting on a box face.
    broad_fill = 0.175 * (edge_x ** 0.88) * (edge_z ** 0.72)

    # Two folds on each side.  At the final target scale the outer and inner
    # valleys remain separated by a shallow ridge.
    outer_fold = 0.082 * gaussian(abs(xn), 0.905, 0.052) * (0.34 + 0.66 * edge_z)
    inner_fold = 0.052 * gaussian(abs(xn), 0.750, 0.072) * (0.25 + 0.75 * edge_z)
    fold_ridge = 0.034 * gaussian(abs(xn), 0.832, 0.044) * (0.30 + 0.70 * edge_z)

    # The top seal and bottom fold are flattened regions of this same surface.
    top_flatten = gaussian(zn, 0.925, 0.060)
    # The bottom fold is expressed by the closed shell thickness and the
    # non-straight boundary, not a horizontal depth band.
    bottom_flatten = 0.0
    top_crease = 0.058 * gaussian(zn, 0.815, 0.035) * (0.30 + 0.70 * edge_x)
    bottom_crease = 0.0

    upper_wrinkle = (
        0.030
        * math.sin(9.0 * xn + 0.95)
        * gaussian(zn, 0.67, 0.15)
        * edge_x
    )
    lower_wrinkle = (
        0.035
        * math.sin(8.2 * xn - 0.75)
        * gaussian(zn, -0.63, 0.19)
        * edge_x
    )
    diagonal_wrinkle = (
        0.027
        * math.sin(11.0 * (zn + 0.24 * xn))
        * gaussian(abs(xn), 0.68, 0.18)
        * edge_z
    )

    if front:
        outward = 0.105 + broad_fill - outer_fold - inner_fold + fold_ridge
        outward -= top_crease + bottom_crease
        outward += upper_wrinkle + lower_wrinkle + diagonal_wrinkle
        # Flatten rather than add a separate cap/base object.
        outward = outward * (1.0 - 0.70 * top_flatten) + 0.052 * top_flatten
        outward = outward * (1.0 - 0.24 * bottom_flatten) + 0.066 * bottom_flatten
        return -outward

    rear_fill = 0.070 * (edge_x ** 1.05) * (edge_z ** 0.85)
    rear = 0.105 + rear_fill
    rear += 0.010 * math.sin(7.5 * xn - 0.25) * gaussian(zn, -0.60, 0.24) * edge_x
    rear = rear * (1.0 - 0.70 * top_flatten) + 0.054 * top_flatten
    rear = rear * (1.0 - 0.22 * bottom_flatten) + 0.068 * bottom_flatten
    return rear


def build_integrated_shell(
    collection: bpy.types.Collection,
    materials: dict[str, bpy.types.Material],
) -> bpy.types.Object:
    half_height = 1.79
    nx = 61
    nz = 91
    vertices: list[tuple[float, float, float]] = []
    faces: list[tuple[int, ...]] = []

    def index(surface: int, row: int, column: int) -> int:
        return surface * nx * nz + row * nx + column

    for front in (True, False):
        for row in range(nz):
            zn = -1.0 + 2.0 * row / (nz - 1)
            half_width, centre = row_outline(zn)
            for column in range(nx):
                xn = -1.0 + 2.0 * column / (nx - 1)
                x = centre + xn * half_width
                z = shell_z(xn, zn, half_height)
                y = shell_y(xn, zn, front)
                vertices.append((x, y, z))

    # Front (-Y) and rear (+Y) panels.
    for surface in (0, 1):
        for row in range(nz - 1):
            for column in range(nx - 1):
                a = index(surface, row, column)
                b = index(surface, row, column + 1)
                c = index(surface, row + 1, column + 1)
                d = index(surface, row + 1, column)
                faces.append((a, b, c, d) if surface == 0 else (d, c, b, a))

    # Close both side gussets and the integrated top/bottom edges.
    for row in range(nz - 1):
        for column in (0, nx - 1):
            a = index(0, row, column)
            b = index(0, row + 1, column)
            c = index(1, row + 1, column)
            d = index(1, row, column)
            faces.append((a, b, c, d) if column == 0 else (d, c, b, a))
    for column in range(nx - 1):
        for row in (0, nz - 1):
            a = index(0, row, column)
            b = index(0, row, column + 1)
            c = index(1, row, column + 1)
            d = index(1, row, column)
            faces.append((d, c, b, a) if row == 0 else (a, b, c, d))

    mesh = bpy.data.meshes.new("MESH | v8 one-piece continuous flexible pouch shell")
    mesh.from_pydata(vertices, [], faces)
    mesh.validate(verbose=True)
    mesh.update(calc_edges=True)
    obj = bpy.data.objects.new("PACKAGE-001 | v8 integrated soft pouch shell", mesh)
    collection.objects.link(obj)
    obj.data.materials.append(materials["black_film"])
    obj.data.materials.append(materials["gold_film"])

    for polygon in mesh.polygons:
        mean_z = sum(mesh.vertices[i].co.z for i in polygon.vertices) / len(polygon.vertices)
        if mean_z > 0.50:
            polygon.material_index = 1
        else:
            polygon.material_index = 0
        polygon.use_smooth = True

    # A valid closed shell has exactly two face users for every edge.
    edge_users = [0] * len(mesh.edges)
    edge_lookup = {tuple(sorted(edge.vertices)): edge.index for edge in mesh.edges}
    for polygon in mesh.polygons:
        points = list(polygon.vertices)
        for first, second in zip(points, points[1:] + points[:1]):
            edge_users[edge_lookup[tuple(sorted((first, second)))]] += 1
    boundary_edges = sum(value != 2 for value in edge_users)
    if boundary_edges:
        raise RuntimeError(f"V8 shell is not a closed manifold: {boundary_edges} invalid edges")
    obj["watertight"] = True
    obj["boundary_edge_count"] = boundary_edges
    obj["separate_hard_detail_objects"] = 0
    return obj


def setup_scene(resolution: int) -> tuple[bpy.types.Scene, bpy.types.Object, bpy.types.Object]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = resolution
    scene.render.resolution_y = resolution
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "16"
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    bpy.context.view_layer.use_pass_z = True

    collection = bpy.data.collections.new(PACKAGE_COLLECTION)
    scene.collection.children.link(collection)
    materials = {
        "gold_film": make_material("MATERIAL | matte champagne-gold flexible film", (0.77, 0.52, 0.15, 1.0), 0.62),
        "black_film": make_material("MATERIAL | matte charcoal flexible film", (0.016, 0.020, 0.028, 1.0), 0.50),
    }
    root = bpy.data.objects.new("PACKAGE-001 root | v8 black-gold flexible pouch", None)
    collection.objects.link(root)
    shell = build_integrated_shell(collection, materials)
    shell.parent = root

    bpy.ops.object.camera_add(location=(0.0, -10.0, 0.01))
    camera = bpy.context.object
    if camera is None:
        raise RuntimeError("Blender did not create the v8 camera")
    camera.name = "CAMERA | v8 720 square package camera-Z"
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 4.60
    look_at(camera, (0.0, 0.0, 0.01))
    scene.camera = camera

    bpy.ops.object.light_add(type="AREA", location=(-3.2, -4.6, 4.5))
    key = bpy.context.object
    if key is not None:
        key.name = "LIGHT | v8 broad key"
        key.data.energy = 760.0
        key.data.shape = "DISK"
        key.data.size = 4.2
        look_at(key, (0.0, 0.0, 0.0))
    bpy.ops.object.light_add(type="AREA", location=(3.1, -3.0, 0.6))
    fill = bpy.context.object
    if fill is not None:
        fill.name = "LIGHT | v8 side fold rake"
        fill.data.energy = 360.0
        fill.data.size = 2.6
        look_at(fill, (0.0, 0.0, -0.05))
    bpy.ops.object.light_add(type="AREA", location=(0.0, 2.2, 2.8))
    rear = bpy.context.object
    if rear is not None:
        rear.name = "LIGHT | v8 rim separation"
        rear.data.energy = 240.0
        rear.data.size = 2.5
        look_at(rear, (0.0, 0.0, 0.0))
    return scene, root, camera


def camera_z_buffer(
    scene: bpy.types.Scene,
    collection: bpy.types.Collection,
    camera: bpy.types.Object,
) -> np.ndarray:
    """Rasterize evaluated mesh triangles through the orthographic camera."""
    width, height = scene.render.resolution_x, scene.render.resolution_y
    inverse_camera = np.asarray(camera.matrix_world.inverted(), dtype=np.float64)
    z_buffer = np.full((height, width), np.inf, dtype=np.float32)
    depsgraph = bpy.context.evaluated_depsgraph_get()

    def rasterize_triangle(points: np.ndarray, distances: np.ndarray) -> None:
        min_x = max(0, int(np.floor(points[:, 0].min())))
        max_x = min(width - 1, int(np.ceil(points[:, 0].max())))
        min_y = max(0, int(np.floor(points[:, 1].min())))
        max_y = min(height - 1, int(np.ceil(points[:, 1].max())))
        if min_x > max_x or min_y > max_y:
            return
        a, b, c = points
        denominator = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(float(denominator)) < 1e-8:
            return
        grid_x, grid_y = np.meshgrid(
            np.arange(min_x, max_x + 1, dtype=np.float32),
            np.arange(min_y, max_y + 1, dtype=np.float32),
        )
        w_a = ((b[1] - c[1]) * (grid_x - c[0]) + (c[0] - b[0]) * (grid_y - c[1])) / denominator
        w_b = ((c[1] - a[1]) * (grid_x - c[0]) + (a[0] - c[0]) * (grid_y - c[1])) / denominator
        w_c = 1.0 - w_a - w_b
        inside = (w_a >= -1e-4) & (w_b >= -1e-4) & (w_c >= -1e-4)
        if not bool(inside.any()):
            return
        depth = w_a * distances[0] + w_b * distances[1] + w_c * distances[2]
        target = z_buffer[min_y : max_y + 1, min_x : max_x + 1]
        target[inside] = np.minimum(target[inside], depth[inside])

    for object_ in collection.all_objects:
        if object_.type != "MESH":
            continue
        evaluated = object_.evaluated_get(depsgraph)
        mesh = evaluated.to_mesh()
        try:
            mesh.calc_loop_triangles()
            local = np.asarray([tuple(vertex.co) for vertex in mesh.vertices], dtype=np.float64)
            homogeneous = np.column_stack((local, np.ones(local.shape[0], dtype=np.float64)))
            world = homogeneous @ np.asarray(evaluated.matrix_world, dtype=np.float64).T
            camera_points = world @ inverse_camera.T
            screen = np.column_stack(
                (
                    (camera_points[:, 0] / camera.data.ortho_scale + 0.5) * width,
                    (0.5 - camera_points[:, 1] / camera.data.ortho_scale) * height,
                )
            )
            distances = -camera_points[:, 2]
            for triangle in mesh.loop_triangles:
                indices = np.asarray(triangle.vertices, dtype=np.int32)
                rasterize_triangle(screen[indices], distances[indices])
        finally:
            evaluated.to_mesh_clear()

    if not bool(np.isfinite(z_buffer).any()):
        raise RuntimeError("Local camera-Z rasterizer found no visible v8 pouch pixels")
    return z_buffer


def write_z_card(z_buffer: np.ndarray, output: Path, near: float, far: float) -> None:
    height, width = z_buffer.shape
    covered = np.isfinite(z_buffer)
    normalised = np.zeros((height, width), dtype=np.float32)
    normalised[covered] = np.clip((far - z_buffer[covered]) / max(1e-6, far - near), 0.0, 1.0)
    rgba = np.zeros((height, width, 4), dtype=np.float32)
    rgba[:, :, 0:3] = normalised[:, :, None]
    rgba[:, :, 3] = covered.astype(np.float32)
    image = bpy.data.images.new(f"Z-CARD | {output.stem}", width=width, height=height, alpha=True, float_buffer=True)
    image.pixels = rgba.reshape(-1).tolist()
    image.filepath_raw = str(output)
    image.file_format = "PNG"
    image.save()
    bpy.data.images.remove(image)
    if not output.is_file():
        raise RuntimeError(f"Blender did not write Z-depth card: {output}")


def png_ihdr(path: Path) -> dict[str, int]:
    raw = path.read_bytes()[:33]
    if raw[:8] != b"\x89PNG\r\n\x1a\n" or raw[12:16] != b"IHDR":
        raise RuntimeError(f"Not a valid PNG: {path}")
    width, height, bit_depth, colour_type = struct.unpack(">IIBB", raw[16:26])
    return {"width": width, "height": height, "bitDepth": bit_depth, "colourType": colour_type}


def outline_metrics(z_buffer: np.ndarray, target_width: int = 180) -> dict[str, float | int]:
    mask = np.isfinite(z_buffer)
    rows = np.where(mask.any(axis=1))[0]
    cols = np.where(mask.any(axis=0))[0]
    widths = []
    centres = []
    for row in rows:
        xs = np.where(mask[row])[0]
        widths.append(float(xs[-1] - xs[0] + 1))
        centres.append(float(xs[-1] + xs[0]) / 2.0)
    scale = target_width / max(1.0, float(cols[-1] - cols[0] + 1))
    trim = max(1, len(widths) // 12)
    central = widths[trim:-trim]
    central_centres = centres[trim:-trim]
    return {
        "nativeVisibleWidth": int(cols[-1] - cols[0] + 1),
        "nativeVisibleHeight": int(rows[-1] - rows[0] + 1),
        "targetInspectionWidth": target_width,
        "scaledWidthVariationPixels": round((max(central) - min(central)) * scale, 3),
        "scaledCentreWanderPixels": round((max(central_centres) - min(central_centres)) * scale, 3),
    }


def render_beauty(scene: bpy.types.Scene, output: Path) -> None:
    scene.render.filepath = str(output)
    bpy.ops.render.render(write_still=True)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--blend-output", required=True, type=Path)
    parser.add_argument("--asset-output-dir", required=True, type=Path)
    parser.add_argument("--metadata", required=True, type=Path)
    parser.add_argument("--resolution", type=int, default=720)
    script_args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    args = parser.parse_args(script_args)
    for path in (args.blend_output, args.metadata):
        if path.exists():
            raise FileExistsError(f"Versioned output already exists: {path}")
    if args.asset_output_dir.exists() and any(args.asset_output_dir.iterdir()):
        raise FileExistsError(f"Versioned asset directory is not empty: {args.asset_output_dir}")
    args.blend_output.parent.mkdir(parents=True, exist_ok=True)
    args.asset_output_dir.mkdir(parents=True, exist_ok=True)

    scene, root, camera = setup_scene(args.resolution)
    views = (
        ("front", 0.0),
        ("left-three-quarter", -0.54),
        ("right-three-quarter", 0.54),
    )
    z_buffers: list[np.ndarray] = []
    for _, angle in views:
        root.rotation_euler = (0.0, 0.0, angle)
        bpy.context.view_layer.update()
        z_buffers.append(camera_z_buffer(scene, bpy.data.collections[PACKAGE_COLLECTION], camera))
    pooled_z = np.concatenate([buffer[np.isfinite(buffer)] for buffer in z_buffers])
    near, far = (float(value) for value in np.percentile(pooled_z, (0.25, 99.75)))
    if far - near < 1e-6:
        raise RuntimeError("V8 pooled camera-Z range is degenerate")

    generated: list[dict[str, object]] = []
    for (view_name, angle), z_buffer in zip(views, z_buffers):
        root.rotation_euler = (0.0, 0.0, angle)
        bpy.context.view_layer.update()
        beauty = args.asset_output_dir / f"package-{view_name}-beauty.png"
        depth = args.asset_output_dir / f"package-{view_name}-z-depth.png"
        render_beauty(scene, beauty)
        write_z_card(z_buffer, depth, near, far)
        ihdr = png_ihdr(depth)
        if ihdr != {"width": args.resolution, "height": args.resolution, "bitDepth": 16, "colourType": 6}:
            raise RuntimeError(f"V8 camera-Z PNG is not 720-class 16-bit RGBA: {ihdr}")
        finite = z_buffer[np.isfinite(z_buffer)]
        generated.append(
            {
                "view": view_name,
                "yawRadians": angle,
                "beauty": str(beauty),
                "zDepth": str(depth),
                "beautySha256": sha256(beauty),
                "zDepthSha256": sha256(depth),
                "pngIHDR": ihdr,
                "cameraZRange": [float(finite.min()), float(finite.max())],
                "outlineMetrics": outline_metrics(z_buffer),
            }
        )

    root.rotation_euler = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()
    bpy.ops.wm.save_as_mainfile(filepath=str(args.blend_output))
    metadata = {
        "kind": "local_blender_shapewear_package_3d_depth_asset_v8_soft_pouch",
        "status": "PENDING_VISUAL_INSPECTION",
        "generation": "local Blender geometry and camera-Z rasterization only; no network, external API, paid generation, or colour video",
        "sourceReference": "projects/marketing40-shapewear-onefold-001/inputs/product-reference/xingyiliang-shapewear-package-v1.png",
        "sourceReferenceSha256": sha256(Path("projects/marketing40-shapewear-onefold-001/inputs/product-reference/xingyiliang-shapewear-package-v1.png")),
        "supersedesWithoutOverwrite": "shapewear-package-3d-v7-soft-pouch-r2",
        "blend": str(args.blend_output),
        "blendSha256": sha256(args.blend_output),
        "geometry": {
            "type": "single continuous watertight front-back soft-pouch shell",
            "meshObjects": 1,
            "components": [
                "rounded continuously closed front and rear panels",
                "broad global fill bulge distributed across the shell",
                "two modeled fold valleys plus a separating ridge on each side",
                "upper compression crease and shallow lower film wrinkles",
                "top heat seal flattened into the shell surface",
                "thin flexible bottom closure expressed by shell thickness and a non-straight boundary",
                "slightly asymmetric side收放 and non-ruler-straight top/bottom edges",
            ],
            "explicitlyAbsent": [
                "hard rectangular body",
                "separate top bar",
                "complete horizontal bottom plinth",
                "front label block",
                "large oval",
                "billboard",
                "texture-card geometry",
            ],
            "watertight": True,
            "boundaryEdgeCount": 0,
        },
        "camera": {
            "type": "orthographic",
            "resolution": [args.resolution, args.resolution],
            "format": "16-bit RGBA PNG; RGB channels identical camera-Z; alpha is rasterized shell coverage",
            "zConvention": "near bright, far dark",
            "zNormalisation": {"method": "pooled_three_view_percentiles", "near": near, "far": far},
        },
        "compositorOcclusionContract": {
            "order": [
                "repair only outgoing source-product depth",
                "alpha-composite v8 camera-Z package",
                "restore preserved counter foreground with a feathered counter mask",
                "restore preserved hands with a feathered hand mask",
            ],
            "requiredFormula": "composite = composite * (1 - occlusion) + base_depth * occlusion",
            "doNotUse": "maximum(composite, base_depth * occlusion); max does not cut a bright package behind a darker hand",
            "counterMask": "fit/interpolate the actual counter top edge per frame; fill below it; intersect with dilated package alpha; feather 1.0-1.5 px at 720x1280",
            "handMask": "YCrCb/HSV skin seed plus close/fill connected components that intersect dilated package alpha; retain finger gaps; feather 0.8-1.2 px; restore base depth unconditionally inside the mask",
            "packageAlphaMargin": "dilate placed package alpha by 5-8 px before intersecting hand/counter masks so antialiased package edges are also cut",
        },
        "assets": generated,
    }
    args.metadata.write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"blend": str(args.blend_output), "assets": generated}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
