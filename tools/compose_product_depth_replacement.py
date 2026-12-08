#!/usr/bin/env python3
"""Replace the middle product-volume cue in a depth video with a product depth map.

This is a depth-control composite only: it deliberately contains no source color,
dialogue, logo or product texture.  The source depth video stays read-only.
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


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def product_crop_and_mask(
    product_depth: np.ndarray,
    product_reference: np.ndarray,
) -> tuple[np.ndarray, np.ndarray]:
    """Return a rotated product-depth crop and silhouette mask.

    The crop is intentionally unplaced.  Its per-frame position is derived from
    the product that is actually visible in the original source frame.
    """
    if product_reference.shape[:2] != product_depth.shape[:2]:
        raise RuntimeError("Product reference and product depth dimensions must match")
    # The depth map includes the white studio floor under the pouch.  Derive the
    # silhouette from the supplied product photograph instead: white background
    # is low-saturation/high-value, while the yellow and black pouch are not.
    hsv = cv2.cvtColor(product_reference, cv2.COLOR_BGR2HSV)
    binary = ((hsv[:, :, 1] >= 18) | (hsv[:, :, 2] <= 245)).astype(np.uint8)
    binary = cv2.morphologyEx(binary, cv2.MORPH_CLOSE, np.ones((11, 11), np.uint8))
    label_count, labels, stats, centroids = cv2.connectedComponentsWithStats(binary, connectivity=8)
    image_center = np.array([product_depth.shape[1] / 2.0, product_depth.shape[0] / 2.0])
    candidates = []
    for label in range(1, label_count):
        x, y, width, height, area = stats[label]
        if area < product_depth.size * 0.02:
            continue
        distance = float(np.linalg.norm(centroids[label] - image_center))
        candidates.append((area, -distance, label))
    if not candidates:
        raise RuntimeError("Could not isolate a product silhouette from the product depth image")
    _, _, label = max(candidates)
    mask = (labels == label).astype(np.uint8) * 255
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    x, y, width, height = cv2.boundingRect(mask)
    margin = 6
    x0 = max(0, x - margin)
    y0 = max(0, y - margin)
    x1 = min(mask.shape[1], x + width + margin)
    y1 = min(mask.shape[0], y + height + margin)
    depth_crop = product_depth[y0:y1, x0:x1]
    mask_crop = mask[y0:y1, x0:x1]
    # The product is shown as a shallow landscape pouch in the original middle beat.
    depth_crop = cv2.rotate(depth_crop, cv2.ROTATE_90_CLOCKWISE)
    mask_crop = cv2.rotate(mask_crop, cv2.ROTATE_90_CLOCKWISE)
    return depth_crop, mask_crop


def place_product_layer(
    product_depth_crop: np.ndarray,
    product_mask_crop: np.ndarray,
    canvas_width: int,
    canvas_height: int,
    target_x: int,
    target_y: int,
    target_width: int,
    target_height: int,
) -> tuple[np.ndarray, np.ndarray]:
    """Place the pouch depth crop on a single frame without overflowing it."""
    target_width = min(target_width, canvas_width)
    target_height = min(target_height, canvas_height)
    target_x = min(max(0, target_x), canvas_width - target_width)
    target_y = min(max(0, target_y), canvas_height - target_height)
    depth_crop = cv2.resize(
        product_depth_crop, (target_width, target_height), interpolation=cv2.INTER_CUBIC
    )
    mask_crop = cv2.resize(
        product_mask_crop, (target_width, target_height), interpolation=cv2.INTER_LINEAR
    )

    layer = np.zeros((canvas_height, canvas_width), dtype=np.float32)
    alpha = np.zeros((canvas_height, canvas_width), dtype=np.float32)
    x1, y1 = target_x + target_width, target_y + target_height
    layer[target_y:y1, target_x:x1] = 0.48 + (depth_crop.astype(np.float32) / 255.0) * 0.35
    alpha[target_y:y1, target_x:x1] = cv2.GaussianBlur(
        mask_crop.astype(np.float32) / 255.0, (0, 0), 2.0
    )
    return layer, alpha


def detect_visible_reference_product(frame: np.ndarray) -> tuple[int, int, int, int, int] | None:
    """Locate the original held compact only when it is visibly present.

    The shot's compact is the only large saturated-red connected region in the
    lower-centre hand zone.  Returning ``None`` is deliberate: it guarantees
    the replacement alpha is exactly zero before it enters and after it exits.
    """
    hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
    red = (
        ((hsv[:, :, 0] <= 8) | (hsv[:, :, 0] >= 172))
        & (hsv[:, :, 1] >= 100)
        & (hsv[:, :, 2] >= 80)
    ).astype(np.uint8)
    # Include the entry and exit positions.  The original compact is only held
    # in this lower-centre region during frames 116--136.
    region = np.zeros_like(red)
    region[630:1050, 170:600] = 1
    red_pixel_count = int(np.count_nonzero(red * region))
    # This rejects the unrelated later red foreground motion while retaining
    # the compact's small first/last visible frames.
    if red_pixel_count < 6000:
        return None
    label_count, _, stats, _ = cv2.connectedComponentsWithStats(red * region, connectivity=8)
    candidates: list[tuple[int, int, int, int, int]] = []
    for label in range(1, label_count):
        x, y, width, height, area = (int(value) for value in stats[label])
        if area >= 3000 and width >= 80 and height >= 40:
            candidates.append((area, x, y, width, height))
    if not candidates:
        return None
    _, x, y, width, height = max(candidates)
    return x, y, width, height, red_pixel_count


def source_product_matte(
    frame: np.ndarray,
    reference_rect: tuple[int, int, int, int],
) -> np.ndarray:
    """Estimate the source compact's visible warm-colour volume.

    This matte is used only to prevent the old compact from being protected by
    the generic bright-depth hand-occlusion rule.  It is intentionally limited
    to the tracker rectangle, so the actor's shirt is never erased.
    """
    x, y, width, height = reference_rect
    hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
    hue, saturation, value = hsv[:, :, 0], hsv[:, :, 1], hsv[:, :, 2]
    warm = (
        ((hue <= 35) | (hue >= 172))
        & (saturation >= 90)
        & (value >= 70)
    ).astype(np.uint8)
    region = np.zeros_like(warm)
    pad_x = max(8, int(round(width * 0.08)))
    pad_y = max(6, int(round(height * 0.12)))
    x0, y0 = max(0, x - pad_x), max(0, y - pad_y)
    x1 = min(frame.shape[1], x + width + pad_x)
    y1 = min(frame.shape[0], y + height + pad_y)
    region[y0:y1, x0:x1] = 1
    matte = warm * region
    matte = cv2.morphologyEx(matte, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
    matte = cv2.dilate(matte, np.ones((5, 5), np.uint8), iterations=1)
    return cv2.GaussianBlur(matte.astype(np.float32), (0, 0), 1.5) / 255.0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-depth-video", required=True, type=Path)
    parser.add_argument("--source-video", required=True, type=Path)
    parser.add_argument("--product-depth-image", required=True, type=Path)
    parser.add_argument("--product-reference", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--metadata", required=True, type=Path)
    arguments = parser.parse_args()
    if not all(
        path.is_file()
        for path in (
            arguments.base_depth_video,
            arguments.source_video,
            arguments.product_depth_image,
            arguments.product_reference,
        )
    ):
        raise FileNotFoundError(
            "Base depth video, source video, product depth image, and product reference must all exist"
        )
    if arguments.output.exists() or arguments.metadata.exists():
        raise FileExistsError("Output or metadata already exists; version the requested path instead")

    base_hash_before = sha256(arguments.base_depth_video)
    source_hash_before = sha256(arguments.source_video)
    product_hash_before = sha256(arguments.product_depth_image)
    product_reference_hash_before = sha256(arguments.product_reference)
    capture = cv2.VideoCapture(str(arguments.base_depth_video))
    if not capture.isOpened():
        raise RuntimeError("Cannot open base depth video")
    width = int(round(capture.get(cv2.CAP_PROP_FRAME_WIDTH)))
    height = int(round(capture.get(cv2.CAP_PROP_FRAME_HEIGHT)))
    fps = float(capture.get(cv2.CAP_PROP_FPS))
    frame_count = int(round(capture.get(cv2.CAP_PROP_FRAME_COUNT)))
    if (width, height, frame_count) != (720, 1280, 300) or abs(fps - 30.0) > 0.001:
        raise RuntimeError("Unexpected base-depth profile; expected 720x1280, 300 frames at 30 fps")
    source_capture = cv2.VideoCapture(str(arguments.source_video))
    if not source_capture.isOpened():
        raise RuntimeError("Cannot open source video")
    source_profile = (
        int(round(source_capture.get(cv2.CAP_PROP_FRAME_WIDTH))),
        int(round(source_capture.get(cv2.CAP_PROP_FRAME_HEIGHT))),
        int(round(source_capture.get(cv2.CAP_PROP_FRAME_COUNT))),
        float(source_capture.get(cv2.CAP_PROP_FPS)),
    )
    if source_profile[:3] != (width, height, frame_count) or abs(source_profile[3] - fps) > 0.001:
        raise RuntimeError("Source video does not exactly match base-depth timing and geometry")
    product_depth = cv2.imread(str(arguments.product_depth_image), cv2.IMREAD_GRAYSCALE)
    if product_depth is None:
        raise RuntimeError("Cannot decode product depth image")
    product_reference = cv2.imread(str(arguments.product_reference), cv2.IMREAD_COLOR)
    if product_reference is None:
        raise RuntimeError("Cannot decode product reference image")
    product_depth_crop, product_mask_crop = product_crop_and_mask(product_depth, product_reference)

    arguments.output.parent.mkdir(parents=True, exist_ok=True)
    ffmpeg = subprocess.Popen(
        [
            "ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-n",
            "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{width}x{height}",
            "-r", "30", "-i", "-", "-an", "-c:v", "libx264", "-preset", "medium",
            "-crf", "15", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(arguments.output),
        ],
        stdin=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    if ffmpeg.stdin is None:
        raise RuntimeError("Could not open H.264 encoder input")

    written = 0
    replacement_frames: list[dict[str, int]] = []
    try:
        for frame_index in range(frame_count):
            ok, frame = capture.read()
            if not ok:
                raise RuntimeError(f"Base depth stream ended at frame {frame_index}")
            source_ok, source_frame = source_capture.read()
            if not source_ok:
                raise RuntimeError(f"Source stream ended at frame {frame_index}")
            base = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0
            # This source beat has a second, unrelated red foreground motion in
            # the latter half.  Only the first held-compact beat is the product
            # replacement target; the matte itself still decides whether each
            # individual frame receives any replacement alpha.
            reference_rect = (
                detect_visible_reference_product(source_frame)
                if 100 <= frame_index <= 150
                else None
            )
            if reference_rect is not None:
                ref_x, ref_y, ref_width, ref_height, red_pixel_count = reference_rect
                # The supplied product is a tall pouch whereas the source item
                # is held sideways and shallow.  Fit a *depth proxy* to the
                # actual hand-held volume instead of falsely claiming the old
                # hand pose can contain a full upright pouch.
                target_width = min(320, max(150, int(round(ref_width * 1.05))))
                target_height = min(
                    180,
                    max(100, int(round(max(ref_height * 1.10, target_width * 0.52)))),
                )
                target_x = int(round(ref_x + ref_width / 2.0 - target_width / 2.0))
                target_y = int(round(ref_y + ref_height / 2.0 - target_height / 2.0))
                product_layer, product_alpha = place_product_layer(
                    product_depth_crop,
                    product_mask_crop,
                    width,
                    height,
                    target_x,
                    target_y,
                    target_width,
                    target_height,
                )
                source_matte = source_product_matte(
                    source_frame, (ref_x, ref_y, ref_width, ref_height)
                )
                alpha = product_alpha
                candidate = base * (1.0 - alpha) + product_layer * alpha
                # Preserve the very-near hand contours, except where the
                # tracker identifies the original warm-coloured compact.  The
                # previous implementation protected all bright depth and thus
                # accidentally retained most of the original object.
                foreground = (base >= 0.87) & (source_matte < 0.20)
                composite = np.where(foreground, base, candidate)
                replacement_frames.append(
                    {
                        "frame": frame_index,
                        "x": target_x,
                        "y": target_y,
                        "width": target_width,
                        "height": target_height,
                        "sourceRedPixels": red_pixel_count,
                    }
                )
            else:
                composite = base
            ffmpeg.stdin.write(np.rint(np.clip(composite, 0.0, 1.0) * 255.0).astype(np.uint8).tobytes())
            written += 1
            if written % 30 == 0 or written == frame_count:
                print(f"compose {written}/{frame_count}", flush=True)
    finally:
        capture.release()
        source_capture.release()
        if ffmpeg.stdin is not None:
            ffmpeg.stdin.close()
    stderr = ffmpeg.stderr.read().decode("utf-8", errors="replace") if ffmpeg.stderr else ""
    if ffmpeg.wait() != 0:
        raise RuntimeError(f"H.264 encode failed: {stderr.strip()}")
    if written != frame_count:
        raise RuntimeError("Frame count was not preserved")
    if (
        sha256(arguments.base_depth_video) != base_hash_before
        or sha256(arguments.source_video) != source_hash_before
        or sha256(arguments.product_depth_image) != product_hash_before
        or sha256(arguments.product_reference) != product_reference_hash_before
    ):
        raise RuntimeError("A source depth asset changed during composition")

    metadata = {
        "schemaVersion": 1,
        "kind": "middle_product_depth_replacement",
        "baseDepthVideo": str(arguments.base_depth_video),
        "baseDepthVideoSha256": base_hash_before,
        "sourceVideo": str(arguments.source_video),
        "sourceVideoSha256": source_hash_before,
        "productDepthImage": str(arguments.product_depth_image),
        "productDepthImageSha256": product_hash_before,
        "productReference": str(arguments.product_reference),
        "productReferenceSha256": product_reference_hash_before,
        "output": str(arguments.output),
        "outputSha256": sha256(arguments.output),
        "frameCount": frame_count,
        "fps": fps,
        "width": width,
        "height": height,
        "replacementWindow": {
            "detection": "per-frame saturated-red compact detection in lower-centre hand zone during the first held-compact beat only; source warm-colour matte removes the old compact from bright-depth hand preservation",
            "detectedFrameRangeInclusive": {
                "start": replacement_frames[0]["frame"] if replacement_frames else None,
                "end": replacement_frames[-1]["frame"] if replacement_frames else None,
            },
            "detectedFrameCount": len(replacement_frames),
            "frames": replacement_frames,
            "productPose": "hand-held shallow depth proxy fitted to the source compact volume; not a claim of physical upright-pouch reconstruction",
            "foregroundRule": "preserve source depth at or above 0.87 except inside the tracked source-product warm-colour matte",
            "noProductRule": "alpha is exactly zero on frames with no detected reference compact",
        },
        "audio": "none",
    }
    arguments.metadata.parent.mkdir(parents=True, exist_ok=True)
    arguments.metadata.write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(metadata, ensure_ascii=False), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
