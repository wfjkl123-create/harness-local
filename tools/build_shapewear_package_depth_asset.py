#!/usr/bin/env python3
"""Build a local 3D soft-pouch model and export view-specific Z-depth cards.

This script is deliberately Blender-only: it makes no network request and does
not invoke an image or video generation service.  The output depth cards are
used by the deterministic 8--10 second depth-map compositor, not as colour
video frames.
"""

from __future__ import annotations
# BLOCKED-LOCAL-VIDEO-MODEL（2026-11-26 用户明令）：禁止在本地生成深度视频。
# 深度视频一律在 LibTV 画布点“深度动作捕捉”生成，见 docs/rules/production-lessons.md 第 3 条。
import sys as _blocked_sys
_blocked_sys.exit("已禁用：禁止本地生成深度视频，改用 LibTV。见 docs/rules/production-lessons.md 第 3 条。")


import argparse
import json
from pathlib import Path
import sys

import bpy
import mathutils
import numpy as np


PACKAGE_COLLECTION = "SHAPEWEAR-PACKAGE-3D-V1"


def sha256(path: Path) -> str:
    import hashlib

    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def look_at(obj: bpy.types.Object, target: tuple[float, float, float]) -> None:
    direction = mathutils.Vector(target) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def make_material(name: str, rgba: tuple[float, float, float, float], roughness: float) -> bpy.types.Material:
    material = bpy.data.materials.new(name)
    material.diffuse_color = rgba
    material.use_nodes = True
    bsdf = material.node_tree.nodes.get("Principled BSDF")
    if bsdf is not None:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = 0.0
    return material


def add_soft_box(
    name: str,
    location: tuple[float, float, float],
    dimensions: tuple[float, float, float],
    material: bpy.types.Material,
    bevel: float,
    collection: bpy.types.Collection,
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cube_add(location=location)
    obj = bpy.context.object
    if obj is None:
        raise RuntimeError("Blender did not create package geometry")
    obj.name = name
    obj.dimensions = dimensions
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    modifier = obj.modifiers.new("soft heat-sealed edge", "BEVEL")
    modifier.width = bevel
    modifier.segments = 4
    modifier.limit_method = "ANGLE"
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    obj.data.materials.append(material)
    for linked in list(obj.users_collection):
        linked.objects.unlink(obj)
    collection.objects.link(obj)
    return obj


def add_pouch_mesh(
    collection: bpy.types.Collection,
    materials: dict[str, bpy.types.Material],
) -> bpy.types.Object:
    root = bpy.data.objects.new("PACKAGE-001 root | flexible rectangular shapewear pouch", None)
    collection.objects.link(root)

    belly = add_soft_box(
        "PACKAGE-001 charcoal flexible belly",
        (0.0, 0.0, -0.40),
        (2.48, 0.52, 2.75),
        materials["charcoal"],
        0.16,
        collection,
    )
    shoulder = add_soft_box(
        "PACKAGE-001 gold flexible shoulder",
        (0.0, -0.005, 1.42),
        (2.48, 0.47, 0.98),
        materials["gold"],
        0.14,
        collection,
    )
    heat_seal = add_soft_box(
        "PACKAGE-001 top heat seal",
        (0.0, 0.00, 2.02),
        (2.42, 0.40, 0.20),
        materials["seal"],
        0.07,
        collection,
    )
    zipper = add_soft_box(
        "PACKAGE-001 zipper ridge",
        (0.0, -0.285, 1.93),
        (2.02, 0.065, 0.055),
        materials["seal"],
        0.02,
        collection,
    )
    bottom = add_soft_box(
        "PACKAGE-001 bottom gusset",
        (0.0, 0.045, -1.84),
        (2.30, 0.66, 0.17),
        materials["charcoal"],
        0.07,
        collection,
    )
    for side, x in (("left", -1.22), ("right", 1.22)):
        seam = add_soft_box(
            f"PACKAGE-001 {side} flexible seam",
            (x, -0.015, -0.02),
            (0.075, 0.59, 3.82),
            materials["seam"],
            0.028,
            collection,
        )
        seam.parent = root
    # A shallow convex core gives the filled package a true foreground centre
    # in the camera Z pass, rather than an entirely flat front plane.
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, location=(0.0, -0.265, -0.25))
    bulge = bpy.context.object
    if bulge is None:
        raise RuntimeError("Blender did not create the pouch bulge")
    bulge.name = "PACKAGE-001 filled pouch front volume"
    bulge.scale = (1.05, 0.17, 1.45)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bulge.data.materials.append(materials["charcoal"])
    for linked in list(bulge.users_collection):
        linked.objects.unlink(bulge)
    collection.objects.link(bulge)
    label = add_soft_box(
        "PACKAGE-001 raised front label",
        (0.0, -0.455, -0.38),
        (1.14, 0.045, 0.47),
        materials["label"],
        0.045,
        collection,
    )
    for object_ in (belly, shoulder, heat_seal, zipper, bottom, bulge, label):
        object_.parent = root
    return root


def setup_scene(resolution: int) -> tuple[bpy.types.Scene, bpy.types.Object, bpy.types.Object]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = resolution
    scene.render.resolution_y = resolution
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.film_transparent = True
    scene.render.image_settings.color_depth = "16"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.view_transform = "AgX"
    scene.render.resolution_percentage = 100
    bpy.context.view_layer.use_pass_z = True

    package_collection = bpy.data.collections.new(PACKAGE_COLLECTION)
    scene.collection.children.link(package_collection)
    materials = {
        "gold": make_material("MATERIAL | warm gold flexible film", (0.92, 0.65, 0.19, 1.0), 0.52),
        "charcoal": make_material("MATERIAL | charcoal flexible film", (0.035, 0.04, 0.055, 1.0), 0.40),
        "seal": make_material("MATERIAL | top seal", (0.28, 0.24, 0.16, 1.0), 0.48),
        "seam": make_material("MATERIAL | side seam", (0.10, 0.10, 0.11, 1.0), 0.32),
        "label": make_material("MATERIAL | raised product label", (0.74, 0.60, 0.20, 1.0), 0.34),
    }
    root = add_pouch_mesh(package_collection, materials)

    bpy.ops.object.camera_add(location=(0.0, -10.0, 0.04))
    camera = bpy.context.object
    if camera is None:
        raise RuntimeError("Blender did not create a camera")
    camera.name = "CAMERA | package depth orthographic"
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 5.3
    look_at(camera, (0.0, 0.0, 0.05))
    scene.camera = camera

    bpy.ops.object.light_add(type="AREA", location=(-3.2, -4.0, 5.2))
    key = bpy.context.object
    if key is not None:
        key.name = "LIGHT | package preview key"
        key.data.energy = 900.0
        key.data.shape = "DISK"
        key.data.size = 4.0
        look_at(key, (0.0, 0.0, 0.0))
    bpy.ops.object.light_add(type="AREA", location=(3.0, -2.0, 0.8))
    fill = bpy.context.object
    if fill is not None:
        fill.name = "LIGHT | package preview fill"
        fill.data.energy = 350.0
        fill.data.size = 3.0
        look_at(fill, (0.0, 0.0, 0.0))
    return scene, root, camera


def camera_z_buffer(
    scene: bpy.types.Scene,
    collection: bpy.types.Collection,
    camera: bpy.types.Object,
) -> np.ndarray:
    """Rasterise the model's actual orthographic camera Z into a Z-buffer.

    Blender 5.2 removed the legacy compositor Map Range node.  Instead of
    approximating a depth card with lighting, this small local Z-buffer reads
    the evaluated package meshes and projects every rendered triangle through
    the same orthographic camera.  This keeps the output a real geometry Z map.
    """
    width, height = scene.render.resolution_x, scene.render.resolution_y
    inverse_camera = np.asarray(camera.matrix_world.inverted(), dtype=np.float64)
    z_buffer = np.full((height, width), np.inf, dtype=np.float32)
    depsgraph = bpy.context.evaluated_depsgraph_get()

    def rasterise_triangle(points: np.ndarray, distances: np.ndarray) -> None:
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
                rasterise_triangle(screen[indices], distances[indices])
        finally:
            evaluated.to_mesh_clear()

    covered = np.isfinite(z_buffer)
    if not bool(covered.any()):
        raise RuntimeError("Local geometry Z rasteriser found no visible package pixels")
    return z_buffer


def write_z_card(z_buffer: np.ndarray, output: Path, near: float, far: float) -> None:
    """Write an RGBA depth card with one shared Z range across all views."""
    height, width = z_buffer.shape
    covered = np.isfinite(z_buffer)
    if float(far - near) < 1e-6:
        far = near + 1e-6
    normalised = np.zeros((height, width), dtype=np.float32)
    normalised[covered] = np.clip((far - z_buffer[covered]) / (far - near), 0.0, 1.0)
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
    views = (("front", 0.0), ("left-three-quarter", -0.23), ("right-three-quarter", 0.23))
    # Do a geometry-only pass first.  The pooled quantiles give all three views
    # one shared depth convention.  Per-view normalisation would preserve shape
    # but make a white value in one view incomparable with white in another.
    z_buffers: list[np.ndarray] = []
    for _, angle in views:
        root.rotation_euler = (0.0, 0.0, angle)
        bpy.context.view_layer.update()
        z_buffers.append(camera_z_buffer(scene, bpy.data.collections[PACKAGE_COLLECTION], camera))
    pooled_z = np.concatenate([buffer[np.isfinite(buffer)] for buffer in z_buffers])
    near, far = (float(value) for value in np.percentile(pooled_z, (0.5, 99.5)))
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
    bpy.ops.wm.save_as_mainfile(filepath=str(args.blend_output))
    metadata = {
        "kind": "local_blender_shapewear_package_3d_depth_asset",
        "generation": "local Blender geometry and camera Z pass only; no network or paid image/video generation",
        "blend": str(args.blend_output),
        "blendSha256": sha256(args.blend_output),
        "geometry": {
            "type": "upright flexible rectangular pouch",
            "components": ["front volume", "side seams", "bottom gusset", "top heat seal", "zipper ridge", "raised front label"],
            "views": [item[0] for item in views],
        },
        "camera": {
            "type": "orthographic",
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
