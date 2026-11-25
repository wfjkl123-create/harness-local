#!/usr/bin/env python3
"""Fail-closed full-head anonymization for the locked P08 / AR020 source."""
from __future__ import annotations

import hashlib
import json
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np


EXPECTED_SHA256 = "d25feba08725bd390512d5a2aa6b4f60c303db03e93a1fc616fe2f90545d4495"
EXPECTED_FRAMES = 145


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def detect_presenter(detector, frame: np.ndarray) -> np.ndarray | None:
    """Return only the left-side presenter; right-side product false positives are forbidden."""
    height, width = frame.shape[:2]
    reduced = cv2.resize(frame, (width // 4, height // 4), interpolation=cv2.INTER_AREA)
    _, raw = detector.detect(reduced)
    if raw is None:
        return None
    candidates: list[np.ndarray] = []
    for row in raw:
        x, y, w, h = (float(value) * 4.0 for value in row[:4])
        score = float(row[-1])
        cx, cy = x + 0.5 * w, y + 0.5 * h
        if score < 0.25 or w * h < 40000:
            continue
        if not (0.12 * width <= cx <= 0.58 * width and 0.08 * height <= cy <= 0.38 * height):
            continue
        candidates.append(np.array([x, y, w, h], dtype=np.float32))
    if not candidates:
        return None
    return min(candidates, key=lambda box: float(box[0] + 0.5 * box[2]))


def smooth_boxes(boxes: list[np.ndarray]) -> list[np.ndarray]:
    out: list[np.ndarray] = []
    for index in range(len(boxes)):
        lo, hi = max(0, index - 2), min(len(boxes), index + 3)
        out.append(np.median(np.stack(boxes[lo:hi]), axis=0).astype(np.float32))
    return out


def head_mask(shape: tuple[int, ...], face: np.ndarray) -> np.ndarray:
    x, y, w, h = (float(value) for value in face)
    center = (round(x + 0.50 * w), round(y + 0.15 * h))
    axes = (max(42, round(0.74 * w)), max(54, round(0.80 * h)))
    mask = np.zeros(shape[:2], np.uint8)
    cv2.ellipse(mask, center, axes, 0, 0, 360, 255, -1)
    return cv2.GaussianBlur(mask, (5, 5), 0)


def main() -> None:
    if len(sys.argv) != 5:
        raise SystemExit("usage: SOURCE YUNET_MODEL OUTPUT STATS")
    source, model, output, stats = (Path(item).resolve() for item in sys.argv[1:])
    if sha256(source) != EXPECTED_SHA256:
        raise SystemExit("source is not the locked P08 / AR020 authority")
    if output.exists() or stats.exists():
        raise SystemExit("refusing to overwrite output or stats")

    cap = cv2.VideoCapture(str(source))
    width, height = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps, total = cap.get(cv2.CAP_PROP_FPS), int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    if (width, height, round(fps), total) != (1080, 1920, 30, EXPECTED_FRAMES):
        raise SystemExit("unexpected P08 video contract")

    detector = cv2.FaceDetectorYN.create(str(model), "", (width // 4, height // 4), 0.25, 0.3, 5000)
    frames: list[np.ndarray] = []
    anchors: dict[int, np.ndarray] = {}
    for index in range(total):
        ok, frame = cap.read()
        if not ok:
            raise RuntimeError(f"decode ended at frame {index}")
        frames.append(frame)
        if index % 3 == 0 or index == total - 1:
            face = detect_presenter(detector, frame)
            if face is not None:
                anchors[index] = face
    cap.release()
    if 0 not in anchors or max(anchors) < total - 4:
        raise RuntimeError("fail-closed: presenter was not anchored at both ends")

    keys = sorted(anchors)
    boxes: list[np.ndarray] = []
    for index in range(total):
        left = max(key for key in keys if key <= index)
        right = min((key for key in keys if key >= index), default=left)
        if right == left:
            box = anchors[left].copy()
        else:
            alpha = (index - left) / (right - left)
            box = anchors[left] * (1.0 - alpha) + anchors[right] * alpha
        boxes.append(box)
    boxes = smooth_boxes(boxes)

    silent = output.with_suffix(".silent.mp4")
    writer = cv2.VideoWriter(str(silent), cv2.VideoWriter_fourcc(*"avc1"), fps, (width, height))
    if not writer.isOpened():
        raise RuntimeError("unable to open H.264 writer")
    centers = []
    for frame, box in zip(frames, boxes):
        mask = head_mask(frame.shape, box)
        blurred = cv2.GaussianBlur(frame, (201, 201), 0)
        alpha = mask.astype(np.float32) / 255.0
        writer.write((frame * (1.0 - alpha[..., None]) + blurred * alpha[..., None]).astype(np.uint8))
        centers.append([round(float(box[0] + 0.5 * box[2]), 2), round(float(box[1] + 0.5 * box[3]), 2)])
    writer.release()

    subprocess.run([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-n",
        "-i", str(silent), "-i", str(source), "-map", "0:v:0", "-map", "1:a:0",
        "-c:v", "copy", "-c:a", "copy", str(output),
    ], check=True)
    silent.unlink()
    stats.write_text(json.dumps({
        "schemaVersion": 1,
        "source": {"path": str(source), "sha256": EXPECTED_SHA256, "frames": total, "fps": fps},
        "policy": "P08 source-specific left-presenter full-head anonymization; no right-side product/hand detection may become the head mask",
        "detections": len(anchors),
        "framesWithoutMask": 0,
        "centerRange": {"x": [min(c[0] for c in centers), max(c[0] for c in centers)], "y": [min(c[1] for c in centers), max(c[1] for c in centers)]},
        "output": {"path": str(output), "sha256": sha256(output)},
        "audio": "original AAC stream copied from locked source",
    }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
