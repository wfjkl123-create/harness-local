#!/usr/bin/env python3
"""Build tight silent source controls for the final 6.733 seconds.

Each control keeps source timing, frame count, crop, captions, ordinary
clothing, hands and background untouched.  Only old identity-bearing face
pixels, actually visible old bras, and the one readable old brand word in the
SF016 picture-in-picture are mosaicked.
"""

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
class Polygon:
    points: tuple[tuple[int, int], ...]
    start: int
    end: int


# Traced on the 720x1280 authority frames.  These are product envelopes only:
# a light-neutral textile test below removes hands and normal black clothing
# from the resulting mosaic.  A small additional mesh path covers the dark
# transparent centre panel where it is visible as product rather than skin.
PRODUCT_ENVELOPES: dict[str, tuple[Polygon, ...]] = {
    'SF015-silent.mp4': (
        Polygon(((382, 535), (706, 520), (720, 1215), (552, 1225), (420, 1055), (360, 800)), 0, 9),
        Polygon(((348, 430), (720, 425), (720, 1165), (550, 1180), (392, 1030), (335, 680)), 10, 20),
        Polygon(((365, 330), (720, 320), (720, 1115), (545, 1135), (390, 995), (350, 620)), 21, 30),
    ),
    'SF016-silent.mp4': (
        # The PIP ends at x=391.  This deliberately begins to its right so
        # its white background and non-brand informational text stay intact.
        Polygon(((392, 300), (720, 300), (720, 1150), (535, 1160), (390, 985), (380, 620)), 0, 15),
        Polygon(((390, 340), (720, 330), (720, 1190), (560, 1195), (390, 1050), (375, 610)), 16, 30),
        Polygon(((390, 390), (720, 370), (720, 1210), (585, 1215), (410, 1080), (378, 680)), 31, 46),
    ),
    'SF017-silent.mp4': (
        # The list card itself is protected separately only while it is
        # actually readable.  The complete product envelope stays active so
        # the upper/right bra pixels outside that card never leak.
        Polygon(((362, 340), (720, 320), (720, 1170), (555, 1190), (390, 1040), (348, 680)), 0, 122),
    ),
}

MESH_PATHS: dict[str, tuple[Polygon, ...]] = {
    'SF015-silent.mp4': (
        Polygon(((503, 820), (556, 785), (633, 816), (628, 874), (572, 914), (519, 873)), 0, 9),
        Polygon(((470, 735), (533, 702), (629, 732), (626, 810), (566, 860), (491, 808)), 10, 20),
        Polygon(((492, 692), (558, 660), (661, 695), (656, 790), (591, 845), (510, 792)), 21, 30),
    ),
    'SF016-silent.mp4': (
        Polygon(((495, 665), (560, 640), (665, 675), (662, 780), (594, 836), (506, 785)), 0, 15),
        Polygon(((475, 688), (548, 660), (670, 693), (668, 820), (590, 885), (492, 822)), 16, 30),
        Polygon(((465, 715), (547, 682), (682, 720), (674, 868), (590, 940), (482, 870)), 31, 46),
    ),
    'SF017-silent.mp4': (
        Polygon(((670, 690), (714, 676), (719, 855), (672, 890)), 0, 62),
        Polygon(((490, 670), (556, 634), (670, 672), (671, 808), (595, 878), (505, 818)), 63, 122),
    ),
}

# These remain visible subtitle/text pixels even where a bra passes behind
# them.  The list in SF017 is explicitly non-brand text and therefore must not
# be replaced or covered.
CAPTION_RECTS: dict[str, tuple[tuple[int, int, int, int], ...]] = {
    'SF015-silent.mp4': ((150, 970, 565, 1055),),
    'SF016-silent.mp4': ((72, 970, 650, 1055),),
    'SF017-silent.mp4': ((126, 963, 610, 1055),),
    'SF018-silent.mp4': ((230, 1010, 500, 1100),),
}

# The PIP's readable old brand is a target.  The surrounding white PIP card,
# model styling, and the separate generic product-claim lines remain visible.
BRAND_RECTS = (
    (12, 555, 180, 616),  # Qiafuren
    (70, 604, 151, 646),  # 恰夫人
)

# The PIP's generic claims are not an old brand word.  They are protected from
# the black-bra selection even at the card edge.
PIP_NON_BRAND_TEXT_RECTS = ((0, 844, 150, 930),)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open('rb') as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def shape_mask(shapes: tuple[Polygon, ...], frame: int, height: int, width: int) -> np.ndarray:
    mask = np.zeros((height, width), dtype=np.uint8)
    for shape in shapes:
        if shape.start <= frame <= shape.end:
            cv2.fillPoly(mask, [np.asarray(shape.points, dtype=np.int32)], 255, lineType=cv2.LINE_8)
    return mask


def detected_face_mask(detections: list[dict], frame: int, height: int, width: int) -> np.ndarray:
    mask = np.zeros((height, width), dtype=np.uint8)
    for face in detections[frame].get('faces', []):
        x, y = float(face['x']), float(face['y'])
        face_width, face_height = float(face['width']), float(face['height'])
        center = (round(x + face_width / 2), round(y + face_height / 2))
        radii = (max(1, round(face_width / 2 + 1)), max(1, round(face_height / 2 + 1)))
        cv2.ellipse(mask, center, radii, 0, 0, 360, 255, -1, lineType=cv2.LINE_8)
    return mask


def protect(mask: np.ndarray, rectangles: tuple[tuple[int, int, int, int], ...]) -> np.ndarray:
    for x0, y0, x1, y1 in rectangles:
        mask[y0:y1, x0:x1] = 0
    return mask


def light_product_mask(image: np.ndarray, source_name: str, frame: int, height: int, width: int) -> np.ndarray:
    envelope = shape_mask(PRODUCT_ENVELOPES.get(source_name, ()), frame, height, width)
    if not np.any(envelope):
        return envelope
    channels = image.astype(np.int16)
    maximum, minimum = channels.max(axis=2), channels.min(axis=2)
    blue, green, red = channels[:, :, 0], channels[:, :, 1], channels[:, :, 2]
    # The white/grey old bra is bright and low-chroma under this room's warm
    # light.  Skin is warmer/redder, so it is explicitly subtracted even in
    # highlight areas where a simple brightness mask would spill onto fingers.
    light_neutral = (maximum >= 108) & ((maximum - minimum) <= 56)
    skin = (red >= green + 13) & (green >= blue + 6) & (red >= 95)
    selected = (envelope > 0) & light_neutral & ~skin
    mask = np.where(selected, 255, 0).astype(np.uint8)
    mesh = shape_mask(MESH_PATHS.get(source_name, ()), frame, height, width)
    mask = cv2.bitwise_or(mask, mesh)
    mask = protect(mask, CAPTION_RECTS.get(source_name, ()))
    # SF017's opaque readable list card is stable only from frames 6--63.
    # This exact card rectangle protects the non-brand text without extending
    # into the white bra at the top/right/bottom.  Earlier fade frames receive
    # no broad card protection, and after frame 63 the card has exited.
    if source_name == 'SF017-silent.mp4' and 6 <= frame <= 63:
        mask = protect(mask, ((350, 520, 680, 1008),))
    return mask


def sf016_pip_black_bra_mask(image: np.ndarray, frame: int, height: int, width: int) -> np.ndarray:
    if frame < 5:
        return np.zeros((height, width), dtype=np.uint8)
    # The old black bra includes a grey mesh V panel, so selecting only dark
    # pixels leaked its identifying structure.  This compact chest contour
    # follows the complete visible bra while avoiding the white cardigan,
    # hands, face and the PIP's lower-left non-brand claim text.
    mask = shape_mask((Polygon(((150, 714), (187, 700), (220, 728), (252, 756), (286, 720), (318, 707), (334, 739), (328, 836), (303, 853), (268, 837), (241, 812), (213, 838), (180, 850), (158, 830)), 5, 46),), frame, height, width)
    return protect(mask, PIP_NON_BRAND_TEXT_RECTS)


def sf016_brand_mask(frame: int, height: int, width: int) -> np.ndarray:
    mask = np.zeros((height, width), dtype=np.uint8)
    if frame < 5:
        return mask
    for x0, y0, x1, y1 in BRAND_RECTS:
        mask[y0:y1, x0:x1] = 255
    return mask


def mosaic(image: np.ndarray, mask: np.ndarray, block: int = 28) -> np.ndarray:
    height, width = image.shape[:2]
    reduced = cv2.resize(image, (max(1, width // block), max(1, height // block)), interpolation=cv2.INTER_AREA)
    pixelated = cv2.resize(reduced, (width, height), interpolation=cv2.INTER_NEAREST)
    return np.where(mask[:, :, None] > 0, pixelated, image)


def probe(path: Path) -> dict:
    result = subprocess.run([
        'ffprobe', '-v', 'error', '-select_streams', 'v:0', '-count_frames',
        '-show_entries', 'stream=width,height,r_frame_rate,nb_read_frames', '-of', 'json', str(path),
    ], check=True, capture_output=True, text=True)
    return json.loads(result.stdout)['streams'][0]


def process(source: Path, output: Path, detections: list[dict]) -> dict:
    capture = cv2.VideoCapture(str(source))
    if not capture.isOpened():
        raise RuntimeError(f'cannot open {source}')
    width, height = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH)), int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = capture.get(cv2.CAP_PROP_FPS)
    if (width, height, round(fps)) != (720, 1280, 30):
        raise RuntimeError(f'unexpected source format: {source.name} {width}x{height}@{fps}')
    if len(detections) == 0:
        raise RuntimeError(f'missing face detections: {source.name}')
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='segment-004-mask-') as temporary:
        intermediate = Path(temporary) / 'masked.mp4'
        writer = cv2.VideoWriter(str(intermediate), cv2.VideoWriter_fourcc(*'mp4v'), fps, (width, height))
        if not writer.isOpened():
            raise RuntimeError('cannot create temporary mosaic video')
        frame = 0
        totals = {'face': 0, 'product': 0, 'brand': 0}
        while True:
            ok, image = capture.read()
            if not ok:
                break
            faces = detected_face_mask(detections, frame, height, width)
            products = light_product_mask(image, source.name, frame, height, width)
            brand = np.zeros((height, width), dtype=np.uint8)
            if source.name == 'SF016-silent.mp4':
                products = cv2.bitwise_or(products, sf016_pip_black_bra_mask(image, frame, height, width))
                brand = sf016_brand_mask(frame, height, width)
            totals['face'] += int(np.count_nonzero(faces))
            totals['product'] += int(np.count_nonzero(products))
            totals['brand'] += int(np.count_nonzero(brand))
            writer.write(mosaic(image, cv2.bitwise_or(cv2.bitwise_or(faces, products), brand)))
            frame += 1
        capture.release()
        writer.release()
        subprocess.run([
            'ffmpeg', '-nostdin', '-y', '-v', 'error', '-i', str(intermediate), '-an', '-c:v', 'libx264',
            '-preset', 'slow', '-crf', '14', '-pix_fmt', 'yuv420p', '-r', '30', '-movflags', '+faststart', str(output),
        ], check=True)
    details = probe(output)
    if int(details['nb_read_frames']) != frame:
        raise RuntimeError(f'frame count drift for {source.name}: expected {frame}, got {details["nb_read_frames"]}')
    return {
        'input': str(source), 'output': str(output), 'sourceSha256': sha256(source), 'outputSha256': sha256(output),
        'frames': frame, 'width': width, 'height': height, 'frameRate': '30/1', 'audio': 'none',
        'faceMaskPixels': totals['face'], 'productMaskPixels': totals['product'], 'brandMaskPixels': totals['brand'],
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--project', required=True, type=Path)
    parser.add_argument('--face-detection-dir', required=True, type=Path)
    parser.add_argument('--report', required=True, type=Path)
    parser.add_argument('--version', default='v1', choices=('v1', 'v2', 'v3', 'v4', 'v5'))
    args = parser.parse_args()
    project = args.project.resolve()
    media = project / 'execution-media' / 'segment-004'
    detections = args.face_detection_dir.resolve()
    controls = []
    for code in ('SF015', 'SF016', 'SF017', 'SF018'):
        source = media / f'{code}-silent.mp4'
        detection_path = detections / f'{code}-faces.json'
        face_detections = json.loads(detection_path.read_text(encoding='utf-8'))
        controls.append(process(source, media / f'{code}-face-product-brand-mask-{args.version}.mp4', face_detections))
    report = {
        'schemaVersion': 1,
        'kind': f'koc_control_face_product_brand_mask_build_{args.version}',
        'purpose': 'minimally mosaic all actual old faces, old bras, and the SF016 readable old brand word before full-replacement source modification',
        'unchanged': ['frame_count', 'frame_rate', 'crop', 'timing', 'subtitles', 'size_list', 'ordinary_clothes', 'hands', 'audio_absence'],
        'mosaicBlockPixels': 28,
        'faceMaskMethod': 'Vision per-frame face rectangle plus one raster pixel',
        'productMaskMethod': 'traced bra-only envelope plus light-neutral textile selection and skin exclusion; PIP black bra uses a chest-only dark-textile selection',
        'brandMaskMethod': 'two tight SF016 PIP rectangles for the readable Qiafuren and 恰夫人 words only',
        'protectedCaptionRects': CAPTION_RECTS,
        'controls': controls,
    }
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
