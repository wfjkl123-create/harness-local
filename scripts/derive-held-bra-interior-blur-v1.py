#!/usr/bin/env python3
"""Conservatively blur only the interior of a handheld bra in this A-roll.

The masks intentionally under-cover the garment so fingers, wrists, torso,
background and subtitle pixels are never swept into the blur.  This is a
product-scrub reference, not a general-purpose object detector.
"""

from __future__ import annotations

import json
from pathlib import Path
import subprocess
import sys

import cv2
import numpy as np


# start/end, tight bra-outline polygon, hand exclusion ellipses.  Coordinates
# are manually traced on representative frames; hands are deliberately cut out.
WINDOWS = [
    (12.65, 14.90, [(48,380),(82,412),(146,522),(225,538),(272,538),(357,500),(397,448),(424,310),(458,314),(449,455),(524,545),(530,700),(497,778),(382,802),(282,820),(176,805),(98,750),(62,680)], [(24,415,52,60),(495,320,75,75)]),
    (14.90, 15.80, [(83,259),(168,285),(214,286),(280,318),(342,286),(420,162),(467,35),(508,35),(484,220),(530,315),(518,660),(407,690),(275,700),(143,682),(78,618)], [(168,70,105,85),(270,675,55,42)]),
    (15.80, 17.90, [(90,520),(130,466),(202,420),(451,330),(524,360),(536,430),(489,515),(411,610),(328,720),(259,833),(145,780),(85,742)], [(105,650,65,90),(425,358,70,55)]),
    (26.00, 29.70, [(22,438),(55,467),(129,561),(156,620),(257,621),(340,589),(394,520),(421,363),(461,364),(453,510),(514,615),(507,770),(441,844),(303,887),(160,875),(79,805),(55,688)], [(24,466,50,55),(472,396,76,56)]),
    (34.15, 34.88, [(157,800),(220,730),(350,745),(463,725),(496,777),(493,1023),(122,1023)], [(104,745,70,70),(504,677,72,70)]),
]


def fail(message: str) -> None:
    raise RuntimeError(message)


def probe(path: Path) -> tuple[int, int, float, int, bool]:
    payload = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-count_frames", "-show_streams", "-show_format", "-of", "json", str(path)
    ], text=True))
    videos = [item for item in payload["streams"] if item.get("codec_type") == "video"]
    audios = [item for item in payload["streams"] if item.get("codec_type") == "audio"]
    if len(videos) != 1:
        fail("input must have exactly one video stream")
    video = videos[0]
    rate = video["avg_frame_rate"].split("/")
    fps = float(rate[0]) / float(rate[1])
    return int(video["width"]), int(video["height"]), fps, int(video["nb_read_frames"]), bool(audios)


def active_shape(second: float) -> tuple[list[tuple[int, int]], list[tuple[int, int, int, int]]] | None:
    for start, end, polygon, hand_holes in WINDOWS:
        if start <= second <= end:
            return polygon, hand_holes
    return None


def main() -> None:
    if len(sys.argv) != 4:
        fail("usage: derive-held-bra-interior-blur-v1.py SOURCE OUTPUT_MP4 STATS_JSON")
    source, output, stats = (Path(arg).resolve() for arg in sys.argv[1:])
    if output.exists() or stats.exists():
        fail("refusing to overwrite output or stats")
    width, height, fps, frame_count, has_audio = probe(source)
    if (width, height) != (576, 1024) or abs(fps - 30) > 0.01:
        fail(f"unexpected source geometry: {width}x{height}@{fps}")
    output.parent.mkdir(parents=True, exist_ok=True)
    video_only = output.with_name(f".{output.stem}.video-only.tmp.mp4")
    process = subprocess.Popen([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-n",
        "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{width}x{height}", "-r", str(round(fps)), "-i", "pipe:0",
        "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", str(video_only),
    ], stdin=subprocess.PIPE)
    capture = cv2.VideoCapture(str(source))
    applied = 0
    try:
        for frame_index in range(frame_count):
            ok, frame = capture.read()
            if not ok:
                fail(f"source ended at frame {frame_index}")
            shape = active_shape(frame_index / fps)
            if shape is not None:
                polygon, hand_holes = shape
                mask = np.zeros((height, width), dtype=np.uint8)
                cv2.fillPoly(mask, [np.array(polygon, dtype=np.int32)], 255, lineType=cv2.LINE_AA)
                for cx, cy, rx, ry in hand_holes:
                    cv2.ellipse(mask, (cx, cy), (rx, ry), 0, 0, 360, 0, -1, cv2.LINE_AA)
                mask = cv2.GaussianBlur(mask, (5, 5), 0).astype(np.float32) / 255.0
                # The requested effect is intentionally much stronger than a soft
                # cosmetic blur: coarse mosaic removes fabric, zipper and logo detail.
                pixelated = cv2.resize(frame, (width // 12, height // 12), interpolation=cv2.INTER_AREA)
                pixelated = cv2.resize(pixelated, (width, height), interpolation=cv2.INTER_NEAREST)
                frame = np.clip(frame.astype(np.float32) * (1 - mask[..., None]) + pixelated.astype(np.float32) * mask[..., None], 0, 255).astype(np.uint8)
                applied += 1
            if process.stdin is None:
                fail("encoder unavailable")
            process.stdin.write(frame.tobytes())
    finally:
        capture.release()
        if process.stdin is not None:
            process.stdin.close()
        if process.wait() != 0:
            fail("video encoder failed")
    subprocess.run([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-n", "-i", str(video_only), "-i", str(source),
        "-map", "0:v:0", "-map", "1:a?", "-c:v", "copy", "-c:a", "copy", "-movflags", "+faststart", str(output),
    ], check=True)
    video_only.unlink()
    stats.write_text(json.dumps({
        "source": str(source), "output": str(output), "frameCount": frame_count, "maskedFrames": applied,
        "maskPolicy": "tight full-garment polygons with explicit hand cut-outs; no body, background or subtitle expansion",
        "windowsSec": [{"start": item[0], "end": item[1]} for item in WINDOWS], "audioCopied": has_audio,
    }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
