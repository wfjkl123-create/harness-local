#!/usr/bin/env python3
"""Build a watermark-free complete-scene first-frame control plate locally.

The result is a new control composition, not a copied video frame.  It uses two
already approved project assets: the clean dressing-room plate supplies the
complete scene and table, while the clean character plate supplies the actor.
No external image/video model, source-frame watermark removal, or paid request
is involved.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import cv2
import numpy as np


WIDTH, HEIGHT = 720, 1280


def subject_alpha(identity: np.ndarray) -> np.ndarray:
    """Extract the actor from the neutral-grey studio plate with GrabCut."""
    height, width = identity.shape[:2]
    labels = np.zeros((height, width), dtype=np.uint8)
    background = np.zeros((1, 65), dtype=np.float64)
    foreground = np.zeros((1, 65), dtype=np.float64)
    cv2.grabCut(
        identity,
        labels,
        (8, 26, width - 16, height - 34),
        background,
        foreground,
        8,
        cv2.GC_INIT_WITH_RECT,
    )
    mask = np.where(
        (labels == cv2.GC_FGD) | (labels == cv2.GC_PR_FGD), 255, 0
    ).astype(np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8), iterations=1)
    return cv2.GaussianBlur(mask, (0, 0), 1.0).astype(np.float32) / 255.0


def crop_scene_to_vertical(scene: np.ndarray, source_left_px: int) -> np.ndarray:
    """Make a 9:16 crop that keeps the closet, wall and real wooden table."""
    height, width = scene.shape[:2]
    scale = HEIGHT / height
    resized = cv2.resize(scene, (round(width * scale), HEIGHT), interpolation=cv2.INTER_LANCZOS4)
    left = round(source_left_px * scale)
    left = max(0, min(left, resized.shape[1] - WIDTH))
    return resized[:, left : left + WIDTH].copy()


def paste_actor(
    canvas: np.ndarray,
    subject: np.ndarray,
    matte: np.ndarray,
    x0: int,
    y0: int,
    shadow_strength: float,
) -> tuple[np.ndarray, np.ndarray]:
    """Composite one extracted subject and return its full-frame matte."""
    x1, y1 = min(WIDTH, x0 + subject.shape[1]), min(HEIGHT, y0 + subject.shape[0])
    if x1 <= 0 or y1 <= 0 or x0 >= WIDTH or y0 >= HEIGHT:
        return canvas, np.zeros((HEIGHT, WIDTH), dtype=np.float32)
    crop_x0, crop_y0 = max(0, -x0), max(0, -y0)
    dst_x0, dst_y0 = max(0, x0), max(0, y0)
    person = subject[crop_y0 : crop_y0 + y1 - dst_y0, crop_x0 : crop_x0 + x1 - dst_x0]
    alpha = np.clip(matte[crop_y0 : crop_y0 + y1 - dst_y0, crop_x0 : crop_x0 + x1 - dst_x0], 0.0, 1.0)
    shadow = cv2.GaussianBlur(alpha, (0, 0), 5.5) * shadow_strength
    canvas[dst_y0:y1, dst_x0:x1] *= 1.0 - shadow[:, :, None]
    canvas[dst_y0:y1, dst_x0:x1] = (
        canvas[dst_y0:y1, dst_x0:x1] * (1.0 - alpha[:, :, None])
        + person * alpha[:, :, None]
    )
    full = np.zeros((HEIGHT, WIDTH), dtype=np.float32)
    full[dst_y0:y1, dst_x0:x1] = alpha
    return canvas, full


def tabletop_foreground_mask() -> np.ndarray:
    """Return the real tabletop that must sit in front of a seated actor.

    These points are measured in the deterministic 720x1280 scene crop.  The
    mask restores the scene's actual table after compositing, rather than
    fading a person into it.  That is what makes the person read as seated
    behind the foreground table instead of as a floating portrait.
    """
    mask = np.zeros((HEIGHT, WIDTH), dtype=np.uint8)
    polygon = np.array(
        [[0, 780], [720, 748], [720, 1052], [0, 1026]], dtype=np.int32
    )
    cv2.fillConvexPoly(mask, polygon, 255)
    return cv2.GaussianBlur(mask, (0, 0), 0.8).astype(np.float32) / 255.0


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--scene", type=Path, required=True)
    parser.add_argument("--identity", type=Path, required=True)
    parser.add_argument("--body", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--alpha-out", type=Path, required=True)
    parser.add_argument("--scene-left", type=int, default=420)
    args = parser.parse_args()

    scene = cv2.imread(str(args.scene), cv2.IMREAD_COLOR)
    identity = cv2.imread(str(args.identity), cv2.IMREAD_COLOR)
    body = cv2.imread(str(args.body), cv2.IMREAD_COLOR)
    if scene is None or identity is None or body is None:
        raise SystemExit("Cannot read scene, identity, or body input")

    scene_crop = crop_scene_to_vertical(scene, args.scene_left).astype(np.float32)
    output = scene_crop.copy()
    body_alpha = subject_alpha(body)
    face_alpha = subject_alpha(identity)

    # Build one coherent seated figure from the matching full-body clothing
    # plate plus the face/upper-body identity plate.  This preserves actual
    # shoulders and arms above the table; a face-only layer is never treated
    # as the complete opening frame.
    body_scale = 0.65
    body_size = (round(body.shape[1] * body_scale), round(body.shape[0] * body_scale))
    body_subject = cv2.resize(body, body_size, interpolation=cv2.INTER_LANCZOS4).astype(np.float32)
    body_matte = cv2.resize(body_alpha, body_size, interpolation=cv2.INTER_LANCZOS4)
    body_subject[:, :, 0] *= 0.92
    body_subject[:, :, 1] *= 0.98
    body_subject[:, :, 2] *= 1.06
    # This is a seated, table-side opening composition: keep the upper torso
    # visible and let the rest disappear behind the actual tabletop.  In
    # particular, never leave shoes or trouser legs visible below the table.
    body_y = 250
    body_fade_start, body_fade_end = 760 - body_y, 810 - body_y
    body_fade = np.ones(body_matte.shape[0], dtype=np.float32)
    body_fade[body_fade_start:body_fade_end] = np.linspace(
        1.0, 0.0, body_fade_end - body_fade_start, dtype=np.float32
    )
    body_fade[body_fade_end:] = 0.0
    body_matte *= body_fade[:, None]
    output, full_body_alpha = paste_actor(output, np.clip(body_subject, 0, 255), body_matte, 35, body_y, 0.13)

    # Keep the head proportionate to the visible shoulders.  Fade the studio
    # portrait out below the neck so the same cardigan from the body plate
    # takes over; this avoids the previous face-only / cut-out appearance.
    face_scale = 0.30
    face_size = (round(identity.shape[1] * face_scale), round(identity.shape[0] * face_scale))
    face_subject = cv2.resize(identity, face_size, interpolation=cv2.INTER_LANCZOS4).astype(np.float32)
    face_matte = cv2.resize(face_alpha, face_size, interpolation=cv2.INTER_LANCZOS4)
    face_subject[:, :, 0] *= 0.92
    face_subject[:, :, 1] *= 0.98
    face_subject[:, :, 2] *= 1.06
    face_fade_start, face_fade_end = round(730 * face_scale), round(1000 * face_scale)
    face_fade = np.ones(face_matte.shape[0], dtype=np.float32)
    face_fade[face_fade_start:face_fade_end] = np.linspace(
        1.0, 0.0, face_fade_end - face_fade_start, dtype=np.float32
    )
    face_fade[face_fade_end:] = 0.0
    face_matte *= face_fade[:, None]
    output, full_face_alpha = paste_actor(output, np.clip(face_subject, 0, 255), face_matte, 245, 205, 0.08)

    # Restore the photographed wooden tabletop in front of the actor.  It
    # supplies a physical occluder and contact relationship without copying
    # or editing any watermarked source-video frame.
    tabletop_alpha = tabletop_foreground_mask()
    output = output * (1.0 - tabletop_alpha[:, :, None]) + scene_crop * tabletop_alpha[:, :, None]

    # A slight shared warm grade makes both local assets feel like one frame.
    output[:, :, 0] *= 0.97
    output[:, :, 1] *= 1.00
    output[:, :, 2] *= 1.03
    output = np.clip(output, 0, 255).astype(np.uint8)

    full_alpha = np.clip(np.maximum(full_body_alpha, full_face_alpha) * 255, 0, 255).astype(np.uint8)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.alpha_out.parent.mkdir(parents=True, exist_ok=True)
    if not cv2.imwrite(str(args.out), output):
        raise SystemExit(f"Cannot write {args.out}")
    if not cv2.imwrite(str(args.alpha_out), full_alpha):
        raise SystemExit(f"Cannot write {args.alpha_out}")


if __name__ == "__main__":
    main()
