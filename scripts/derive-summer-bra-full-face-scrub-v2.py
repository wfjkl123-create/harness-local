#!/usr/bin/env python3
"""Derive a source-video reference with the original face's identity cues removed.

It deliberately preserves every non-face pixel and the original frame cadence.  Inside
the tracked face oval it applies a strong, feathered blur: old eyes, brows, nose,
mouth, cheek geometry and jaw-detail cannot act as a second identity reference.  The
head outline, hair, ears, pose, body, product, set, camera and edit stay untouched.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
import subprocess
import sys

import cv2
import numpy as np

EXPECTED_SHA = "2e15380ff9c8952ccee00ccdd92947ad010954980e4ee31e640bbd17fa7c29db"
WIDTH, HEIGHT, FPS, FRAME_COUNT = 720, 1280, 30, 295
MAX_MISSING_RUN = 6


def fail(message: str) -> None:
    raise RuntimeError(message)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def require_missing(path: Path, label: str) -> None:
    if path.exists():
        fail(f"{label} already exists; refusing to overwrite: {path}")


def require_source(path: Path) -> None:
    if not path.is_file() or sha256(path) != EXPECTED_SHA:
        fail("source does not match the locked 9.833-second authority clip")
    capture = cv2.VideoCapture(str(path))
    if not capture.isOpened():
        fail("could not open source")
    geometry = (
        int(capture.get(cv2.CAP_PROP_FRAME_WIDTH)), int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT)),
        round(capture.get(cv2.CAP_PROP_FPS)), int(capture.get(cv2.CAP_PROP_FRAME_COUNT))
    )
    capture.release()
    if geometry != (WIDTH, HEIGHT, FPS, FRAME_COUNT):
        fail(f"source geometry mismatch: {geometry}")


def smoothed_boxes(document: dict) -> tuple[list[np.ndarray], dict]:
    frames = document.get("frames")
    if not isinstance(frames, list) or len(frames) != FRAME_COUNT:
        fail("landmark geometry has an unexpected frame count")
    raw = [frame.get("bbox") if isinstance(frame, dict) else None for frame in frames]
    valid = [index for index, box in enumerate(raw) if isinstance(box, list) and len(box) == 4]
    if not valid:
        fail("no face track present")
    first, last = valid[0], valid[-1]
    runs, run = [], 0
    for item in raw:
        if item is None:
            run += 1
        elif run:
            runs.append(run)
            run = 0
    if run:
        runs.append(run)
    if first > MAX_MISSING_RUN or FRAME_COUNT - 1 - last > MAX_MISSING_RUN or max(runs, default=0) > MAX_MISSING_RUN:
        fail("face track has a gap too long to interpolate safely")
    boxes: list[np.ndarray | None] = [np.array(value, dtype=np.float64) if value is not None else None for value in raw]
    for index in range(first):
        boxes[index] = boxes[first].copy()
    for index in range(last + 1, FRAME_COUNT):
        boxes[index] = boxes[last].copy()
    index = first
    while index <= last:
        if boxes[index] is not None:
            index += 1
            continue
        start, end = index - 1, index
        while end <= last and boxes[end] is None:
            end += 1
        for offset in range(1, end - start):
            alpha = offset / (end - start)
            boxes[start + offset] = boxes[start] * (1 - alpha) + boxes[end] * alpha
        index = end + 1
    smoothed: list[np.ndarray] = []
    previous = boxes[0]
    if previous is None:
        fail("face track cannot start")
    for box in boxes:
        if box is None:
            fail("face track cannot be interpolated")
        previous = previous * 0.72 + box * 0.28
        smoothed.append(previous.copy())
    return smoothed, {"detectedFrames": len(valid), "missingFrames": FRAME_COUNT - len(valid), "maxMissingRun": max(runs, default=0), "smoothing": "EMA: 0.72 previous + 0.28 detection/interpolation"}


def face_mask(box: np.ndarray) -> tuple[np.ndarray, float]:
    x, y, width, height = box.tolist()
    # Vision's face box excludes hair/ears.  The oval keeps its outer edge intact,
    # but removes the full face interior rather than merely blurring individual eyes.
    center = (round(x + width * 0.50), round(y + height * 0.53))
    axes = (max(2, round(width * 0.46)), max(2, round(height * 0.49)))
    mask = np.zeros((HEIGHT, WIDTH), dtype=np.uint8)
    cv2.ellipse(mask, center, axes, 0, 0, 360, 255, thickness=-1, lineType=cv2.LINE_AA)
    feather = max(7, min(23, round(min(width, height) * 0.10)))
    mask = cv2.GaussianBlur(mask, (feather * 2 + 1, feather * 2 + 1), 0)
    sigma = max(16.0, min(44.0, width * 0.18))
    return mask.astype(np.float32) / 255.0, sigma


def writer(path: Path) -> subprocess.Popen:
    path.parent.mkdir(parents=True, exist_ok=True)
    return subprocess.Popen([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-n",
        "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{WIDTH}x{HEIGHT}", "-r", str(FPS), "-i", "pipe:0",
        "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "17", "-profile:v", "high",
        "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(path)
    ], stdin=subprocess.PIPE)


def derive(source: Path, output: Path, boxes: list[np.ndarray]) -> None:
    capture = cv2.VideoCapture(str(source))
    if not capture.isOpened():
        fail("could not re-open source")
    process = writer(output)
    try:
        for frame_index in range(FRAME_COUNT):
            ok, frame = capture.read()
            if not ok:
                fail(f"source ended at frame {frame_index}")
            mask, sigma = face_mask(boxes[frame_index])
            blurred = cv2.GaussianBlur(frame, (0, 0), sigmaX=sigma, sigmaY=sigma)
            result = frame.astype(np.float32) * (1 - mask[..., None]) + blurred.astype(np.float32) * mask[..., None]
            if process.stdin is None:
                fail("video writer unavailable")
            process.stdin.write(np.clip(result, 0, 255).astype(np.uint8).tobytes())
    finally:
        capture.release()
        if process.stdin is not None:
            process.stdin.close()
        if process.wait() != 0:
            fail("face-scrub encoder failed")


def probe(path: Path) -> dict:
    result = subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)], check=True, text=True, stdout=subprocess.PIPE)
    payload = json.loads(result.stdout)
    videos = [stream for stream in payload.get("streams", []) if stream.get("codec_type") == "video"]
    audios = [stream for stream in payload.get("streams", []) if stream.get("codec_type") == "audio"]
    if len(videos) != 1 or audios:
        fail("face-scrub output must contain one video stream and no audio")
    video = videos[0]
    if (video.get("codec_name"), video.get("width"), video.get("height"), video.get("pix_fmt"), int(video.get("nb_frames", 0))) != ("h264", WIDTH, HEIGHT, "yuv420p", FRAME_COUNT):
        fail("face-scrub output media contract mismatch")
    return {"path": str(path), "sha256": sha256(path), "codec": "h264", "width": WIDTH, "height": HEIGHT, "frameRate": video.get("avg_frame_rate"), "frameCount": FRAME_COUNT, "durationSec": FRAME_COUNT / FPS, "audioStreams": 0}


def main() -> None:
    if len(sys.argv) != 5:
        fail("usage: derive-summer-bra-full-face-scrub-v2.py SOURCE LANDMARKS_JSON OUTPUT_MP4 STATS_JSON")
    source, landmarks, output, stats = (Path(item).resolve() for item in sys.argv[1:])
    require_source(source)
    require_missing(output, "face-scrub output")
    require_missing(stats, "face-scrub stats")
    document = json.loads(landmarks.read_text(encoding="utf-8"))
    boxes, tracking = smoothed_boxes(document)
    derive(source, output, boxes)
    stats.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "schemaVersion": 2,
        "source": {"path": str(source), "sha256": EXPECTED_SHA, "width": WIDTH, "height": HEIGHT, "frameRate": FPS, "frameCount": FRAME_COUNT},
        "geometrySource": {"path": str(landmarks), "method": "macOS Vision VNDetectFaceLandmarksRequest bbox track"},
        "tracking": tracking,
        "mask": {"scope": "full inner face oval; excludes hair, ears and outer head silhouette", "method": "feathered full-face Gaussian blur", "blurSigmaPx": "max(16, min(44, faceBoxWidth*0.18))"},
        "transferPolicy": {"allow": ["head pose", "gaze direction", "motion", "camera", "lighting", "body", "wardrobe", "product", "scene", "edit timing"], "deny": ["old identity", "old face shape", "old brows", "old eyes", "old nose", "old mouth", "old cheek and jaw detail"]},
        "output": probe(output)
    }
    stats.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(payload, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
