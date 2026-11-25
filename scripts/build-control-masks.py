#!/usr/bin/env python3
"""Create tightly mosaicked successor KOC control clips.

The input clips are deliberately silent source controls.  This tool changes
only the pixels inside the declared old-identity and old-product masks.  It
does not crop, trim, retime, add subtitles, or add audio.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

import cv2
import numpy as np


@dataclass(frozen=True)
class Ellipse:
    center: tuple[int, int]
    radii: tuple[int, int]
    start: int
    end: int


@dataclass(frozen=True)
class Polygon:
    points: tuple[tuple[int, int], ...]
    start: int
    end: int


# Coordinates are in the original 720x1280 control frame.  Each contour was
# traced against the source frame contact sheets.  They deliberately cover the
# complete old head (hairline through jaw) and the actual visible bra outline,
# but do not extend to the surrounding clothes, subtitles, or room.
MASKS: dict[str, dict[str, tuple[Ellipse | Polygon, ...]]] = {
    "SF001-context-2s-silent.mp4": {
        "faces": (
            Ellipse((361, 205), (151, 177), 0, 36),
            Ellipse((367, 254), (111, 116), 37, 59),
        ),
        "products": (
            Polygon(((79, 267), (121, 228), (177, 226), (250, 292), (360, 373), (470, 292), (543, 226), (600, 228), (650, 267), (650, 682), (79, 682)), 0, 36),
        ),
    },
    "SF002-silent.mp4": {
        "faces": (
            Ellipse((362, 248), (108, 119), 0, 57),
            Ellipse((381, 246), (108, 119), 58, 72),
            Ellipse((355, 198), (145, 168), 73, 86),
        ),
        "products": (
            Polygon(((86, 251), (143, 225), (206, 252), (251, 310), (360, 392), (468, 310), (514, 252), (577, 225), (634, 251), (645, 804), (75, 804)), 73, 86),
            Polygon(((0, 570), (73, 486), (205, 475), (346, 542), (508, 693), (577, 1018), (538, 1279), (0, 1279)), 73, 86),
        ),
    },
    "SF003-silent.mp4": {
        "faces": (
            Ellipse((350, 205), (142, 171), 0, 42),
            Ellipse((354, 202), (144, 174), 61, 66),
        ),
        "products": (
            Polygon(((94, 269), (151, 240), (211, 262), (242, 297), (356, 388), (470, 297), (509, 262), (570, 240), (632, 269), (651, 905), (69, 905)), 39, 48),
            Polygon(((0, 150), (95, 116), (259, 176), (360, 275), (461, 176), (625, 116), (719, 150), (719, 962), (0, 962)), 49, 60),
            Polygon(((104, 260), (164, 237), (219, 264), (250, 299), (358, 378), (467, 299), (503, 264), (558, 237), (625, 260), (644, 835), (77, 835)), 61, 66),
        ),
    },
    "SF004-context-2s-silent.mp4": {
        "faces": (
            Ellipse((349, 194), (144, 171), 0, 18),
            Ellipse((350, 207), (145, 173), 30, 49),
            Ellipse((355, 283), (112, 153), 50, 59),
        ),
        "products": (
            Polygon(((76, 253), (138, 222), (199, 249), (230, 277), (359, 373), (489, 278), (520, 249), (582, 222), (643, 253), (667, 918), (55, 918)), 0, 39),
            Polygon(((0, 559), (84, 478), (203, 471), (343, 536), (508, 672), (603, 1007), (569, 1279), (0, 1279)), 30, 49),
        ),
    },
}


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def mask_from_shapes(shapes: Iterable[Ellipse | Polygon], frame_index: int, shape: tuple[int, int]) -> np.ndarray:
    mask = np.zeros(shape, dtype=np.uint8)
    for item in shapes:
        if not item.start <= frame_index <= item.end:
            continue
        if isinstance(item, Ellipse):
            cv2.ellipse(mask, item.center, item.radii, 0, 0, 360, 255, -1, lineType=cv2.LINE_8)
        else:
            cv2.fillPoly(mask, [np.asarray(item.points, dtype=np.int32)], 255, lineType=cv2.LINE_8)
    # A six-pixel exterior guard prevents an identity/product edge from leaking
    # through anti-aliasing while remaining materially tighter than a box blur.
    return cv2.dilate(mask, np.ones((7, 7), dtype=np.uint8), iterations=1)


def mosaic(frame: np.ndarray, mask: np.ndarray, block: int = 28) -> np.ndarray:
    height, width = frame.shape[:2]
    tiny = cv2.resize(frame, (max(1, width // block), max(1, height // block)), interpolation=cv2.INTER_AREA)
    pixelated = cv2.resize(tiny, (width, height), interpolation=cv2.INTER_NEAREST)
    return np.where(mask[:, :, None] > 0, pixelated, frame)


def probe(path: Path) -> dict:
    command = [
        "ffprobe", "-v", "error", "-select_streams", "v:0", "-count_frames",
        "-show_entries", "stream=codec_name,width,height,r_frame_rate,avg_frame_rate,nb_read_frames,duration",
        "-of", "json", str(path),
    ]
    result = subprocess.run(command, check=True, capture_output=True, text=True)
    return json.loads(result.stdout)["streams"][0]


def process(source: Path, output: Path, shapes: dict[str, tuple[Ellipse | Polygon, ...]]) -> dict:
    capture = cv2.VideoCapture(str(source))
    if not capture.isOpened():
        raise RuntimeError(f"cannot open {source}")
    width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = capture.get(cv2.CAP_PROP_FPS)
    if (width, height) != (720, 1280) or round(fps) != 30:
        raise RuntimeError(f"unexpected control format for {source.name}: {width}x{height} at {fps}")
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="koc-mask-") as temp_dir:
        intermediate = Path(temp_dir) / "masked.mp4"
        writer = cv2.VideoWriter(str(intermediate), cv2.VideoWriter_fourcc(*"mp4v"), fps, (width, height))
        if not writer.isOpened():
            raise RuntimeError("cannot create intermediate video")
        index = 0
        face_pixels = 0
        product_pixels = 0
        while True:
            ok, frame = capture.read()
            if not ok:
                break
            face_mask = mask_from_shapes(shapes["faces"], index, (height, width))
            product_mask = mask_from_shapes(shapes["products"], index, (height, width))
            combined = cv2.bitwise_or(face_mask, product_mask)
            face_pixels += int(np.count_nonzero(face_mask))
            product_pixels += int(np.count_nonzero(product_mask))
            writer.write(mosaic(frame, combined))
            index += 1
        writer.release()
        capture.release()
        command = [
            "ffmpeg", "-y", "-v", "error", "-i", str(intermediate), "-an",
            "-c:v", "libx264", "-preset", "slow", "-crf", "14", "-pix_fmt", "yuv420p",
            "-r", "30", "-movflags", "+faststart", str(output),
        ]
        subprocess.run(command, check=True)
    details = probe(output)
    if int(details.get("nb_read_frames") or 0) != index:
        raise RuntimeError(f"frame count changed for {source.name}: expected {index}, got {details.get('nb_read_frames')}")
    return {
        "input": str(source), "output": str(output), "sourceSha256": sha256(source), "outputSha256": sha256(output),
        "frames": index, "width": width, "height": height, "frameRate": "30/1", "audio": "none",
        "faceMaskPixels": face_pixels, "productMaskPixels": product_pixels,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--project", required=True, type=Path)
    parser.add_argument("--report", required=True, type=Path)
    args = parser.parse_args()
    project = args.project.resolve()
    media = project / "execution-media" / "segment-001"
    outputs = {
        "SF001-context-2s-silent.mp4": "SF001-context-2s-face-product-mask-v2.mp4",
        "SF002-silent.mp4": "SF002-face-product-mask-v2.mp4",
        "SF003-silent.mp4": "SF003-face-product-mask-v2.mp4",
        "SF004-context-2s-silent.mp4": "SF004-context-2s-face-product-mask-v2.mp4",
    }
    report = {
        "schemaVersion": 1,
        "kind": "koc_control_face_product_mask_build_v2",
        "purpose": "minimally mosaic every visible old face and every actually exposed old bra before source-modification generation",
        "unchanged": ["frame_count", "frame_rate", "crop", "timing", "subtitles", "audio_absence"],
        "mosaicBlockPixels": 28,
        "controls": [process(media / source, media / output, MASKS[source]) for source, output in outputs.items()],
    }
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
