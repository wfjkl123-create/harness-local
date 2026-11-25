#!/usr/bin/env python3
"""Compose a clean, local first-frame control image for marketing40.

The source video frame is intentionally not used as a visible layer because
it contains burned-in subtitles and repeated watermarks.  This combines the
already locked clean wardrobe scene and the existing character identity asset;
the paired depth video remains the authority for the original camera/action
trajectory.  No model inference or paid generation is involved.
"""

from pathlib import Path
import cv2
import numpy as np


ROOT = Path(__file__).resolve().parents[1]
PROJECT = ROOT / "projects/marketing40-shapewear-onefold-001"
SCENE = PROJECT / "assets/generated/scene-storage-corner-front-establish-v2.png"
ACTOR = PROJECT / "assets/generated/character-shopkeeper-front-face-v1.png"
OUT = PROJECT / "outputs/depth/marketing40-first10s/first-frame-clean-control-v5.png"


def foreground_mask(image: np.ndarray) -> np.ndarray:
    """Extract the foreground person from the uniform grey identity board."""
    mask = np.zeros(image.shape[:2], dtype=np.uint8)
    bgd_model = np.zeros((1, 65), dtype=np.float64)
    fgd_model = np.zeros((1, 65), dtype=np.float64)
    h, w = image.shape[:2]
    rect = (70, 15, w - 140, h - 30)
    cv2.grabCut(image, mask, rect, bgd_model, fgd_model, 8, cv2.GC_INIT_WITH_RECT)
    alpha = np.where(
        (mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0
    ).astype(np.uint8)
    alpha = cv2.GaussianBlur(alpha, (0, 0), 1.15)
    return alpha


def overlay(canvas: np.ndarray, image: np.ndarray, alpha: np.ndarray, x: int, y: int) -> None:
    h, w = image.shape[:2]
    target_x1, target_y1 = max(x, 0), max(y, 0)
    target_x2, target_y2 = min(x + w, canvas.shape[1]), min(y + h, canvas.shape[0])
    if target_x1 >= target_x2 or target_y1 >= target_y2:
        return
    src_x1, src_y1 = target_x1 - x, target_y1 - y
    src_x2, src_y2 = src_x1 + (target_x2 - target_x1), src_y1 + (target_y2 - target_y1)
    a = alpha[src_y1:src_y2, src_x1:src_x2].astype(np.float32)[:, :, None] / 255.0
    fg = image[src_y1:src_y2, src_x1:src_x2].astype(np.float32)
    bg = canvas[target_y1:target_y2, target_x1:target_x2].astype(np.float32)
    canvas[target_y1:target_y2, target_x1:target_x2] = (fg * a + bg * (1.0 - a)).astype(np.uint8)


def main() -> None:
    scene = cv2.imread(str(SCENE), cv2.IMREAD_COLOR)
    actor = cv2.imread(str(ACTOR), cv2.IMREAD_COLOR)
    if scene is None or actor is None:
        raise SystemExit("Required clean source asset is missing")

    # Preserve scene geometry: expand to portrait height, then retain the open
    # wardrobe/table area.  This becomes the clean colour anchor, while v11
    # is the separate depth/action anchor.
    scale = 1280 / scene.shape[0]
    scene = cv2.resize(scene, (round(scene.shape[1] * scale), 1280), interpolation=cv2.INTER_LANCZOS4)
    left = 395
    canvas = scene[:, left:left + 720].copy()

    # A large low-angle upper-body portrait matches the starting function of
    # the reference without importing the source actor, its watermark, or text.
    # A softly integrated upper-body portrait.  The blended oval is an
    # intentional first-frame identity anchor, not a fake reconstruction of
    # the source actor; v11 controls the reference camera/action separately.
    actor = cv2.resize(actor, (500, 750), interpolation=cv2.INTER_LANCZOS4)
    ellipse = np.zeros(actor.shape[:2], dtype=np.uint8)
    cv2.ellipse(ellipse, (250, 395), (220, 360), 0, 0, 360, 255, -1)
    canvas = cv2.seamlessClone(actor, canvas, ellipse, (258, 560), cv2.MIXED_CLONE)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    if not cv2.imwrite(str(OUT), canvas):
        raise SystemExit(f"Could not write: {OUT}")
    print(OUT)


if __name__ == "__main__":
    main()
