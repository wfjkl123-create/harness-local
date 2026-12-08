#!/usr/bin/env python3
"""Build a local soft shapewear pouch and export transparent camera-Z cards.

The model is intentionally made from a continuous, watertight front/back pouch
shell.  There is no oval core, label block, texture card, network request, or
paid generation.  Small depth variations are modeled into the shell so the Z
cards preserve soft fill, side folds, compression marks, and edge thickness.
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
import sys

import bpy
import mathutils
import numpy as np


PACKAGE_COLLECTION = "SHAPEWEAR-PACKAGE-3D-V7-SOFT-POUCH"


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


def rounded_half_width(z: float, half_width: float, half_height: float, radius: float) -> float:
    """Half-width of a rounded rectangle at height z."""
    straight_limit = half_height - radius
    if abs(z) <= straight_limit:
        return half_width
    corner_dz = min(radius, abs(z) - straight_limit)
    return half_width - radius + math.sqrt(max(0.0, radius * radius - corner_dz * corner_dz))


def pouch_surface_depth(xn: float, zn: float, front: bool) -> float:
    """Signed Y for the flexible shell; camera is on negative Y."""
    edge_x = max(0.0, 1.0 - abs(xn) ** 2.4)
    edge_z = max(0.0, 1.0 - abs(zn) ** 2.2)
    fill = 0.120 * (edge_x ** 1.05) * (edge_z ** 0.72)

    # Real package references show broad compression near the seal and base,
    # not a separate inflated oval.  These are low-amplitude shell variations.
    top_compression = 0.050 * math.exp(-((zn - 0.71) / 0.060) ** 2) * (0.28 + 0.72 * edge_x)
    bottom_compression = 0.057 * math.exp(-((zn + 0.75) / 0.075) ** 2) * (0.25 + 0.75 * edge_x)
    side_fold_outer = 0.060 * math.exp(-((abs(xn) - 0.905) / 0.043) ** 2) * (0.30 + 0.70 * edge_z)
    side_fold_inner = 0.035 * math.exp(-((abs(xn) - 0.790) / 0.052) ** 2) * (0.20 + 0.80 * edge_z)
    side_fold_rim = 0.020 * math.exp(-((abs(xn) - 0.970) / 0.030) ** 2) * (0.35 + 0.65 * edge_z)

    upper_wrinkle = (
        0.023
        * math.sin(10.0 * xn + 1.1)
        * math.exp(-((zn - 0.63) / 0.14) ** 2)
        * edge_x
    )
    lower_wrinkle = (
        0.027
        * math.sin(9.0 * xn - 0.8)
        * math.exp(-((zn + 0.67) / 0.18) ** 2)
        * edge_x
    )
    diagonal_wrinkle = (
        0.020
        * math.sin(12.0 * (zn + 0.22 * xn))
        * math.exp(-((abs(xn) - 0.70) / 0.16) ** 2)
        * edge_z
    )

    if front:
        outward = 0.115 + fill - top_compression - bottom_compression - side_fold_outer - side_fold_inner + side_fold_rim
        outward += upper_wrinkle + lower_wrinkle + diagonal_wrinkle
        return -outward

    # The rear shell is still softly filled, but quieter than the hero face.
    rear_fill = 0.040 * (edge_x ** 1.2) * (edge_z ** 0.9)
    rear_wrinkle = 0.006 * math.sin(8.0 * xn - 0.4) * math.exp(-((zn + 0.70) / 0.22) ** 2) * edge_x
    return 0.130 + rear_fill + rear_wrinkle


def build_pouch_shell(
    collection: bpy.types.Collection,
    materials: dict[str, bpy.types.Material],
) -> bpy.types.Object:
    half_width = 1.22
    half_height = 1.78
    radius = 0.19
    nx = 45
    nz = 69
    vertices: list[tuple[float, float, float]] = []
    faces: list[tuple[int, ...]] = []

    def index(surface: int, row: int, column: int) -> int:
        return surface * nx * nz + row * nx + column

    for front in (True, False):
        for row in range(nz):
            zn = -1.0 + 2.0 * row / (nz - 1)
            z = zn * half_height
            row_half_width = rounded_half_width(z, half_width, half_height, radius)
            # A filled flexible bag is not a perfect machined rectangle.  The
            # seal and gusset compression pull the side silhouette inward,
            # while a tiny asymmetric ripple keeps it from reading as a box.
            row_half_width *= 1.0 - 0.022 * math.exp(-((abs(zn) - 0.76) / 0.105) ** 2)
            row_half_width *= 1.0 + 0.004 * math.sin(3.1 * math.pi * zn + 0.35)
            for column in range(nx):
                xn = -1.0 + 2.0 * column / (nx - 1)
                x = xn * row_half_width
                y = pouch_surface_depth(xn, zn, front)
                vertices.append((x, y, z))

    # Front faces point toward the camera (-Y); rear faces point +Y.
    for surface in (0, 1):
        for row in range(nz - 1):
            for column in range(nx - 1):
                a = index(surface, row, column)
                b = index(surface, row, column + 1)
                c = index(surface, row + 1, column + 1)
                d = index(surface, row + 1, column)
                faces.append((a, b, c, d) if surface == 0 else (d, c, b, a))

    # Connect the two sampled surfaces along all four boundaries.  The side
    # walls are true thickness, not a billboard edge or a rectangular overlay.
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

    mesh = bpy.data.meshes.new("MESH | continuous flexible pouch shell")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("PACKAGE-001 | continuous soft pouch shell", mesh)
    collection.objects.link(obj)
    obj.data.materials.append(materials["black_film"])
    obj.data.materials.append(materials["gold_film"])
    obj.data.materials.append(materials["side_fold"])

    # Use material regions only for the black/gold construction visible in the
    # source reference.  No text, label, logo, or image texture is invented.
    for polygon in mesh.polygons:
        mean_z = sum(mesh.vertices[index_].co.z for index_ in polygon.vertices) / len(polygon.vertices)
        mean_abs_x = sum(abs(mesh.vertices[index_].co.x) for index_ in polygon.vertices) / len(polygon.vertices)
        if mean_abs_x > 1.10:
            polygon.material_index = 2
        elif mean_z > 0.52:
            polygon.material_index = 1
        else:
            polygon.material_index = 0
        polygon.use_smooth = True
    return obj


def add_soft_seal(
    name: str,
    location: tuple[float, float, float],
    dimensions: tuple[float, float, float],
    bevel: float,
    material: bpy.types.Material,
    collection: bpy.types.Collection,
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cube_add(location=location)
    obj = bpy.context.object
    if obj is None:
        raise RuntimeError("Blender did not create heat-seal geometry")
    obj.name = name
    obj.dimensions = dimensions
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    modifier = obj.modifiers.new("rounded compressed film edge", "BEVEL")
    modifier.width = bevel
    modifier.segments = 8
    modifier.limit_method = "ANGLE"
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    for polygon in obj.data.polygons:
        polygon.use_smooth = True
    obj.data.materials.append(material)
    for linked in list(obj.users_collection):
        linked.objects.unlink(obj)
    collection.objects.link(obj)
    return obj


def add_structural_details(
    root: bpy.types.Object,
    collection: bpy.types.Collection,
    materials: dict[str, bpy.types.Material],
) -> None:
    top_seal = add_soft_seal(
        "PACKAGE-001 | flattened top heat-sealed band",
        (0.0, -0.005, 1.805),
        (2.30, 0.28, 0.14),
        0.045,
        materials["heat_seal"],
        collection,
    )
    seal_ridge = add_soft_seal(
        "PACKAGE-001 | narrow heat-seal pressure ridge",
        (0.0, -0.158, 1.785),
        (2.05, 0.025, 0.030),
        0.012,
        materials["seal_ridge"],
        collection,
    )
    bottom_gusset = add_soft_seal(
        "PACKAGE-001 | thin flexible bottom gusset",
        (0.0, 0.020, -1.735),
        (2.02, 0.39, 0.105),
        0.040,
        materials["black_film"],
        collection,
    )
    gusset_crease = add_soft_seal(
        "PACKAGE-001 | bottom gusset compression crease",
        (0.0, -0.203, -1.705),
        (1.82, 0.020, 0.025),
        0.010,
        materials["side_fold"],
        collection,
    )
    for detail in (top_seal, seal_ridge, bottom_gusset, gusset_crease):
        detail.parent = root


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
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.view_transform = "AgX"
    bpy.context.view_layer.use_pass_z = True

    package_collection = bpy.data.collections.new(PACKAGE_COLLECTION)
    scene.collection.children.link(package_collection)
    materials = {
        "gold_film": make_material("MATERIAL | warm gold soft packaging film", (0.86, 0.59, 0.16, 1.0), 0.58),
        "black_film": make_material("MATERIAL | charcoal soft packaging film", (0.018, 0.022, 0.030, 1.0), 0.48),
        "side_fold": make_material("MATERIAL | folded edge shadow film", (0.045, 0.050, 0.058, 1.0), 0.54),
        "heat_seal": make_material("MATERIAL | gold compressed heat seal", (0.72, 0.49, 0.13, 1.0), 0.63),
        "seal_ridge": make_material("MATERIAL | heat-seal pressure ridge", (0.40, 0.31, 0.14, 1.0), 0.58),
    }

    root = bpy.data.objects.new("PACKAGE-001 root | black-gold flexible shapewear soft pouch", None)
    package_collection.objects.link(root)
    shell = build_pouch_shell(package_collection, materials)
    shell.parent = root
    add_structural_details(root, package_collection, materials)

    bpy.ops.object.camera_add(location=(0.0, -10.0, 0.02))
    camera = bpy.context.object
    if camera is None:
        raise RuntimeError("Blender did not create a camera")
    camera.name = "CAMERA | 720 square pouch camera-Z"
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 4.70
    look_at(camera, (0.0, 0.0, 0.02))
    scene.camera = camera

    bpy.ops.object.light_add(type="AREA", location=(-3.1, -4.5, 4.8))
    key = bpy.context.object
    if key is not None:
        key.name = "LIGHT | soft pouch key"
        key.data.energy = 820.0
        key.data.shape = "DISK"
        key.data.size = 4.0
        look_at(key, (0.0, 0.0, 0.0))
    bpy.ops.object.light_add(type="AREA", location=(3.0, -3.0, 0.7))
    fill = bpy.context.object
    if fill is not None:
        fill.name = "LIGHT | side thickness fill"
        fill.data.energy = 300.0
        fill.data.size = 3.0
        look_at(fill, (0.0, 0.0, 0.0))
    return scene, root, camera


def camera_z_buffer(
    scene: bpy.types.Scene,
    collection: bpy.types.Collection,
    camera: bpy.types.Object,
) -> np.ndarray:
    """Rasterize evaluated mesh triangles through the active orthographic camera."""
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
        raise RuntimeError("Local camera-Z rasterizer found no visible pouch pixels")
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
        ("left-three-quarter", -0.44),
        ("right-three-quarter", 0.44),
    )
    z_buffers: list[np.ndarray] = []
    for _, angle in views:
        root.rotation_euler = (0.0, 0.0, angle)
        bpy.context.view_layer.update()
        z_buffers.append(camera_z_buffer(scene, bpy.data.collections[PACKAGE_COLLECTION], camera))
    pooled_z = np.concatenate([buffer[np.isfinite(buffer)] for buffer in z_buffers])
    near, far = (float(value) for value in np.percentile(pooled_z, (0.3, 99.7)))
    if far - near < 1e-6:
        far = near + 1e-6

    generated: list[dict[str, object]] = []
    for (view_name, angle), z_buffer in zip(views, z_buffers):
        root.rotation_euler = (0.0, 0.0, angle)
        bpy.context.view_layer.update()
        beauty = args.asset_output_dir / f"package-{view_name}-beauty.png"
        depth = args.asset_output_dir / f"package-{view_name}-z-depth.png"
        render_beauty(scene, beauty)
        write_z_card(z_buffer, depth, near, far)
        generated.append(
            {
                "view": view_name,
                "yawRadians": angle,
                "beauty": str(beauty),
                "zDepth": str(depth),
                "beautySha256": sha256(beauty),
                "zDepthSha256": sha256(depth),
            }
        )

    root.rotation_euler = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()
    bpy.ops.wm.save_as_mainfile(filepath=str(args.blend_output))
    metadata = {
        "kind": "local_blender_shapewear_package_3d_depth_asset_v7_soft_pouch",
        "generation": "local Blender geometry and camera-Z rasterization only; no network, external API, or paid generation",
        "sourceReference": "projects/marketing40-shapewear-onefold-001/inputs/product-reference/xingyiliang-shapewear-package-v1.png",
        "sourceBoundary": {
            "observed": ["upright black-gold flexible package", "rounded corners", "top heat-sealed band", "soft lower-body surface"],
            "inferred": ["side thickness", "side gusset folds", "rear-shell profile", "bottom gusset depth"],
        },
        "blend": str(args.blend_output),
        "blendSha256": sha256(args.blend_output),
        "geometry": {
            "type": "continuous watertight soft-pouch shell",
            "components": [
                "rounded continuous front/back shell",
                "low-amplitude broad fill bulge",
                "modeled upper/lower compression marks and shallow wrinkles",
                "modeled side-fold channels and true side thickness",
                "flattened top heat-sealed band and pressure ridge",
                "thin bottom gusset and compression crease",
            ],
            "explicitlyAbsent": ["oval core", "raised rectangular label", "billboard", "texture-card depth", "hard box body"],
            "views": [item[0] for item in views],
        },
        "camera": {
            "type": "orthographic",
            "resolution": [args.resolution, args.resolution],
            "zConvention": "near bright, far dark",
            "zNormalisation": {"method": "pooled_three_view_percentiles", "near": near, "far": far},
        },
        "assets": generated,
    }
    args.metadata.write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"blend": str(args.blend_output), "assets": generated}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
