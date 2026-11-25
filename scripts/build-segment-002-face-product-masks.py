#!/usr/bin/env python3
"""Create tight local face/product mosaics for segment 002 source controls."""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path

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


# Traced on 720x1280 frames.  Full old heads are suppressed, and each polygon
# follows an actually exposed innerwear contour without swallowing hands,
# phones, subtitles, outer garments, or the room.
MASKS: dict[str, dict[str, tuple[Ellipse | Polygon, ...]]] = {
    'SF005-silent.mp4': {
        'faces': (Ellipse((360, 355), (154, 188), 0, 29),),
        'products': (
            Polygon(((180, 660), (244, 625), (310, 642), (360, 690), (410, 642), (476, 625), (540, 660), (535, 814), (185, 814)), 6, 29),
        ),
    },
    'SF006-silent.mp4': {
        'faces': (Ellipse((360, 350), (152, 188), 0, 106),),
        'products': (),
    },
    'SF007-silent.mp4': {
        'faces': (
            Ellipse((230, 370), (138, 170), 0, 4),
            Ellipse((360, 370), (158, 190), 5, 63),
        ),
        'products': (
            Polygon(((248, 503), (284, 477), (332, 496), (360, 558), (389, 496), (438, 477), (474, 503), (451, 808), (271, 808)), 0, 63),
            Polygon(((0, 619), (58, 580), (172, 584), (237, 637), (276, 770), (272, 1279), (0, 1279)), 4, 63),
        ),
    },
    'SF008-silent.mp4': {
        'faces': (Ellipse((360, 356), (158, 190), 0, 110),),
        'products': (
            Polygon(((248, 503), (284, 477), (332, 496), (360, 558), (389, 496), (438, 477), (474, 503), (451, 808), (271, 808)), 0, 110),
            Polygon(((0, 612), (58, 578), (174, 583), (241, 635), (280, 780), (274, 1279), (0, 1279)), 0, 55),
            Polygon(((466, 900), (550, 862), (681, 922), (719, 1279), (425, 1279)), 56, 75),
            Polygon(((90, 1036), (190, 982), (350, 1000), (530, 1015), (650, 1080), (654, 1279), (94, 1279)), 76, 110),
        ),
    },
    'SF009-silent.mp4': {
        'faces': (Ellipse((360, 366), (150, 188), 0, 33),),
        'products': (),
    },
}


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open('rb') as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def shape_mask(shapes: tuple[Ellipse | Polygon, ...], frame: int, height: int, width: int) -> np.ndarray:
    mask = np.zeros((height, width), dtype=np.uint8)
    for shape in shapes:
        if not shape.start <= frame <= shape.end:
            continue
        if isinstance(shape, Ellipse):
            cv2.ellipse(mask, shape.center, shape.radii, 0, 0, 360, 255, -1, lineType=cv2.LINE_8)
        else:
            cv2.fillPoly(mask, [np.asarray(shape.points, dtype=np.int32)], 255, lineType=cv2.LINE_8)
    return cv2.dilate(mask, np.ones((7, 7), dtype=np.uint8), iterations=1)


def mosaic(frame: np.ndarray, mask: np.ndarray, block: int = 28) -> np.ndarray:
    height, width = frame.shape[:2]
    small = cv2.resize(frame, (max(1, width // block), max(1, height // block)), interpolation=cv2.INTER_AREA)
    pixelated = cv2.resize(small, (width, height), interpolation=cv2.INTER_NEAREST)
    return np.where(mask[:, :, None] > 0, pixelated, frame)


def probe(path: Path) -> dict:
    result = subprocess.run([
        'ffprobe', '-v', 'error', '-select_streams', 'v:0', '-count_frames',
        '-show_entries', 'stream=width,height,r_frame_rate,nb_read_frames', '-of', 'json', str(path),
    ], check=True, capture_output=True, text=True)
    return json.loads(result.stdout)['streams'][0]


def process(source: Path, output: Path) -> dict:
    capture = cv2.VideoCapture(str(source))
    if not capture.isOpened():
        raise RuntimeError(f'cannot open {source}')
    width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = capture.get(cv2.CAP_PROP_FPS)
    if (width, height, round(fps)) != (720, 1280, 30):
        raise RuntimeError(f'unexpected format: {source.name} {width}x{height}@{fps}')
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='segment-002-mask-') as temporary:
        intermediate = Path(temporary) / 'masked.mp4'
        writer = cv2.VideoWriter(str(intermediate), cv2.VideoWriter_fourcc(*'mp4v'), fps, (width, height))
        if not writer.isOpened():
            raise RuntimeError('cannot create temporary mosaic video')
        frame = 0
        face_pixels = 0
        product_pixels = 0
        while True:
            ok, image = capture.read()
            if not ok:
                break
            faces = shape_mask(MASKS[source.name]['faces'], frame, height, width)
            products = shape_mask(MASKS[source.name]['products'], frame, height, width)
            face_pixels += int(np.count_nonzero(faces))
            product_pixels += int(np.count_nonzero(products))
            writer.write(mosaic(image, cv2.bitwise_or(faces, products)))
            frame += 1
        capture.release()
        writer.release()
        subprocess.run([
            'ffmpeg', '-y', '-v', 'error', '-i', str(intermediate), '-an', '-c:v', 'libx264',
            '-preset', 'slow', '-crf', '14', '-pix_fmt', 'yuv420p', '-r', '30', '-movflags', '+faststart', str(output),
        ], check=True)
    details = probe(output)
    if int(details['nb_read_frames']) != frame:
        raise RuntimeError(f'frame count drift for {source.name}')
    return {
        'input': str(source), 'output': str(output), 'sourceSha256': sha256(source), 'outputSha256': sha256(output),
        'frames': frame, 'width': width, 'height': height, 'frameRate': '30/1', 'audio': 'none',
        'faceMaskPixels': face_pixels, 'productMaskPixels': product_pixels,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--project', required=True, type=Path)
    parser.add_argument('--report', required=True, type=Path)
    args = parser.parse_args()
    directory = args.project.resolve() / 'execution-media' / 'segment-002'
    controls = [process(directory / source, directory / source.replace('-silent.mp4', '-face-product-mask-v2.mp4')) for source in MASKS]
    report = {
        'schemaVersion': 1,
        'kind': 'koc_control_face_product_mask_build_v2',
        'purpose': 'minimally mosaic every visible old face and every actually exposed old bra before source-modification generation',
        'unchanged': ['frame_count', 'frame_rate', 'crop', 'timing', 'subtitles', 'audio_absence'],
        'mosaicBlockPixels': 28,
        'controls': controls,
    }
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
