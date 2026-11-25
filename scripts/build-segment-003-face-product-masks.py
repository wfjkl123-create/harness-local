#!/usr/bin/env python3
"""Create tight local face/product mosaics for segment 003 source controls."""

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


# Traced on 720x1280 frames. These v3 paths deliberately leave hair, neck,
# hands, collars, paper, textile, and burned-in captions outside the mosaic;
# only identity-bearing facial features and the visible bra contours are
# masked. Caption pixels are protected even when they sit over a bra, because
# the caption, not the obscured bra pixels behind it, is what is visible.
MASKS: dict[str, dict[str, tuple[Ellipse | Polygon, ...]]] = {
    'SF010-silent.mp4': {
        'faces': (
            Ellipse((316, 438), (116, 148), 0, 13),
            Ellipse((350, 405), (116, 148), 14, 28),
            Ellipse((354, 432), (116, 148), 29, 43),
            Ellipse((350, 372), (113, 144), 44, 58),
            Ellipse((360, 430), (116, 148), 59, 71),
            Ellipse((365, 455), (116, 148), 72, 86),
        ),
        'products': (),
    },
    'SF011-silent.mp4': {
        'faces': (),  # The opaque cartoon sticker leaves no identifiable old face pixels.
        'products': (
            # At the start the lower PIP shows no bra; do not mask its shorts or legs.
            Polygon(((245, 1087), (408, 1087), (505, 1128), (624, 1122), (710, 1190), (719, 1279), (230, 1279)), 9, 19),
            Polygon(((145, 1087), (268, 1087), (360, 1125), (458, 1092), (575, 1135), (654, 1279), (125, 1279)), 20, 34),
        ),
    },
    'SF012-silent.mp4': {
        'faces': (Ellipse((360, 405), (121, 151), 0, 39),),
        'products': (
            # Exposed black worn bra inside the open black layer.
            Polygon(((276, 652), (322, 640), (360, 688), (398, 640), (444, 652), (450, 762), (430, 866), (290, 866), (270, 762)), 0, 39),
            # White handheld bra grows from the lower edge into the foreground.
            Polygon(((170, 1140), (245, 1094), (326, 1112), (354, 1215), (336, 1279), (146, 1279)), 0, 9),
            Polygon(((116, 942), (206, 880), (342, 912), (456, 956), (594, 875), (660, 945), (700, 1070), (710, 1279), (106, 1279)), 10, 19),
            Polygon(((596, 834), (632, 830), (660, 946), (630, 966)), 10, 19),
            Polygon(((126, 790), (240, 742), (360, 774), (492, 804), (642, 908), (675, 1279), (104, 1279)), 20, 29),
            Polygon(((148, 690), (254, 646), (360, 674), (492, 700), (638, 786), (670, 1178), (132, 1178)), 30, 39),
        ),
    },
    'SF013-silent.mp4': {
        'faces': (),
        'products': (
            # The body silhouettes cover the three layered bras below the
            # shoulder line.  Thin extra paths below cover only the exposed
            # straps, so the rug and newspaper remain untouched.
            Polygon(((0, 470), (88, 430), (235, 454), (306, 540), (254, 676), (124, 788), (0, 810)), 0, 46),
            Polygon(((104, 528), (238, 506), (344, 574), (470, 756), (454, 992), (316, 1024), (142, 904), (90, 704)), 0, 46),
            Polygon(((108, 770), (228, 706), (370, 724), (510, 778), (660, 928), (710, 1279), (74, 1279), (46, 990)), 0, 46),
            # Back pink bra: exposed left shoulder strap.  The right-side
            # strap moves beside the paper across this take, so it is handled
            # by per-frame paths below rather than a static polygon.
            Polygon(((69, 360), (111, 340), (143, 365), (166, 433), (213, 492), (192, 530), (145, 470), (110, 405), (72, 388)), 0, 46),
            # Center black bra: left shoulder piece visible above the main
            # body silhouette; its right edge is covered by a moving path.
            Polygon(((110, 445), (148, 434), (178, 470), (214, 536), (186, 566), (152, 506), (121, 480)), 0, 46),
            # Foreground light bra: its upper straps/cup joins.  They end
            # before the paper area at the upper-right edge.
            Polygon(((47, 615), (78, 582), (108, 595), (128, 646), (176, 713), (150, 750), (105, 685), (62, 650)), 0, 46),
            Polygon(((469, 575), (500, 548), (527, 558), (540, 608), (527, 670), (557, 719), (527, 750), (495, 688), (478, 636)), 0, 46),
        ),
    },
    'SF014-silent.mp4': {
        'faces': (
            Ellipse((426, 370), (101, 137), 0, 6),
            Ellipse((304, 414), (104, 143), 7, 16),
            Ellipse((292, 414), (104, 143), 17, 28),
        ),
        'products': (
            # The open jacket shifts across the take. Trace the exposed bra
            # inside that opening per motion beat rather than masking either
            # zipper line or the white jacket around it.
            Polygon(((302, 632), (338, 620), (364, 650), (384, 690), (404, 650), (440, 628), (465, 650), (466, 746), (448, 820), (420, 850), (385, 865), (350, 850), (320, 820), (300, 746)), 0, 5),
            Polygon(((322, 676), (352, 670), (370, 700), (390, 732), (408, 700), (435, 670), (455, 684), (455, 755), (442, 820), (415, 850), (385, 860), (350, 845), (327, 812), (315, 750)), 6, 14),
            Polygon(((304, 685), (334, 676), (354, 710), (374, 742), (394, 710), (424, 678), (445, 692), (443, 760), (428, 830), (400, 855), (372, 862), (342, 845), (320, 810), (302, 748)), 15, 28),
        ),
    },
}

CAPTION_RECTS: dict[str, tuple[tuple[int, int, int, int], ...]] = {
    'SF011-silent.mp4': ((196, 971, 493, 1025),),
    'SF012-silent.mp4': ((192, 972, 526, 1026),),
    'SF013-silent.mp4': ((175, 968, 522, 1028),),
    'SF014-silent.mp4': ((272, 970, 472, 1023),),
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
    return mask


def detected_face_mask(detections: list[dict], frame: int, height: int, width: int) -> np.ndarray:
    mask = np.zeros((height, width), dtype=np.uint8)
    if frame >= len(detections):
        return mask
    for face in detections[frame].get('faces', []):
        x = float(face['x'])
        y = float(face['y'])
        face_width = float(face['width'])
        face_height = float(face['height'])
        center = (round(x + face_width / 2), round(y + face_height / 2))
        # Vision's face rectangle bounds identity-bearing features rather than
        # the surrounding hair, neck, collar, or garment. One pixel accounts
        # only for raster rounding at the actual face edge.
        radii = (max(1, round(face_width / 2 + 1)), max(1, round(face_height / 2 + 1)))
        cv2.ellipse(mask, center, radii, 0, 0, 360, 255, -1, lineType=cv2.LINE_8)
    return mask


def protect_captions(mask: np.ndarray, source_name: str) -> np.ndarray:
    for x0, y0, x1, y1 in CAPTION_RECTS.get(source_name, ()):
        mask[y0:y1, x0:x1] = 0
    return mask


def sf012_handheld_product_mask(image: np.ndarray, frame: int, height: int, width: int) -> np.ndarray:
    """Mask only the handheld light bra pixels while explicitly retaining hands.

    During frames 0--19, a broad geometric fill inevitably overlaps fingers,
    forearms, or the black shorts.  The actual held bra is light and nearly
    neutral; within a conservative bra-only envelope, selecting those pixels
    hides the source product without turning skin or clothing into mosaic.
    The worn black bra remains a separately traced silhouette.
    """
    if frame > 19:
        return shape_mask(MASKS['SF012-silent.mp4']['products'], frame, height, width)

    envelopes = (
        # The product is low in frame before it is raised (0--9), then expands
        # across the foreground (10--19).  The envelopes are deliberately
        # bounded by the visible product extrema, not the hands holding them.
        Polygon(((45, 1080), (210, 1050), (384, 1090), (530, 1040), (625, 1090), (705, 1279), (25, 1279)), 0, 9),
        Polygon(((88, 852), (220, 826), (362, 855), (502, 824), (650, 872), (710, 1279), (72, 1279)), 10, 19),
    )
    envelope = shape_mask(envelopes, frame, height, width)
    # A white/grey textile remains low-chroma under the warm room lighting;
    # fingers and the wood background retain substantially more chroma, while
    # the black shorts remain below the brightness floor.
    channels = image.astype(np.int16)
    max_channel = channels.max(axis=2)
    min_channel = channels.min(axis=2)
    light_neutral = (max_channel >= 88) & ((max_channel - min_channel) <= 48)
    blue, green, red = channels[:, :, 0], channels[:, :, 1], channels[:, :, 2]
    # The warm skin tone remains red/green dominant even on the shadowed
    # fingers; the product's light grey textile does not.  Excluding it after
    # the neutral test prevents any mosaic from spilling onto hands/forearms.
    skin = (red >= green + 16) & (green >= blue + 7) & (red >= 100)
    # Explicit hand occlusion paths cover the small set of warm-neutral
    # highlight pixels which a colour-only skin rule cannot distinguish from
    # the bra fabric.  The fingers are in front of the product, so excluding
    # them cannot reveal product pixels.
    hand_occlusions = (
        Polygon(((18, 955), (90, 930), (137, 1000), (141, 1138), (165, 1279), (28, 1279), (5, 1140)), 0, 9),
        Polygon(((385, 910), (452, 885), (500, 950), (503, 1070), (469, 1195), (405, 1150)), 0, 9),
        Polygon(((34, 875), (105, 860), (154, 930), (159, 1068), (128, 1178), (35, 1140)), 10, 19),
        Polygon(((498, 790), (598, 795), (688, 865), (712, 1018), (664, 1115), (582, 1067), (540, 974)), 10, 19),
    )
    hands = shape_mask(hand_occlusions, frame, height, width)
    return np.where((envelope > 0) & light_neutral & ~skin & (hands == 0), 255, 0).astype(np.uint8)


def sf013_moving_right_strap_mask(frame: int, height: int, width: int) -> np.ndarray:
    """Follow the rear/center right straps across the five camera positions.

    A single static path crossed into the newspaper during the early frames.
    These five compact paths stay on the exposed pink/black strap surfaces and
    stop at the paper edge on every motion beat.  Their lower joins overlap the
    already-masked body contours, avoiding seams while retaining newsprint.
    """
    paths = (
        Polygon(((238, 388), (280, 378), (321, 410), (334, 470), (315, 530), (284, 587), (253, 625), (228, 588), (246, 522), (232, 462)), 0, 5),
        Polygon(((344, 365), (396, 356), (438, 394), (452, 458), (430, 523), (394, 582), (360, 628), (340, 588), (362, 510), (342, 442)), 6, 15),
        Polygon(((425, 347), (477, 339), (522, 377), (539, 446), (517, 513), (481, 575), (447, 621), (425, 584), (448, 504), (425, 431)), 16, 25),
        Polygon(((482, 328), (536, 320), (580, 356), (597, 425), (577, 492), (542, 552), (507, 607), (482, 568), (505, 480), (480, 408)), 26, 37),
        Polygon(((489, 312), (544, 307), (592, 344), (608, 414), (590, 480), (553, 545), (519, 594), (494, 552), (517, 463), (493, 392)), 38, 46),
    )
    return shape_mask(paths, frame, height, width)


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


def process(source: Path, output: Path, face_detections: list[dict] | None = None, mask_revision: str = 'v2') -> dict:
    capture = cv2.VideoCapture(str(source))
    if not capture.isOpened():
        raise RuntimeError(f'cannot open {source}')
    width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = capture.get(cv2.CAP_PROP_FPS)
    if (width, height, round(fps)) != (720, 1280, 30):
        raise RuntimeError(f'unexpected format: {source.name} {width}x{height}@{fps}')
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='segment-003-mask-') as temporary:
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
            faces = detected_face_mask(face_detections, frame, height, width) if face_detections is not None else shape_mask(MASKS[source.name]['faces'], frame, height, width)
            if source.name == 'SF012-silent.mp4' and face_detections is not None:
                # Keep the black worn bra as a tight traced contour.  For the
                # handheld bra early in the clip, use the pixel-precise mask
                # above instead of a broad shape that would cover hands.
                worn_bra = shape_mask((MASKS[source.name]['products'][0],), frame, height, width)
                handheld = sf012_handheld_product_mask(image, frame, height, width)
                products = protect_captions(cv2.bitwise_or(worn_bra, handheld), source.name)
            else:
                products = protect_captions(shape_mask(MASKS[source.name]['products'], frame, height, width), source.name)
            if source.name == 'SF013-silent.mp4' and mask_revision == 'v6':
                products = protect_captions(cv2.bitwise_or(products, sf013_moving_right_strap_mask(frame, height, width)), source.name)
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
    parser.add_argument('--version', default='v2', choices=('v2', 'v3', 'v4', 'v5', 'v6'))
    parser.add_argument('--face-detection-dir', type=Path)
    args = parser.parse_args()
    directory = args.project.resolve() / 'execution-media' / 'segment-003'
    detection_dir = args.face_detection_dir.resolve() if args.face_detection_dir else None
    def detections(source: str) -> list[dict] | None:
        if source not in {'SF010-silent.mp4', 'SF012-silent.mp4', 'SF014-silent.mp4'}:
            return None
        if detection_dir is None:
            raise RuntimeError(f'{source} requires Vision face detections for this control revision')
        path = detection_dir / source.replace('-silent.mp4', '-face-detections-v4.json')
        return json.loads(path.read_text(encoding='utf-8'))
    controls = [process(directory / source, directory / source.replace('-silent.mp4', f'-face-product-mask-{args.version}.mp4'), detections(source) if args.version in {'v4', 'v5', 'v6'} else None, args.version) for source in MASKS]
    report = {
        'schemaVersion': 1,
        'kind': f'koc_control_face_product_mask_build_{args.version}',
        'purpose': 'minimally mosaic every visible old face and every actually exposed old bra before source-modification generation',
        'unchanged': ['frame_count', 'frame_rate', 'crop', 'timing', 'subtitles', 'audio_absence'],
        'mosaicBlockPixels': 28,
        'protectedCaptionRects': CAPTION_RECTS,
        'faceMaskMethod': 'Vision face rectangle + one raster pixel' if args.version in {'v4', 'v5', 'v6'} else 'manual ellipse',
        'controls': controls,
    }
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
