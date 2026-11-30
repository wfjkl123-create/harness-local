#!/usr/bin/env python3
"""Locally replace visible product-depth beats with shapewear packaging geometry.

This is a deterministic depth-control composite.  It does not generate colour
frames or a new video: it preserves the base monocular-depth stream outside the
selected product regions, and writes a separately versioned H.264 depth video.
"""

from __future__ import annotations
# BLOCKED-LOCAL-VIDEO-MODEL（2026-11-26 用户明令）：禁止在本地生成深度视频。
# 深度视频一律在 LibTV 画布点“深度动作捕捉”生成，见 docs/rules/production-lessons.md 第 3 条。
import sys as _blocked_sys
_blocked_sys.exit("已禁用：禁止本地生成深度视频，改用 LibTV。见 docs/rules/production-lessons.md 第 3 条。")


import argparse
import hashlib
import json
import subprocess
from pathlib import Path

import cv2
import numpy as np


PRESENTATION_KEYFRAMES = (
    # frame, x, y, width, height.  These are the vertical package's visible
    # holding volume.  The source jewellery stand is much taller and narrower
    # than the actual soft pouch; copying its 1:2.6 aspect ratio stretched a
    # flexible pack into a rigid-looking slab.  These poses keep the same
    # movement corridor and screen presence while keeping the physical pouch
    # near its modelled vertical 1:1.8 profile.
    (43, 150, 620, 270, 490),
    (48, 50, 300, 410, 745),
    (54, 95, 290, 390, 710),
    (60, 105, 290, 380, 690),
    (66, 90, 300, 390, 710),
    (72, 70, 350, 405, 735),
    (78, 45, 440, 390, 710),
    (83, 100, 610, 330, 600),
)

# The 8--10 s display enters from the lower-right and settles as three objects
# on a counter.  Each tuple is ``frame, (x, y, width, height), ...`` for the
# visible bounds of three upright packages.  The actual per-pixel form comes
# from three camera-Z cards rendered from the local Blender pouch model (not a
# hand-drawn rectangle or the source product's depth map).
FINAL_ROW_KEYFRAMES = (
    (264, ((46, 671, 180, 310), (262, 684, 174, 294), (470, 703, 166, 276))),
    (276, ((38, 674, 182, 306), (252, 687, 176, 290), (462, 704, 168, 274))),
    (288, ((35, 678, 180, 302), (246, 691, 176, 286), (455, 708, 170, 270))),
    (299, ((37, 682, 178, 298), (246, 695, 174, 282), (456, 712, 168, 266))),
)

# The counter is the nearest surface in this beat.  Its upper edge slopes
# slightly as the display settles; the generated packages must sit *behind* it.
FINAL_ROW_COUNTER_EDGES = (
    (249, 966, 985),
    (264, 978, 1000),
    (299, 994, 1018),
)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def product_crop_and_mask(
    product_depth: np.ndarray, product_reference: np.ndarray
) -> tuple[np.ndarray, np.ndarray]:
    """Extract the upright pouch only; studio floor/background are excluded."""
    if product_depth.shape != product_reference.shape[:2]:
        raise RuntimeError("Product depth and product reference dimensions differ")
    hsv = cv2.cvtColor(product_reference, cv2.COLOR_BGR2HSV)
    foreground = ((hsv[:, :, 1] >= 18) | (hsv[:, :, 2] <= 245)).astype(np.uint8)
    foreground = cv2.morphologyEx(
        foreground, cv2.MORPH_CLOSE, np.ones((11, 11), np.uint8)
    )
    count, labels, stats, centroids = cv2.connectedComponentsWithStats(foreground, 8)
    centre = np.array([product_depth.shape[1] / 2.0, product_depth.shape[0] / 2.0])
    candidates: list[tuple[int, float, int]] = []
    for label in range(1, count):
        x, y, width, height, area = stats[label]
        if area < product_depth.size * 0.02:
            continue
        candidates.append((int(area), -float(np.linalg.norm(centroids[label] - centre)), label))
    if not candidates:
        raise RuntimeError("Unable to isolate the supplied shapewear package")
    _, _, selected = max(candidates)
    mask = (labels == selected).astype(np.uint8) * 255
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    x, y, width, height = cv2.boundingRect(mask)
    padding = 6
    x0, y0 = max(0, x - padding), max(0, y - padding)
    x1 = min(mask.shape[1], x + width + padding)
    y1 = min(mask.shape[0], y + height + padding)
    return product_depth[y0:y1, x0:x1], mask[y0:y1, x0:x1]


def interpolate_presentation_pose(frame_index: int) -> tuple[int, int, int, int] | None:
    if frame_index < PRESENTATION_KEYFRAMES[0][0] or frame_index > PRESENTATION_KEYFRAMES[-1][0]:
        return None
    for first, second in zip(PRESENTATION_KEYFRAMES, PRESENTATION_KEYFRAMES[1:]):
        if first[0] <= frame_index <= second[0]:
            fraction = (frame_index - first[0]) / (second[0] - first[0])
            values = [
                int(round(first[offset] + (second[offset] - first[offset]) * fraction))
                for offset in range(1, 5)
            ]
            return tuple(values)  # type: ignore[return-value]
    return tuple(PRESENTATION_KEYFRAMES[-1][1:])  # type: ignore[return-value]


def interpolate_final_row_poses(
    frame_index: int,
) -> tuple[tuple[int, int, int, int], ...] | None:
    """Track the three rectangular packs through the final display beat."""
    if frame_index < FINAL_ROW_KEYFRAMES[0][0] or frame_index > FINAL_ROW_KEYFRAMES[-1][0]:
        return None
    for first, second in zip(FINAL_ROW_KEYFRAMES, FINAL_ROW_KEYFRAMES[1:]):
        if first[0] <= frame_index <= second[0]:
            fraction = (frame_index - first[0]) / (second[0] - first[0])
            return tuple(
                tuple(
                    int(round(left + (right - left) * fraction))
                    for left, right in zip(first_pose, second_pose)
                )
                for first_pose, second_pose in zip(first[1], second[1])
            )
    return tuple(FINAL_ROW_KEYFRAMES[-1][1])


def interpolate_counter_edge(frame_index: int, width: int) -> tuple[int, int]:
    """Return the counter's left/right top edge for foreground occlusion."""
    for first, second in zip(FINAL_ROW_COUNTER_EDGES, FINAL_ROW_COUNTER_EDGES[1:]):
        if first[0] <= frame_index <= second[0]:
            fraction = (frame_index - first[0]) / (second[0] - first[0])
            return (
                int(round(first[1] + (second[1] - first[1]) * fraction)),
                int(round(first[2] + (second[2] - first[2]) * fraction)),
            )
    if frame_index < FINAL_ROW_COUNTER_EDGES[0][0]:
        return FINAL_ROW_COUNTER_EDGES[0][1:]
    return FINAL_ROW_COUNTER_EDGES[-1][1:]


def final_row_original_product_mask(source_frame: np.ndarray) -> np.ndarray:
    """Select only the pale-green original display goods, not the actor or tray.

    The original goods are green/teal loops.  Their original depth needs to be
    removed before placing rectangular packs; otherwise their round depth
    contours remain visible between the new package faces.
    """
    hsv = cv2.cvtColor(source_frame, cv2.COLOR_BGR2HSV)
    hue, saturation, value = hsv[:, :, 0], hsv[:, :, 1], hsv[:, :, 2]
    green = (
        (hue >= 28)
        & (hue <= 100)
        & (saturation >= 25)
        & (value >= 65)
    ).astype(np.uint8) * 255
    region = np.zeros_like(green)
    region[600:1050, 0:720] = 255
    green = cv2.bitwise_and(green, region)
    # The rings have pale inner edges that a tight hue mask misses.  A larger,
    # still row-limited closure removes their complete old depth footprint
    # before the replacement bags enter; without it, circular contours bleed
    # through an otherwise valid new package alpha.
    green = cv2.morphologyEx(green, cv2.MORPH_CLOSE, np.ones((17, 17), np.uint8))
    green = cv2.dilate(green, np.ones((31, 31), np.uint8), iterations=2)
    return green


def final_row_target_cleanup_mask(
    poses: tuple[tuple[int, int, int, int], ...],
    width: int,
    height: int,
) -> np.ndarray:
    """Cover the outgoing geometry under the complete new pouch footprints.

    The source-green key catches the visible loop exteriors, but cannot see
    neutral/white inner loop pixels in a depth map.  Each new pouch therefore
    gets a small, explicit cleanup margin before compositing.  This repair is
    restricted to the package footprints plus the short outgoing support-stems.
    The preserved counter lip is reconstructed from this repaired pre-product
    map afterwards, rather than reintroducing the old stands from base depth.
    """
    cleanup = np.zeros((height, width), dtype=np.uint8)
    for x, y, package_width, package_height in poses:
        margin_x = max(12, int(round(package_width * 0.12)))
        margin_y = max(10, int(round(package_height * 0.055)))
        lower_stem_margin = max(42, int(round(package_height * 0.22)))
        x0, y0 = max(0, x - margin_x), max(0, y - margin_y)
        x1 = min(width, x + package_width + margin_x)
        y1 = min(height, y + package_height + lower_stem_margin)
        cleanup[y0:y1, x0:x1] = 255
    return cleanup


def erase_original_row_depth(
    base: np.ndarray,
    source_frame: np.ndarray,
    poses: tuple[tuple[int, int, int, int], ...],
    counter: np.ndarray,
) -> np.ndarray:
    """Reconstruct all outgoing loop depth that can leak through a pouch edge."""
    cleanup = cv2.bitwise_or(
        final_row_original_product_mask(source_frame),
        final_row_target_cleanup_mask(poses, base.shape[1], base.shape[0]),
    )
    if int(np.count_nonzero(cleanup)) < 120:
        return base
    repaired = cv2.inpaint(
        np.clip(np.round(base * 255.0), 0, 255).astype(np.uint8),
        cleanup,
        11,
        cv2.INPAINT_NS,
    )
    return repaired.astype(np.float32) / 255.0


def detect_red_tray(frame: np.ndarray) -> tuple[int, int, int, int] | None:
    """Find only the short, lower-centre red tray product beat."""
    hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
    red = (
        ((hsv[:, :, 0] <= 8) | (hsv[:, :, 0] >= 172))
        & (hsv[:, :, 1] >= 100)
        & (hsv[:, :, 2] >= 80)
    ).astype(np.uint8)
    region = np.zeros_like(red)
    region[630:1050, 170:600] = 1
    count, _, stats, _ = cv2.connectedComponentsWithStats(red * region, 8)
    candidates: list[tuple[int, int, int, int, int]] = []
    for label in range(1, count):
        x, y, width, height, area = (int(value) for value in stats[label])
        if area >= 3000 and width >= 80 and height >= 40:
            candidates.append((area, x, y, width, height))
    if not candidates:
        return None
    _, x, y, width, height = max(candidates)
    return x, y, width, height


def skin_occlusion_mask(source_frame: np.ndarray) -> np.ndarray:
    """Keep visible hands in front of the new package depth where they overlap."""
    ycrcb = cv2.cvtColor(source_frame, cv2.COLOR_BGR2YCrCb)
    y, cr, cb = ycrcb[:, :, 0], ycrcb[:, :, 1], ycrcb[:, :, 2]
    skin = ((y >= 55) & (cr >= 132) & (cr <= 184) & (cb >= 78) & (cb <= 140)).astype(np.uint8)
    skin = cv2.morphologyEx(skin, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    # ``skin`` is already a 0/1 Boolean field.  Dividing it by 255 here would
    # make the subsequent foreground restoration at most 0.004 opaque, which
    # is why earlier candidates drew the bag on top of every finger.
    return cv2.GaussianBlur(skin.astype(np.float32), (0, 0), 1.2)


def tray_fingertip_occlusion_mask(
    pose: tuple[int, int, int, int], width: int, height: int
) -> np.ndarray:
    """Restore only the few fingers that cross the moving package edge.

    The red/gold source product shares a similar YCrCb range with the actor's
    skin, so a generic skin-key restores old jewellery as though it were a
    hand.  The filmed pose is stable enough to use three small, tracked
    fingertip overlaps at the upper edge.  They sample the locked base depth
    only where a real finger naturally crosses the new horizontal pouch;
    neither the old tray centre nor the lower support hand is restored.
    """
    x, y, package_width, package_height = pose
    mask = np.zeros((height, width), dtype=np.float32)
    axis_x = max(8, int(round(package_width * 0.052)))
    axis_y = max(9, int(round(package_height * 0.115)))
    for offset in (0.16, 0.29, 0.42):
        centre = (
            int(round(x + package_width * offset)),
            int(round(y + package_height * 0.095)),
        )
        cv2.ellipse(mask, centre, (axis_x, axis_y), -24.0, 0.0, 360.0, 1.0, -1)
    return cv2.GaussianBlur(mask, (0, 0), 0.8)


def package_layer(
    crop: np.ndarray,
    mask: np.ndarray,
    width: int,
    height: int,
    pose: tuple[int, int, int, int],
) -> tuple[np.ndarray, np.ndarray]:
    """Resize the upright product-depth proxy into one tracked target volume."""
    x, y, target_width, target_height = pose
    target_width = min(max(1, target_width), width)
    target_height = min(max(1, target_height), height)
    x = min(max(0, x), width - target_width)
    y = min(max(0, y), height - target_height)
    resized_depth = cv2.resize(crop, (target_width, target_height), interpolation=cv2.INTER_CUBIC)
    resized_mask = cv2.resize(mask, (target_width, target_height), interpolation=cv2.INTER_LINEAR)
    layer = np.zeros((height, width), dtype=np.float32)
    alpha = np.zeros((height, width), dtype=np.float32)
    # The supplied product map is nearly fronto-parallel, so its raw values are
    # intentionally supplemented with a local distance field.  This preserves
    # the package's actual silhouette while giving the centre/edge relationship
    # of a soft filled pouch instead of a flat white card.
    signed_shape = cv2.distanceTransform((resized_mask >= 128).astype(np.uint8), cv2.DIST_L2, 5)
    signed_shape /= max(float(signed_shape.max()), 1.0)
    raw_depth = resized_depth.astype(np.float32) / 255.0
    pouch_depth = 0.38 + raw_depth * 0.30 + np.sqrt(signed_shape) * 0.22
    layer[y : y + target_height, x : x + target_width] = pouch_depth
    alpha[y : y + target_height, x : x + target_width] = cv2.GaussianBlur(
        resized_mask.astype(np.float32) / 255.0, (0, 0), 1.5
    )
    return layer, alpha


def rectangular_package_layer(
    crop: np.ndarray,
    width: int,
    height: int,
    pose: tuple[int, int, int, int],
    depth_rank: float,
) -> tuple[np.ndarray, np.ndarray]:
    """Rasterise one rectangular package as a depth volume, not a pasted card.

    The front face is sampled from the supplied package depth, while an explicit
    top and side face gives it a box-like front/back relationship.  That is the
    geometric change required to replace the original circular objects.
    """
    x, y, package_width, package_height = pose
    package_width = min(max(24, package_width), width)
    package_height = min(max(48, package_height), height)
    x = min(max(0, x), width - package_width)
    y = min(max(0, y), height - package_height)
    bevel_x = max(5, int(round(package_width * 0.10)))
    bevel_y = max(6, int(round(package_height * 0.045)))
    front_x0 = x + bevel_x
    front_y0 = y + bevel_y
    front_x1 = x + package_width
    front_y1 = y + package_height

    local_depth = cv2.resize(
        crop, (front_x1 - front_x0, front_y1 - front_y0), interpolation=cv2.INTER_CUBIC
    ).astype(np.float32) / 255.0
    yy, xx = np.mgrid[0 : local_depth.shape[0], 0 : local_depth.shape[1]]
    bevel = np.minimum.reduce(
        (
            xx / max(local_depth.shape[1] * 0.11, 1.0),
            (local_depth.shape[1] - 1 - xx) / max(local_depth.shape[1] * 0.11, 1.0),
            yy / max(local_depth.shape[0] * 0.055, 1.0),
            (local_depth.shape[0] - 1 - yy) / max(local_depth.shape[0] * 0.055, 1.0),
        )
    )
    bevel = np.clip(bevel, 0.0, 1.0)
    front_depth = np.clip(depth_rank + local_depth * 0.13 + bevel * 0.055, 0.0, 0.97)

    layer = np.zeros((height, width), dtype=np.float32)
    alpha = np.zeros((height, width), dtype=np.float32)
    front = np.array(
        [[front_x0, front_y0], [front_x1 - 1, front_y0], [front_x1 - 1, front_y1 - 1], [front_x0, front_y1 - 1]],
        dtype=np.int32,
    )
    top = np.array(
        [[x, y], [front_x1 - 1, y], [front_x1 - 1, front_y0], [front_x0, front_y0]], dtype=np.int32
    )
    side = np.array(
        [[x, y], [front_x0, front_y0], [front_x0, front_y1 - 1], [x, front_y1 - bevel_y]], dtype=np.int32
    )
    cv2.fillConvexPoly(alpha, top, 1.0)
    cv2.fillConvexPoly(alpha, side, 1.0)
    cv2.fillConvexPoly(alpha, front, 1.0)
    cv2.fillConvexPoly(layer, top, max(0.0, depth_rank - 0.10))
    cv2.fillConvexPoly(layer, side, max(0.0, depth_rank - 0.16))
    layer[front_y0:front_y1, front_x0:front_x1] = front_depth
    alpha = cv2.GaussianBlur(alpha, (0, 0), 0.65)
    return layer, alpha


def load_camera_z_card(path: Path) -> tuple[np.ndarray, np.ndarray]:
    """Load one local Blender-rendered camera-Z card and its coverage alpha.

    The card must be RGBA: RGB encodes the model's camera-space Z ordering and
    alpha is the exact rendered package silhouette.  Keeping those two channels
    together is what lets the final beat retain the pouch bulge, heat-seal,
    side seams and gusset instead of reverting to a rectangular overlay.
    """
    card = cv2.imread(str(path), cv2.IMREAD_UNCHANGED)
    if card is None or card.ndim != 3 or card.shape[2] != 4:
        raise RuntimeError(f"Expected an RGBA Blender camera-Z card: {path}")
    if np.issubdtype(card.dtype, np.integer):
        scale = float(np.iinfo(card.dtype).max)
    else:
        scale = 1.0
    depth = card[:, :, 0].astype(np.float32) / scale
    alpha = card[:, :, 3].astype(np.float32) / scale
    if int(np.count_nonzero(alpha > 0.02)) < 100:
        raise RuntimeError(f"Blender camera-Z card has no usable package coverage: {path}")
    x, y, width, height = cv2.boundingRect((alpha > 0.02).astype(np.uint8))
    padding = 3
    x0, y0 = max(0, x - padding), max(0, y - padding)
    x1, y1 = min(alpha.shape[1], x + width + padding), min(alpha.shape[0], y + height + padding)
    return depth[y0:y1, x0:x1], alpha[y0:y1, x0:x1]


def blender_package_depth_layer(
    camera_z: np.ndarray,
    camera_alpha: np.ndarray,
    width: int,
    height: int,
    pose: tuple[int, int, int, int],
    depth_rank: float,
    detail_contrast: float | None = None,
    rotation_quarters: int = 0,
) -> tuple[np.ndarray, np.ndarray]:
    """Place one 3D pouch camera-Z rendering into its tracked final-row pose.

    This function intentionally does no procedural beveling or distance-field
    drawing.  Its per-pixel depth is the Z-buffer output from the editable
    Blender package geometry, so its volume is dictated by the actual model.
    """
    x, y, target_width, target_height = pose
    target_width = min(max(24, target_width), width)
    target_height = min(max(48, target_height), height)
    x = min(max(0, x), width - target_width)
    y = min(max(0, y), height - target_height)
    rotation_quarters %= 4
    if rotation_quarters:
        rotate_code = {
            1: cv2.ROTATE_90_CLOCKWISE,
            2: cv2.ROTATE_180,
            3: cv2.ROTATE_90_COUNTERCLOCKWISE,
        }[rotation_quarters]
        camera_z = cv2.rotate(camera_z, rotate_code)
        camera_alpha = cv2.rotate(camera_alpha, rotate_code)
    z = cv2.resize(camera_z, (target_width, target_height), interpolation=cv2.INTER_CUBIC)
    alpha_local = cv2.resize(camera_alpha, (target_width, target_height), interpolation=cv2.INTER_CUBIC)
    alpha_local = np.clip(alpha_local, 0.0, 1.0)
    # Bright values are nearer in the local Blender Z card.  The legacy direct
    # mapping below is physically ordered but can compress a thin soft pouch
    # into a visually flat rectangle once it is encoded with the full scene.
    # The optional mapping retains the same camera-Z order while expanding its
    # *measured* P2--P98 local range around the package's scene rank.  It does
    # not draw a synthetic bulge: every local variation still comes from the
    # Blender mesh's Z buffer.  The scene rank keeps independently rendered
    # views comparable in the final composition.
    if detail_contrast is None:
        volume = np.clip(depth_rank + z * 0.28, 0.0, 0.98)
    else:
        support = z[alpha_local > 0.02]
        if support.size < 100:
            raise RuntimeError("Blender camera-Z card has insufficient visible support")
        local_near, local_far = (float(value) for value in np.quantile(support, (0.02, 0.98)))
        if local_far - local_near < 1e-5:
            raise RuntimeError("Blender camera-Z card has no measurable soft-pouch depth range")
        local = np.clip((z - local_near) / (local_far - local_near), 0.0, 1.0)
        volume = np.clip(depth_rank + 0.20 + (local - 0.5) * detail_contrast, 0.0, 0.98)
    layer = np.zeros((height, width), dtype=np.float32)
    alpha = np.zeros((height, width), dtype=np.float32)
    layer[y : y + target_height, x : x + target_width] = volume
    alpha[y : y + target_height, x : x + target_width] = cv2.GaussianBlur(
        alpha_local, (0, 0), 0.45
    )
    return layer, alpha


def counter_foreground_mask(
    frame_index: int, width: int, height: int
) -> np.ndarray:
    """Make the preserved counter edge occlude the lower portion of packages."""
    left_y, right_y = interpolate_counter_edge(frame_index, width)
    # The visible lip is slightly higher than the deepest bright counter body
    # in the base depth.  Starting the occlusion 34 px above the measured
    # body removes a false fully-exposed pouch bottom and produces a genuine
    # foreground overlap at 720p instead of a mere tangent contact.
    left_y = max(0, left_y - 34)
    right_y = max(0, right_y - 34)
    mask = np.zeros((height, width), dtype=np.float32)
    cv2.fillConvexPoly(
        mask,
        np.array([[0, left_y], [width - 1, right_y], [width - 1, height - 1], [0, height - 1]], dtype=np.int32),
        1.0,
    )
    return cv2.GaussianBlur(mask, (0, 0), 1.0)


def reconstructed_counter_depth(base: np.ndarray, counter: np.ndarray) -> np.ndarray:
    """Make one continuous depth ribbon for the counter foreground.

    Repairing the outgoing product supports one package at a time creates three
    vertical inpaint seams.  The counter is one continuous plane, so estimate a
    robust depth level for each scanline from the whole frame, smooth those
    levels down the slope, then replace the complete foreground band at once.
    This is deterministic depth reconstruction, not a generated image.
    """
    height, width = base.shape
    levels = np.zeros(height, dtype=np.float32)
    previous = float(np.quantile(base[-1], 0.75))
    for y in range(height):
        if float(counter[y].max()) <= 0.01:
            levels[y] = previous
            continue
        # The bright counter occupies most of a foreground scanline.  A high
        # quantile rejects darker actor/background pixels and product stands.
        previous = float(np.quantile(base[y], 0.78))
        levels[y] = previous
    levels = cv2.GaussianBlur(levels.reshape(-1, 1), (0, 0), 9.0).reshape(-1)
    surface = np.repeat(levels[:, None], width, axis=1)
    return base * (1.0 - counter) + surface * counter


def embed_pose_behind_counter(
    frame_index: int,
    pose: tuple[int, int, int, int],
    width: int,
    height: int,
) -> tuple[int, int, int, int]:
    """Place final-row packs slightly behind the real counter lip.

    This preserves a visible lower-edge occlusion.  Earlier keyframes left the
    product bottoms above the lip at the end of the shot, making them float.
    """
    x, _, package_width, package_height = pose
    left_y, right_y = interpolate_counter_edge(frame_index, width)
    centre_x = min(max(x + package_width / 2.0, 0.0), float(width - 1))
    edge_y = left_y + (right_y - left_y) * (centre_x / max(width - 1, 1))
    # Put a material portion of the lower pouch *behind* the counter.  A 5%
    # overlap was too slight at 720p: the full bottom silhouette remained
    # visible as a floating hard edge.  This keeps 14% (at least 22 px) under
    # the preserved counter lip, which is large enough to read as contact.
    desired_bottom = int(round(edge_y + max(22, package_height * 0.14)))
    y = min(max(0, desired_bottom - package_height), height - package_height)
    return (x, y, package_width, package_height)


def alpha_support(alpha: np.ndarray, radius: int = 7) -> np.ndarray:
    """Small expansion used only for front-occlusion restoration."""
    support = cv2.dilate(
        (alpha > 0.02).astype(np.uint8),
        np.ones((radius, radius), np.uint8),
        iterations=1,
    ).astype(np.float32)
    return support


def restore_foreground_occlusion(
    composite: np.ndarray,
    base: np.ndarray,
    source_frame: np.ndarray,
    support: np.ndarray,
    counter: np.ndarray | None = None,
    include_hands: bool = True,
    hand_mask: np.ndarray | None = None,
    counter_depth: np.ndarray | None = None,
) -> np.ndarray:
    """Restore hand/counter pixels by alpha replacement, never max blending."""
    if hand_mask is not None:
        hand = cv2.GaussianBlur(hand_mask * support, (0, 0), 0.75)
    elif include_hands:
        hand = cv2.GaussianBlur(skin_occlusion_mask(source_frame) * support, (0, 0), 1.0)
    else:
        hand = np.zeros_like(support)
    counter_occ = (
        cv2.GaussianBlur(counter * support, (0, 0), 1.2)
        if counter is not None
        else np.zeros_like(hand)
    )
    occlusion = np.maximum(hand, counter_occ)
    # When an outgoing product stand sits in the counter zone, the base depth
    # itself contains the unwanted stand.  Use the locally repaired pre-product
    # map for counter restoration in that beat; elsewhere it equals base.
    counter_source = base if counter_depth is None else counter_depth
    restored = composite * (1.0 - counter_occ) + counter_source * counter_occ
    return restored * (1.0 - hand) + base * hand


def beat_fade(frame_index: int, start: int, end: int) -> float:
    if frame_index < start or frame_index > end:
        return 0.0
    return min(1.0, (frame_index - start + 1) / 3.0, (end - frame_index + 1) / 3.0)


def run(arguments: argparse.Namespace) -> dict[str, object]:
    paths = (
        arguments.base_depth_video,
        arguments.source_video,
        arguments.product_depth_image,
        arguments.product_reference,
        *arguments.final_row_3d_depth_views,
    )
    if not all(path.is_file() for path in paths):
        raise FileNotFoundError("All input files must exist")
    if arguments.output.exists() or arguments.metadata.exists():
        raise FileExistsError("Versioned output and metadata targets must not already exist")
    hashes = tuple(sha256(path) for path in paths)
    base_hash_before, source_hash_before, product_hash, reference_hash = hashes[:4]
    camera_z_hashes = hashes[4:]
    base_capture = cv2.VideoCapture(str(arguments.base_depth_video))
    source_capture = cv2.VideoCapture(str(arguments.source_video))
    if not base_capture.isOpened() or not source_capture.isOpened():
        raise RuntimeError("Cannot open source or base depth video")
    width = int(round(base_capture.get(cv2.CAP_PROP_FRAME_WIDTH)))
    height = int(round(base_capture.get(cv2.CAP_PROP_FRAME_HEIGHT)))
    fps = float(base_capture.get(cv2.CAP_PROP_FPS))
    frame_count = int(round(base_capture.get(cv2.CAP_PROP_FRAME_COUNT)))
    source_profile = (
        int(round(source_capture.get(cv2.CAP_PROP_FRAME_WIDTH))),
        int(round(source_capture.get(cv2.CAP_PROP_FRAME_HEIGHT))),
        float(source_capture.get(cv2.CAP_PROP_FPS)),
        int(round(source_capture.get(cv2.CAP_PROP_FRAME_COUNT))),
    )
    if (width, height, round(fps), frame_count) != (720, 1280, 30, 300):
        raise RuntimeError("Expected the locked 720x1280, 30 fps, 300-frame base depth source")
    if source_profile != (width, height, fps, frame_count):
        raise RuntimeError("Source video timing or geometry differs from the base depth stream")
    product_depth = cv2.imread(str(arguments.product_depth_image), cv2.IMREAD_GRAYSCALE)
    product_reference = cv2.imread(str(arguments.product_reference), cv2.IMREAD_COLOR)
    if product_depth is None or product_reference is None:
        raise RuntimeError("Cannot decode the supplied product reference or depth image")
    crop, mask = product_crop_and_mask(product_depth, product_reference)
    camera_z_cards = tuple(load_camera_z_card(path) for path in arguments.final_row_3d_depth_views)
    arguments.output.parent.mkdir(parents=True, exist_ok=True)
    encoder = subprocess.Popen(
        [
            "ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-n",
            "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{width}x{height}", "-r", "30", "-i", "-",
            "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "15", "-pix_fmt", "yuv420p",
            "-movflags", "+faststart", str(arguments.output),
        ],
        stdin=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    if encoder.stdin is None:
        raise RuntimeError("Could not open local H.264 encoder")
    changed: list[dict[str, object]] = []
    try:
        for index in range(frame_count):
            base_ok, base_frame = base_capture.read()
            source_ok, source_frame = source_capture.read()
            if not base_ok or not source_ok:
                raise RuntimeError(f"Input ended early at frame {index}")
            base = cv2.cvtColor(base_frame, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0
            final_row_poses = interpolate_final_row_poses(index)
            if final_row_poses is not None:
                if arguments.embed_final_row_into_counter:
                    final_row_poses = tuple(
                        embed_pose_behind_counter(index, pose, width, height)
                        for pose in final_row_poses
                    )
                # First delete the old green circular-product depth from the
                # original map, including neutral pixels inside its former
                # footprint.  The real counter is explicitly excluded from
                # this repair before the actual Z-buffer pouches are inserted.
                counter = counter_foreground_mask(index, width, height)
                counter_base = reconstructed_counter_depth(base, counter)
                composite = erase_original_row_depth(
                    counter_base, source_frame, final_row_poses, counter
                )
                repaired_counter_depth = composite.copy()
                combined_alpha = np.zeros((height, width), dtype=np.float32)
                # The first tracked package frame coincides with the counter
                # entering foreground.  A fractional alpha at this point
                # exposes outgoing circular-product depth inside the new bags;
                # use full Alpha after the old geometry has been repaired.
                entry_fade = 1.0
                for package_index, row_pose in enumerate(final_row_poses):
                    card_index = 1 if arguments.final_row_front_card_all else package_index
                    camera_z, camera_alpha = camera_z_cards[card_index]
                    layer, alpha = blender_package_depth_layer(
                        camera_z,
                        camera_alpha,
                        width,
                        height,
                        row_pose,
                        depth_rank=0.48 + package_index * 0.024,
                        detail_contrast=arguments.camera_z_detail_contrast,
                    )
                    alpha *= entry_fade
                    composite = composite * (1.0 - alpha) + layer * alpha
                    combined_alpha = np.maximum(combined_alpha, alpha)
                composite = restore_foreground_occlusion(
                    composite,
                    base,
                    source_frame,
                    alpha_support(combined_alpha),
                    counter,
                    include_hands=False,
                    counter_depth=repaired_counter_depth,
                )
                output = np.clip(np.round(composite * 255.0), 0, 255).astype(np.uint8)
                changed.append(
                    {
                        "frame": index,
                        "timeSeconds": round(index / fps, 3),
                        "beat": "final_row_blender_camera_z_packages",
                        "targetRects": [
                            {"x": pose[0], "y": pose[1], "width": pose[2], "height": pose[3]}
                            for pose in final_row_poses
                        ],
                        "originalCircularProductPixelsRemoved": int(
                            np.count_nonzero(final_row_original_product_mask(source_frame))
                        ),
                    }
                )
            elif not arguments.final_row_only:
                pose = interpolate_presentation_pose(index)
                beat_name = "presentation"
                if pose is None and 110 <= index <= 140:
                    tray = detect_red_tray(source_frame)
                    if tray is not None:
                        x, y, tray_width, tray_height = tray
                        # The source hand pose presents a shallow horizontal
                        # tray.  The same tall soft bag is turned sideways in
                        # this beat so fingers can plausibly pass in front of
                        # it; it returns upright only on the final counter row.
                        package_width = min(330, max(200, int(round(tray_width * 1.05))))
                        # Keep the real package's rotated 1:1.43 silhouette
                        # legible.  The older 0.52 height flattened it into a
                        # shallow rigid bar, hiding the heat-seal and soft
                        # side-fold cues even though the underlying card was
                        # a genuine Blender pouch.
                        package_height = min(210, max(120, int(round(package_width * 0.66))))
                        pose = (
                            int(round(x + tray_width / 2.0 - package_width / 2.0)),
                            int(round(y + tray_height / 2.0 - package_height / 2.0)),
                            package_width,
                            package_height,
                        )
                        beat_name = "red_tray"
                if pose is not None:
                    if arguments.all_beats_3d:
                        # A sampled source-depth crop can only provide a rough
                        # silhouette and tends to read as a flat card.  When
                        # explicitly requested, use the local Blender Z-buffer
                        # for these moving product beats too, so the depth map
                        # retains the same heat-seal, side-gusset and flexible
                        # front-volume geometry as the final counter row.
                        # The v10 front camera-Z card exposes bilateral folds,
                        # local compression channels and the wavy seal.  In a
                        # large portrait presentation it reads more clearly
                        # than the narrow three-quarter side card.
                        card_index = 1
                        camera_z, camera_alpha = camera_z_cards[card_index]
                        layer, alpha = blender_package_depth_layer(
                            camera_z,
                            camera_alpha,
                            width,
                            height,
                            pose,
                            depth_rank=0.50,
                            detail_contrast=arguments.camera_z_detail_contrast,
                            rotation_quarters=1 if beat_name == "red_tray" else 0,
                        )
                    else:
                        layer, alpha = package_layer(crop, mask, width, height, pose)
                    fade = beat_fade(index, 43, 83) if beat_name == "presentation" else 1.0
                    alpha *= fade
                    composite = base * (1.0 - alpha) + layer * alpha
                    foreground_fingers = (
                        tray_fingertip_occlusion_mask(pose, width, height)
                        if beat_name == "red_tray"
                        else None
                    )
                    composite = restore_foreground_occlusion(
                        composite,
                        base,
                        source_frame,
                        alpha_support(alpha),
                        include_hands=False,
                        hand_mask=foreground_fingers,
                    )
                    output = np.clip(np.round(composite * 255.0), 0, 255).astype(np.uint8)
                    if float(alpha.max()) > 0.01:
                        changed.append(
                            {
                                "frame": index,
                                "timeSeconds": round(index / fps, 3),
                                "beat": beat_name,
                                "targetRect": {"x": pose[0], "y": pose[1], "width": pose[2], "height": pose[3]},
                                "orientation": "landscape" if beat_name == "red_tray" else "portrait",
                            }
                        )
                else:
                    output = np.clip(np.round(base * 255.0), 0, 255).astype(np.uint8)
            else:
                output = np.clip(np.round(base * 255.0), 0, 255).astype(np.uint8)
            encoder.stdin.write(output.tobytes())
    finally:
        if encoder.stdin is not None:
            encoder.stdin.close()
        base_capture.release()
        source_capture.release()
    stderr = encoder.stderr.read().decode("utf-8", errors="replace") if encoder.stderr else ""
    if encoder.wait() != 0:
        raise RuntimeError(f"Local H.264 encoding failed: {stderr}")
    if sha256(arguments.base_depth_video) != base_hash_before or sha256(arguments.source_video) != source_hash_before:
        raise RuntimeError("Input immutability check failed")
    if not arguments.output.is_file():
        raise RuntimeError("Expected output video was not written")
    metadata: dict[str, object] = {
        "kind": "derived_depth_control_composite",
        "method": "local deterministic object-removal and Blender camera-Z shapewear-package depth reconstruction",
        "baseDepthVideo": str(arguments.base_depth_video),
        "baseDepthSha256": base_hash_before,
        "sourceVideo": str(arguments.source_video),
        "sourceVideoSha256": source_hash_before,
        "productDepthImage": str(arguments.product_depth_image),
        "productDepthSha256": product_hash,
        "productDepthRole": (
            "input-structure validation only; all visible replacement beats use the listed local Blender camera-Z cards"
            if arguments.all_beats_3d
            else "legacy deterministic depth fallback for beats that do not use Blender camera-Z"
        ),
        "productReference": str(arguments.product_reference),
        "productReferenceSha256": reference_hash,
        "finalRowBlenderCameraZViews": [
            {
                "path": str(path),
                "sha256": card_hash,
                "role": role,
            }
            for path, card_hash, role in zip(
                arguments.final_row_3d_depth_views,
                camera_z_hashes,
                ("left_three_quarter", "front", "right_three_quarter"),
            )
        ],
        "outputVideo": str(arguments.output),
        "outputVideoSha256": sha256(arguments.output),
        "profile": {"width": width, "height": height, "fps": fps, "frameCount": frame_count, "audio": False},
        "replacementFrames": changed,
        "replacementFrameCount": len(changed),
        "finalRowOnly": arguments.final_row_only,
        "allProductBeatsUseBlenderCameraZ": arguments.all_beats_3d,
        "visibleProductGeometry": (
            "local Blender camera-Z cards listed in finalRowBlenderCameraZViews"
            if arguments.all_beats_3d
            else "mixed: legacy product depth plus the listed Blender camera-Z cards"
        ),
        "cameraZDetailContrast": arguments.camera_z_detail_contrast,
        "finalRowFrontCardAll": arguments.final_row_front_card_all,
        "finalRowEmbeddedBehindCounter": arguments.embed_final_row_into_counter,
        "finalRowBeat": {
            "frames": [FINAL_ROW_KEYFRAMES[0][0], FINAL_ROW_KEYFRAMES[-1][0]],
            "seconds": [
                round(FINAL_ROW_KEYFRAMES[0][0] / fps, 3),
                round(FINAL_ROW_KEYFRAMES[-1][0] / fps, 3),
            ],
            "replacement": "three tracked shapewear-package camera-Z volumes rendered from an editable local Blender pouch model",
            "counterOcclusion": "preserved from the base depth stream",
            "outgoingGeometry": "pale-green circular products selected and locally inpainted before replacement",
        },
        "notes": [
            "Only product-depth regions are rebuilt; no colour frames, source speech, logo, or texture are carried into the output.",
            "This is a derived control map, not a new monocular-depth estimation or a final colour video.",
            "The 8--10 s package surfaces come from local 3D camera-Z cards with alpha silhouettes; the original green circular product depth was removed first.",
            "Visible hands and the counter are retained as foreground depth where they overlap the reconstructed package volumes.",
        ],
    }
    arguments.metadata.write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return metadata


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-depth-video", required=True, type=Path)
    parser.add_argument("--source-video", required=True, type=Path)
    parser.add_argument("--product-depth-image", required=True, type=Path)
    parser.add_argument("--product-reference", required=True, type=Path)
    parser.add_argument(
        "--final-row-3d-depth-views",
        required=True,
        type=Path,
        nargs=3,
        metavar=("LEFT_THREE_QUARTER", "FRONT", "RIGHT_THREE_QUARTER"),
        help="three RGBA camera-Z cards rendered from the local Blender package model",
    )
    parser.add_argument(
        "--final-row-only",
        action="store_true",
        help="keep prior approved product replacements from the base stream and rebuild only frames 8--10",
    )
    parser.add_argument(
        "--all-beats-3d",
        action="store_true",
        help="use Blender camera-Z package volumes for moving presentation/tray beats as well as the final row",
    )
    parser.add_argument(
        "--camera-z-detail-contrast",
        type=float,
        default=None,
        help="expand each Blender camera-Z card's measured P2--P98 range around its scene rank; omitted preserves legacy direct mapping",
    )
    parser.add_argument(
        "--final-row-front-card-all",
        action="store_true",
        help="use the most readable front soft-pouch camera-Z card for every final-row pack while preserving each tracked position, scale and foreground occlusion",
    )
    parser.add_argument(
        "--embed-final-row-into-counter",
        action="store_true",
        help="move each final-row package behind the interpolated counter lip so its lower edge is visibly occluded",
    )
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--metadata", required=True, type=Path)
    metadata = run(parser.parse_args())
    print(json.dumps({"output": metadata["outputVideo"], "replacementFrameCount": metadata["replacementFrameCount"]}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
