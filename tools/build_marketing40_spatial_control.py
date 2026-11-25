"""Build the local spatial-control proof for marketing40 segment 001.

This is deliberately a compact, proxy-only Blender scene.  It controls camera,
body blocking, hand/package contact and occlusion, not the actor's identity or
the printed package artwork.  The final video generator remains responsible for
those appearance details through the locked canonical image references.
"""

from pathlib import Path
import math
import os

import bpy
from mathutils import Vector


ROOT = Path("/Volumes/WD_BLACK/AI学习文件/提升词-harness")
OUT = ROOT / "projects/marketing40-shapewear-onefold-001/preproduction/modeling/segment-001"
OUT.mkdir(parents=True, exist_ok=True)

BLEND = OUT / "marketing40-shapewear-spatial-control-v3.blend"
RGB_FRAMES = OUT / "marketing40-shapewear-spatial-control-animatic-frames-v3"
DEPTH_FRAMES = OUT / "marketing40-shapewear-spatial-control-camera-z-depth-frames-v3"


def material(name, color, roughness=0.62, metallic=0.0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1.0)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf is None:
        bsdf = mat.node_tree.nodes.new("ShaderNodeBsdfPrincipled")
        output = mat.node_tree.nodes.get("Material Output") or mat.node_tree.nodes.new("ShaderNodeOutputMaterial")
        mat.node_tree.links.new(bsdf.outputs["BSDF"], output.inputs["Surface"])
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


SKIN = material("SHOPKEEPER-001 | muted rose", (0.42, 0.13, 0.16))
HAIR = material("SHOPKEEPER-001 hair | charcoal", (0.07, 0.06, 0.07), 0.9)
SHIRT = material("SHOPKEEPER-001 clothing | muted mauve", (0.14, 0.025, 0.075), 0.85)
GOLD = material("PACKAGE-001 upper | muted gold", (0.48, 0.17, 0.018), 0.5)
BLACK = material("PACKAGE-001 lower | charcoal", (0.035, 0.028, 0.03), 0.55)
ZIP = material("PACKAGE-001 seal | warm gray", (0.42, 0.37, 0.30), 0.45, 0.15)
BG = material("BACKGROUND-001 | muted blue gray", (0.035, 0.055, 0.09), 0.95)
RACK = material("BACKGROUND-001 rack | dark metal", (0.07, 0.09, 0.11), 0.7, 0.35)
FLOOR = material("BACKGROUND-001 floor | dark concrete", (0.045, 0.055, 0.07), 0.95)


def assign(obj, mat):
    obj.data.materials.append(mat)
    return obj


def cube(name, location, dimensions, mat, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(location=location)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = dimensions
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        mod = obj.modifiers.new("soft edge", "BEVEL")
        mod.width = bevel
        mod.segments = 3
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
    assign(obj, mat)
    return obj


def uv_sphere(name, location, scale, mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    assign(obj, mat)
    return obj


def cylinder(name, start, end, radius, mat, apply_transform=True):
    start, end = Vector(start), Vector(end)
    delta = end - start
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=radius, depth=2.0, location=(start + end) / 2)
    obj = bpy.context.object
    obj.name = name
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(delta.normalized())
    obj.scale = (1, 1, delta.length / 2)
    if apply_transform:
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    assign(obj, mat)
    return obj


def set_look(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


def key_transform(obj, frame, location=None, rotation=None, scale=None):
    if location is not None:
        obj.location = location
        obj.keyframe_insert(data_path="location", frame=frame)
    if rotation is not None:
        obj.rotation_euler = rotation
        obj.keyframe_insert(data_path="rotation_euler", frame=frame)
    if scale is not None:
        obj.scale = scale
        obj.keyframe_insert(data_path="scale", frame=frame)


def make_package(index, x):
    root = bpy.data.objects.new(f"PACKAGE-001-{index:02d} root", None)
    bpy.context.collection.objects.link(root)
    # A flexible stand-up pouch, deliberately not a rigid carton: its soft belly,
    # visible side seams, zipper and bottom gusset make its depth legible.
    lower = cube(f"PACKAGE-001-{index:02d} charcoal flexible belly", (x, 0.10, 1.76), (0.64, 0.19, 0.78), BLACK, 0.13)
    upper = cube(f"PACKAGE-001-{index:02d} gold flexible shoulder", (x, 0.10, 2.37), (0.64, 0.17, 0.48), GOLD, 0.12)
    seal = cube(f"PACKAGE-001-{index:02d} zipper", (x, 0.10, 2.645), (0.55, 0.21, 0.045), ZIP, 0.018)
    bottom = cube(f"PACKAGE-001-{index:02d} bottom gusset", (x, 0.10, 1.36), (0.49, 0.25, 0.08), ZIP, 0.028)
    left_seam = cube(f"PACKAGE-001-{index:02d} left flexible seam", (x - 0.295, 0.10, 2.04), (0.035, 0.22, 1.13), ZIP, 0.012)
    right_seam = cube(f"PACKAGE-001-{index:02d} right flexible seam", (x + 0.295, 0.10, 2.04), (0.035, 0.22, 1.13), ZIP, 0.012)
    for child in (lower, upper, seal, bottom, left_seam, right_seam):
        child.parent = root
    return root


def set_linear_animation(obj):
    if obj.animation_data and obj.animation_data.action:
        for curve in obj.animation_data.action.fcurves:
            for point in curve.keyframe_points:
                point.interpolation = "BEZIER"


def render_sequence(scene, directory):
    # The macOS Blender bundle in this workspace has no internal FFmpeg writer.
    # Render deterministic PNG frames here; the verified local FFmpeg CLI muxes
    # them into H.264 after Blender exits.
    directory.mkdir(parents=True, exist_ok=True)
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.filepath = str(directory / "frame_")
    bpy.ops.render.render(animation=True)


def camera_z_material():
    """Encode Blender Camera Data's real View Z Depth into a grayscale render."""
    mat = bpy.data.materials.new("CAMERA-Z depth output | near white, far black")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    emission = nodes.new("ShaderNodeEmission")
    camera_data = nodes.new("ShaderNodeCameraData")
    mapper = nodes.new("ShaderNodeMapRange")
    mapper.clamp = True
    mapper.inputs["From Min"].default_value = 1.0
    mapper.inputs["From Max"].default_value = 14.0
    mapper.inputs["To Min"].default_value = 1.0
    mapper.inputs["To Max"].default_value = 0.0
    links.new(camera_data.outputs["View Z Depth"], mapper.inputs["Value"])
    links.new(mapper.outputs["Result"], emission.inputs["Color"])
    links.new(emission.outputs["Emission"], output.inputs["Surface"])
    return mat


def render_camera_z_sequence(scene, directory):
    """Render the actual camera-Z pass without depending on Blender's compositor."""
    directory.mkdir(parents=True, exist_ok=True)
    depth_mat = camera_z_material()
    original_slots = {}
    for obj in scene.objects:
        if obj.type != "MESH":
            continue
        original_slots[obj.name] = [slot.material for slot in obj.material_slots]
        obj.data.materials.clear()
        obj.data.materials.append(depth_mat)
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.filepath = str(directory / "frame_")
    bpy.ops.render.render(animation=True)
    for obj_name, materials in original_slots.items():
        obj = bpy.data.objects.get(obj_name)
        if obj is None:
            continue
        obj.data.materials.clear()
        for mat in materials:
            obj.data.materials.append(mat)


# Reset only the temporary in-memory Blender scene, never files on disk.
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)

scene = bpy.context.scene
# Blender 5.2 command-line build retains the stable Eevee enum name.
scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x = 720
scene.render.resolution_y = 1280
scene.render.resolution_percentage = 100
scene.render.fps = 30
scene.frame_start = 1
scene.frame_end = 300
scene.render.image_settings.color_mode = "RGB"
scene.world.color = (0.008, 0.01, 0.015)
scene.view_layers["ViewLayer"].use_pass_z = True

# The desktop runner limits one Blender invocation to a short window.  A caller
# may render a contiguous camera-Z frame range without modifying the model or
# changing numbering; the resulting PNG ranges combine deterministically.
render_start = int(os.environ.get("SPATIAL_FRAME_START", "1"))
render_end = int(os.environ.get("SPATIAL_FRAME_END", "300"))
if not 1 <= render_start <= render_end <= 300:
    raise ValueError("SPATIAL_FRAME_START/END must be a contiguous range within 1..300")

# Studio proxy.  The rack and lower table preserve the original low-angle retail function,
# while the geometry deliberately does not duplicate its watermark, captions or person.
cube("BACKGROUND-001 rear wall", (0, 2.5, 3.3), (8.5, 0.20, 6.6), BG)
cube("BACKGROUND-001 floor", (0, 0.5, -0.12), (10, 9, 0.20), FLOOR)
cube("BACKGROUND-001 lower counter", (0, 0.5, 0.68), (5.8, 1.05, 0.78), RACK, 0.06)
for x in (-2.8, 2.8):
    cylinder("BACKGROUND-001 rack post", (x, 1.9, 0.5), (x, 1.9, 5.2), 0.055, RACK)
cylinder("BACKGROUND-001 rack bar", (-2.8, 1.9, 5.2), (2.8, 1.9, 5.2), 0.055, RACK)
for i, x in enumerate((-2.1, -1.55, 1.55, 2.1)):
    cube(f"BACKGROUND-001 hanging garment {i+1}", (x, 1.78, 3.65), (0.38, 0.12, 1.55), SHIRT, 0.05)

# Full-frame performance proxy: body, hair silhouette, face and independently animated hands.
torso = cube("SHOPKEEPER-001 torso", (0, 0.72, 3.18), (2.15, 0.68, 2.08), SHIRT, 0.28)
neck = cylinder("SHOPKEEPER-001 neck", (0, 0.61, 4.02), (0, 0.61, 4.34), 0.22, SKIN)
head = uv_sphere("SHOPKEEPER-001 head", (0, 0.55, 4.78), (0.72, 0.62, 0.88), SKIN)
hair = uv_sphere("SHOPKEEPER-001 messy hair", (0.03, 0.72, 5.02), (0.78, 0.60, 0.83), HAIR)
hair.scale = (1.03, 1.0, 0.85)
left_eye = uv_sphere("SHOPKEEPER-001 left eye gaze proxy", (-0.24, -0.045, 4.84), (0.075, 0.045, 0.075), HAIR)
right_eye = uv_sphere("SHOPKEEPER-001 right eye gaze proxy", (0.24, -0.045, 4.84), (0.075, 0.045, 0.075), HAIR)
for x in (-0.70, 0.70):
    cylinder("SHOPKEEPER-001 shoulder arm", (x * 0.93, 0.65, 3.68), (x * 1.18, 0.28, 2.65), 0.22, SHIRT)

left_hand = uv_sphere("SHOPKEEPER-001 left cupping hand", (-1.30, -0.04, 3.20), (0.30, 0.16, 0.20), SKIN)
right_hand = uv_sphere("SHOPKEEPER-001 right cupping hand", (1.30, -0.04, 3.20), (0.30, 0.16, 0.20), SKIN)
left_forearm = cylinder("SHOPKEEPER-001 left forearm", (-1.18, 0.28, 2.65), (-1.30, -0.04, 3.20), 0.16, SKIN, apply_transform=False)
right_forearm = cylinder("SHOPKEEPER-001 right forearm", (1.18, 0.28, 2.65), (1.30, -0.04, 3.20), 0.16, SKIN, apply_transform=False)

# Three exact physical package proxies.  The centre package receives the push motion.
packages = [make_package(i + 1, x) for i, x in enumerate((-0.72, 0.0, 0.72))]
for p in packages:
    p.location = (0, 0.52, 0.0)
    key_transform(p, 1, p.location)
    key_transform(p, 114, p.location)

# Embarrassed downcast look -> resolves herself -> takes direct eye contact.
# It remains an abstract proxy, not an identity or facial-performance asset.
for obj, base in ((head, (0, 0.55, 4.78)), (hair, (0.03, 0.72, 5.02)),
                  (left_eye, (-0.24, -0.045, 4.84)), (right_eye, (0.24, -0.045, 4.84))):
    key_transform(obj, 1, base, rotation=(math.radians(10), 0, math.radians(-4)))
    key_transform(obj, 30, base, rotation=(math.radians(6), 0, math.radians(-2)))
    key_transform(obj, 58, base, rotation=(math.radians(1), 0, 0))
    key_transform(obj, 114, base, rotation=(math.radians(8), 0, math.radians(2)))
    key_transform(obj, 228, base, rotation=(math.radians(2), 0, 0))
    key_transform(obj, 300, base, rotation=(0, 0, 0))

# Performance arc: face pat (not a slap) -> hands lower -> visible, held package -> camera push.
key_transform(left_hand, 1, (-0.68, -0.15, 4.56))
key_transform(left_hand, 15, (-0.48, -0.12, 4.64))
key_transform(left_hand, 30, (-0.70, -0.15, 4.55))
key_transform(left_hand, 58, (-1.16, -0.04, 2.18))
key_transform(left_hand, 114, (-0.34, 0.35, 1.49))
key_transform(left_hand, 180, (-0.34, -0.96, 1.66))
key_transform(left_hand, 228, (-0.31, -1.90, 1.79))
key_transform(left_hand, 300, (-0.29, -2.40, 1.90))
key_transform(right_hand, 1, (0.62, -0.12, 3.95))
key_transform(right_hand, 15, (0.50, -0.12, 4.04))
key_transform(right_hand, 30, (0.68, -0.12, 3.95))
key_transform(right_hand, 58, (1.16, -0.04, 2.18))
key_transform(right_hand, 114, (0.34, 0.35, 1.49))
key_transform(right_hand, 180, (0.34, -0.96, 1.66))
key_transform(right_hand, 228, (0.31, -1.90, 1.79))
key_transform(right_hand, 300, (0.29, -2.40, 1.90))

# Rebuild forearm direction through frame-driven endpoint meshes to show actual contact.
for arm, hand, shoulder in ((left_forearm, left_hand, (-1.18, 0.28, 2.65)), (right_forearm, right_hand, (1.18, 0.28, 2.65))):
    arm.rotation_mode = "QUATERNION"
    for f in (1, 15, 30, 58, 114, 180, 228, 300):
        scene.frame_set(f)
        delta = hand.location - Vector(shoulder)
        arm.location = (Vector(shoulder) + hand.location) / 2
        arm.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(delta.normalized())
        arm.scale = (1.0, 1.0, delta.length / 2)
        arm.keyframe_insert(data_path="location", frame=f)
        arm.keyframe_insert(data_path="rotation_quaternion", frame=f)
        arm.keyframe_insert(data_path="scale", frame=f)

for p, x in zip(packages, (-0.72, 0.0, 0.72)):
    # The side packs stay in the original spatial plane.  Only the centre pouch
    # is held and pushed into the camera, giving it a visibly different depth path.
    if x == 0.0:
        key_transform(p, 115, (0, 0.50, 0.0), rotation=(0, 0, 0))
        key_transform(p, 180, (0, -0.70, 0.18))
        key_transform(p, 228, (0, -1.70, 0.30), scale=(1.05, 0.82, 1.0))
        key_transform(p, 300, (0, -2.20, 0.38), rotation=(math.radians(-3), 0, 0), scale=(1.02, 0.90, 1.0))
    else:
        key_transform(p, 115, (0, 0.52, 0.0))
        key_transform(p, 300, (0, 0.52, 0.0))

# Low camera looks up through the packages toward the actor; slow approach begins only at the product beat.
bpy.ops.object.camera_add(location=(0, -7.7, 0.42))
camera = bpy.context.object
camera.name = "CAMERA | 25 cm low angle"
camera.data.lens = 48
camera.data.sensor_width = 24
set_look(camera, (0, 0.48, 3.65))
for frame, loc, target in (
    (1, (0, -7.7, 0.42), (0, 0.48, 3.15)),
    (228, (0, -7.7, 0.42), (0, 0.48, 3.15)),
    (300, (0, -6.8, 0.50), (0, 0.18, 2.70)),
):
    camera.location = loc
    set_look(camera, target)
    camera.keyframe_insert(data_path="location", frame=frame)
    camera.keyframe_insert(data_path="rotation_euler", frame=frame)
scene.camera = camera

# Soft large-area lighting keeps the grey-model surfaces readable, while preserving occlusion.
for name, loc, energy, size, color in (
    ("KEY softbox", (-3.8, -4.2, 6.8), 350, 4.0, (1.0, 0.70, 0.58)),
    ("FILL softbox", (3.5, -2.5, 4.5), 230, 3.2, (0.48, 0.65, 1.0)),
    ("RIM", (0.0, 3.0, 6.4), 320, 2.6, (0.55, 0.62, 0.85)),
):
    bpy.ops.object.light_add(type="AREA", location=loc)
    light = bpy.context.object
    light.name = name
    light.data.energy = energy
    light.data.shape = "DISK"
    light.data.size = size
    light.data.color = color
    set_look(light, (0, 0.4, 2.8))

# Save the actual 3D spatial scene, render its RGB animatic and true camera-Z pass.
# This bypasses the unavailable background compositor by encoding Camera Data's
# View Z Depth in an emission shader; it is a deterministic projection of this scene.
scene.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND))
scene.frame_start = render_start
scene.frame_end = render_end
print(f"RENDER_RANGE {scene.frame_start}-{scene.frame_end}")
if not os.environ.get("SPATIAL_SKIP_RGB"):
    render_sequence(scene, RGB_FRAMES)
if not os.environ.get("SPATIAL_SKIP_DEPTH"):
    render_camera_z_sequence(scene, DEPTH_FRAMES)

scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGB"
scene.use_nodes = False
if not os.environ.get("SPATIAL_SKIP_KEYFRAMES"):
    for frame, filename in ((1, "keyframe-start-v3.png"), (115, "keyframe-product-enter-v3.png"), (228, "keyframe-product-push-v3.png"), (300, "keyframe-end-v3.png")):
        scene.frame_set(frame)
        scene.render.filepath = str(OUT / filename)
        bpy.ops.render.render(write_still=True)

bpy.ops.wm.save_as_mainfile(filepath=str(BLEND))
print(f"WROTE {BLEND}")
print(f"WROTE_FRAMES {RGB_FRAMES}")
print(f"WROTE_CAMERA_Z_FRAMES {DEPTH_FRAMES}")
