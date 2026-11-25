#!/usr/bin/env python3
"""Composite same-count Seedance face donors onto locked multi-person source frames.

Faces are paired left-to-right and aligned from YuNet's five landmarks.  The
source is copied for every pixel outside the feathered facial masks, retaining
the original hair, body, products, captions, layout, and timing.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

import cv2
import numpy as np


def fail(message: str) -> None:
    raise RuntimeError(message)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def open_video(path: Path) -> tuple[cv2.VideoCapture, int, int, float, int]:
    capture = cv2.VideoCapture(str(path))
    if not capture.isOpened():
        fail(f"cannot open video: {path}")
    width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = float(capture.get(cv2.CAP_PROP_FPS))
    count = int(capture.get(cv2.CAP_PROP_FRAME_COUNT))
    if width < 1 or height < 1 or fps <= 0 or count < 1:
        fail(f"invalid video properties: {path}")
    return capture, width, height, fps, count


def detect_faces(detector: cv2.FaceDetectorYN, frame: np.ndarray, minimum: int, label: str, limit: int | None = None) -> list[np.ndarray]:
    detector.setInputSize((frame.shape[1], frame.shape[0]))
    _, faces = detector.detect(frame)
    candidates = [] if faces is None else [
        face for face in faces
        if float(face[14]) >= 0.70 and float(face[2]) >= 28 and float(face[3]) >= 36
    ]
    if len(candidates) < minimum:
        fail(f"{label}: expected at least {minimum} faces, got {len(candidates)}")
    # Retain the expected number of largest facial planes; this rejects occasional
    # tiny high-confidence false positives from text or hair texture.
    chosen = sorted(candidates, key=lambda face: float(face[2] * face[3]), reverse=True)
    if limit is not None:
        chosen = chosen[:limit]
    return sorted(chosen, key=lambda face: float(face[0] + face[2] * 0.5))


def alpha_mask(shape: tuple[int, int, int], face: np.ndarray) -> np.ndarray:
    x, y, width, height = (float(face[index]) for index in range(4))
    mask = np.zeros(shape[:2], dtype=np.uint8)
    cv2.ellipse(
        mask,
        (round(x + width * 0.50), round(y + height * 0.57)),
        (max(1, round(width * 0.49)), max(1, round(height * 0.57))),
        0, 0, 360, 255, thickness=-1, lineType=cv2.LINE_AA,
    )
    feather = max(9, int(round(min(width, height) * 0.07)))
    if feather % 2 == 0:
        feather += 1
    return cv2.GaussianBlur(mask, (feather, feather), 0).astype(np.float32) / 255.0


def aligned_donor(donor: np.ndarray, donor_face: np.ndarray, source_face: np.ndarray, width: int, height: int) -> np.ndarray:
    donor_landmarks = donor_face[4:14].astype(np.float32).reshape(5, 2)
    source_landmarks = source_face[4:14].astype(np.float32).reshape(5, 2)
    transform, _ = cv2.estimateAffinePartial2D(donor_landmarks, source_landmarks, method=cv2.LMEDS)
    if transform is None:
        fail("could not align a donor face")
    return cv2.warpAffine(
        donor, transform, (width, height), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101,
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--donor", type=Path, required=True)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--frames", type=int, required=True)
    parser.add_argument("--faces", type=int, required=True)
    parser.add_argument("--allow-donor-reuse", action="store_true")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--stats", type=Path, required=True)
    args = parser.parse_args()

    source, donor, model, output, stats = (path.resolve() for path in (args.source, args.donor, args.model, args.output, args.stats))
    if args.frames < 1 or args.faces < 1:
        fail("--frames and --faces must be positive")
    for path in (source, donor, model):
        if not path.is_file():
            fail(f"missing input: {path}")
    if output.exists():
        fail(f"refusing to overwrite output: {output}")

    source_cap, width, height, source_fps, source_count = open_video(source)
    donor_cap, donor_width, donor_height, donor_fps, donor_count = open_video(donor)
    if args.frames > source_count:
        fail(f"source has {source_count} frames but {args.frames} were requested")
    source_detector = cv2.FaceDetectorYN.create(str(model), "", (width, height), 0.70, 0.30, 5000)
    donor_detector = cv2.FaceDetectorYN.create(str(model), "", (donor_width, donor_height), 0.70, 0.30, 5000)
    output.parent.mkdir(parents=True, exist_ok=True)
    stats.parent.mkdir(parents=True, exist_ok=True)
    writer = cv2.VideoWriter(str(output), cv2.VideoWriter_fourcc(*"avc1"), source_fps, (width, height))
    if not writer.isOpened():
        fail("cannot open H.264 output writer")

    donor_cache: dict[int, tuple[np.ndarray, list[np.ndarray]]] = {}
    entries: list[dict[str, object]] = []
    try:
        for frame_index in range(args.frames):
            ok, source_frame = source_cap.read()
            if not ok:
                fail(f"cannot read source frame {frame_index}")
            donor_index = min(donor_count - 1, int(round(frame_index / source_fps * donor_fps)))
            if donor_index not in donor_cache:
                donor_cap.set(cv2.CAP_PROP_POS_FRAMES, donor_index)
                ok, donor_frame = donor_cap.read()
                if not ok:
                    fail(f"cannot read donor frame {donor_index}")
                donor_cache[donor_index] = (
                    donor_frame,
                    detect_faces(
                        donor_detector,
                        donor_frame,
                        1 if args.allow_donor_reuse else args.faces,
                        f"donor frame {donor_index}",
                        None if args.allow_donor_reuse else args.faces,
                    ),
                )
            donor_frame, donor_faces = donor_cache[donor_index]
            source_faces = detect_faces(source_detector, source_frame, args.faces, f"source frame {frame_index}", args.faces)
            composite = source_frame.astype(np.float32)
            masks = []
            face_pairs = zip(donor_faces, source_faces)
            if args.allow_donor_reuse:
                face_pairs = (
                    (
                        min(
                            donor_faces,
                            key=lambda donor_face: abs(
                                (float(donor_face[0] + donor_face[2] * 0.5) / donor_width)
                                - (float(source_face[0] + source_face[2] * 0.5) / width)
                            ),
                        ),
                        source_face,
                    )
                    for source_face in source_faces
                )
            for donor_face, source_face in face_pairs:
                aligned = aligned_donor(donor_frame, donor_face, source_face, width, height).astype(np.float32)
                alpha = alpha_mask(source_frame.shape, source_face)[..., None]
                composite = aligned * alpha + composite * (1.0 - alpha)
                masks.append(int(np.count_nonzero(alpha[..., 0] > 0.01)))
            writer.write(np.clip(composite, 0, 255).astype(np.uint8))
            entries.append({"sourceFrame": frame_index, "donorFrame": donor_index, "faceMaskPixels": masks})
    finally:
        writer.release()
        source_cap.release()
        donor_cap.release()

    if not output.is_file() or output.stat().st_size == 0:
        fail("no composite video was written")
    report = {
        "kind": "seedance_multiface_donor_source_composite_v1",
        "source": {"path": str(source), "sha256": sha256(source), "fps": source_fps, "frameCount": args.frames},
        "donor": {"path": str(donor), "sha256": sha256(donor), "fps": donor_fps, "frameCount": donor_count},
        "faceCount": args.faces,
        "allowDonorReuse": args.allow_donor_reuse,
        "detector": {"name": "OpenCV YuNet", "model": str(model)},
        "output": {"path": str(output), "sha256": sha256(output), "fps": source_fps, "frameCount": args.frames},
        "guarantee": "Every source pixel outside the facial masks is copied unchanged before video encoding.",
        "frames": entries,
    }
    stats.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    try:
        main()
    except RuntimeError as error:
        print(str(error), file=sys.stderr)
        raise SystemExit(1)
