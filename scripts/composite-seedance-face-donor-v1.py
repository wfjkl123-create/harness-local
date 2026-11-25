#!/usr/bin/env python3
"""Composite a Seedance-generated face donor onto locked original video frames.

The donor is used only for facial pixels.  Source frames remain the canonical
background, hair, body, product, captions, framing, and motion.  Five YuNet
landmarks align each donor face to its corresponding source face; a feathered
face ellipse confines the replacement to the facial area.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

import cv2
import numpy as np


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def fail(message: str) -> None:
    raise RuntimeError(message)


def read_frames(path: Path) -> tuple[cv2.VideoCapture, int, int, float, int]:
    capture = cv2.VideoCapture(str(path))
    if not capture.isOpened():
        fail(f"cannot open video: {path}")
    width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = float(capture.get(cv2.CAP_PROP_FPS))
    frame_count = int(capture.get(cv2.CAP_PROP_FRAME_COUNT))
    if width < 1 or height < 1 or fps <= 0 or frame_count < 1:
        fail(f"invalid video properties: {path}")
    return capture, width, height, fps, frame_count


def create_detector(model: Path, width: int, height: int) -> cv2.FaceDetectorYN:
    return cv2.FaceDetectorYN.create(str(model), "", (width, height), 0.75, 0.30, 5000)


def one_face(detector: cv2.FaceDetectorYN, frame: np.ndarray, label: str) -> np.ndarray:
    detector.setInputSize((frame.shape[1], frame.shape[0]))
    _, faces = detector.detect(frame)
    if faces is None:
        fail(f"{label}: no detectable face")
    candidates = [
        face for face in faces
        if float(face[14]) >= 0.75 and float(face[2]) >= 36 and float(face[3]) >= 48
    ]
    if not candidates:
        fail(f"{label}: no usable face")
    # This route is contracted to one person.  YuNet can occasionally emit a
    # tiny second box on a strand of hair, so retain the largest facial plane.
    return max(candidates, key=lambda face: float(face[2] * face[3]))


def face_mask(shape: tuple[int, int, int], face: np.ndarray) -> np.ndarray:
    x, y, width, height = (float(face[index]) for index in range(4))
    center = (round(x + width * 0.50), round(y + height * 0.57))
    axes = (max(1, round(width * 0.49)), max(1, round(height * 0.57)))
    hard_mask = np.zeros(shape[:2], dtype=np.uint8)
    cv2.ellipse(hard_mask, center, axes, 0, 0, 360, 255, thickness=-1, lineType=cv2.LINE_AA)
    feather = max(9, int(round(min(width, height) * 0.07)))
    if feather % 2 == 0:
        feather += 1
    return cv2.GaussianBlur(hard_mask, (feather, feather), 0).astype(np.float32) / 255.0


def align_donor(donor_frame: np.ndarray, donor_face: np.ndarray, source_face: np.ndarray, width: int, height: int) -> np.ndarray:
    donor_points = donor_face[4:14].astype(np.float32).reshape(5, 2)
    source_points = source_face[4:14].astype(np.float32).reshape(5, 2)
    affine, _ = cv2.estimateAffinePartial2D(donor_points, source_points, method=cv2.LMEDS)
    if affine is None:
        fail("could not align donor face to source face")
    return cv2.warpAffine(
        donor_frame,
        affine,
        (width, height),
        flags=cv2.INTER_LINEAR,
        borderMode=cv2.BORDER_REFLECT_101,
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--donor", type=Path, required=True)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--frames", type=int, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--stats", type=Path, required=True)
    args = parser.parse_args()

    source = args.source.resolve()
    donor = args.donor.resolve()
    model = args.model.resolve()
    output = args.output.resolve()
    stats = args.stats.resolve()
    for path in (source, donor, model):
        if not path.is_file():
            fail(f"missing input: {path}")
    if args.frames < 1:
        fail("--frames must be positive")
    if output.exists():
        fail(f"refusing to overwrite output: {output}")

    source_capture, width, height, source_fps, source_count = read_frames(source)
    donor_capture, donor_width, donor_height, donor_fps, donor_count = read_frames(donor)
    if args.frames > source_count:
        fail(f"requested {args.frames} source frames but source has only {source_count}")

    source_detector = create_detector(model, width, height)
    donor_detector = create_detector(model, donor_width, donor_height)
    output.parent.mkdir(parents=True, exist_ok=True)
    stats.parent.mkdir(parents=True, exist_ok=True)
    writer = cv2.VideoWriter(
        str(output),
        cv2.VideoWriter_fourcc(*"avc1"),
        source_fps,
        (width, height),
    )
    if not writer.isOpened():
        fail("cannot open H.264 output writer")

    donor_cache: dict[int, tuple[np.ndarray, np.ndarray]] = {}
    frame_entries: list[dict[str, object]] = []
    try:
        for index in range(args.frames):
            ok, source_frame = source_capture.read()
            if not ok:
                fail(f"cannot read source frame {index}")
            donor_index = min(donor_count - 1, int(round(index / source_fps * donor_fps)))
            if donor_index not in donor_cache:
                donor_capture.set(cv2.CAP_PROP_POS_FRAMES, donor_index)
                ok, donor_frame = donor_capture.read()
                if not ok:
                    fail(f"cannot read donor frame {donor_index}")
                donor_cache[donor_index] = (donor_frame, one_face(donor_detector, donor_frame, f"donor frame {donor_index}"))
            donor_frame, donor_face = donor_cache[donor_index]
            source_face = one_face(source_detector, source_frame, f"source frame {index}")
            aligned = align_donor(donor_frame, donor_face, source_face, width, height)
            alpha = face_mask(source_frame.shape, source_face)[..., None]
            composite = np.clip(aligned.astype(np.float32) * alpha + source_frame.astype(np.float32) * (1.0 - alpha), 0, 255).astype(np.uint8)
            writer.write(composite)
            x, y, face_width, face_height = (float(source_face[position]) for position in range(4))
            frame_entries.append({
                "sourceFrame": index,
                "donorFrame": donor_index,
                "sourceFaceBox": [round(x, 3), round(y, 3), round(face_width, 3), round(face_height, 3)],
                "faceMaskPixels": int(np.count_nonzero(alpha[..., 0] > 0.01)),
            })
    finally:
        writer.release()
        source_capture.release()
        donor_capture.release()

    if not output.is_file() or output.stat().st_size == 0:
        fail("no composite video was written")
    payload = {
        "kind": "seedance_face_donor_source_composite_v1",
        "source": {"path": str(source), "sha256": sha256(source), "fps": source_fps, "frameCount": args.frames},
        "donor": {"path": str(donor), "sha256": sha256(donor), "fps": donor_fps, "frameCount": donor_count},
        "detector": {"name": "OpenCV YuNet", "model": str(model)},
        "output": {"path": str(output), "sha256": sha256(output), "frameCount": args.frames, "fps": source_fps},
        "guarantee": "Source pixels outside the feathered face mask are copied unchanged into the composite.",
        "frames": frame_entries,
    }
    stats.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(payload, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    try:
        main()
    except RuntimeError as error:
        print(str(error), file=sys.stderr)
        raise SystemExit(1)
