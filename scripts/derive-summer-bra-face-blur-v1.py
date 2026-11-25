#!/usr/bin/env python3
"""Create face-feature-blurred motion references without modifying the source.

The output keeps the exact source camera/action/body/product geometry, but applies a
temporally-smoothed feathered Gaussian blur only over the detected eye/nose/mouth
area.  Canonical character/product assets remain the authority for all appearance.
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
WIDTH = 720
HEIGHT = 1280
FPS = 30
FRAME_COUNT = 295
MAX_MISSING_RUN = 6


def fail(message: str) -> None:
    raise RuntimeError(message)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def must_not_exist(path: Path, label: str) -> None:
    if path.exists():
        fail(f"{label} already exists; refusing to overwrite: {path}")


def require_source(path: Path) -> None:
    if not path.is_file():
        fail(f"source does not exist: {path}")
    if sha256(path) != EXPECTED_SHA:
        fail("source SHA does not match locked authority")
    capture = cv2.VideoCapture(str(path))
    if not capture.isOpened():
        fail("could not open source")
    metadata = (
        int(capture.get(cv2.CAP_PROP_FRAME_WIDTH)),
        int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT)),
        round(float(capture.get(cv2.CAP_PROP_FPS))),
        int(capture.get(cv2.CAP_PROP_FRAME_COUNT)),
    )
    capture.release()
    if metadata != (WIDTH, HEIGHT, FPS, FRAME_COUNT):
        fail(f"source metadata differs from lock: {metadata}")


def run_landmark_detection(source: Path, detector: Path, output: Path) -> dict:
    must_not_exist(output, "landmark geometry")
    output.parent.mkdir(parents=True, exist_ok=True)
    result = subprocess.run(
        ["swift", str(detector), str(source), str(output), str(FRAME_COUNT), str(FPS)],
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    if result.returncode:
        raise RuntimeError(f"Vision landmark detector failed: {result.stderr[-1600:]}")
    return json.loads(output.read_text(encoding="utf-8"))


def interpolate_boxes(raw: list[list[float] | None]) -> tuple[list[np.ndarray], dict]:
    if len(raw) != FRAME_COUNT:
        fail(f"detector returned {len(raw)} frames, expected {FRAME_COUNT}")
    valid = [index for index, box in enumerate(raw) if box is not None]
    if not valid:
        fail("Vision did not identify any usable facial-feature region")
    first, last = valid[0], valid[-1]
    missing_runs: list[int] = []
    current_run = 0
    for box in raw:
        if box is None:
            current_run += 1
        elif current_run:
            missing_runs.append(current_run)
            current_run = 0
    if current_run:
        missing_runs.append(current_run)
    if first > MAX_MISSING_RUN or FRAME_COUNT - 1 - last > MAX_MISSING_RUN:
        fail("face landmark track does not cover a source endpoint")
    if max(missing_runs, default=0) > MAX_MISSING_RUN:
        fail(f"face landmark gap exceeds {MAX_MISSING_RUN} frames")

    boxes: list[np.ndarray | None] = [np.array(box, dtype=np.float64) if box is not None else None for box in raw]
    # Extend edge gaps and linearly bridge only short detection gaps.
    for index in range(first):
        boxes[index] = boxes[first].copy()
    for index in range(last + 1, FRAME_COUNT):
        boxes[index] = boxes[last].copy()
    index = first
    while index <= last:
        if boxes[index] is not None:
            index += 1
            continue
        start = index - 1
        end = index
        while end <= last and boxes[end] is None:
            end += 1
        if end > last:
            fail("unbridgeable landmark tail")
        for offset in range(1, end - start):
            alpha = offset / (end - start)
            boxes[start + offset] = boxes[start] * (1.0 - alpha) + boxes[end] * alpha
        index = end + 1

    # EMA removes detector-frame jitter without changing the source timing.
    smoothed: list[np.ndarray] = []
    previous = boxes[0]
    if previous is None:
        fail("missing initial box after interpolation")
    for current in boxes:
        if current is None:
            fail("missing box after interpolation")
        previous = previous * 0.75 + current * 0.25
        smoothed.append(previous.copy())
    return smoothed, {
        "detectedFrames": len(valid),
        "missingFrames": FRAME_COUNT - len(valid),
        "maxMissingRun": max(missing_runs, default=0),
        "smoothing": "EMA: 0.75 previous + 0.25 detection/interpolation",
    }


def raw_writer(path: Path) -> subprocess.Popen:
    path.parent.mkdir(parents=True, exist_ok=True)
    return subprocess.Popen(
        [
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-n",
            "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{WIDTH}x{HEIGHT}", "-r", str(FPS), "-i", "pipe:0",
            "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "17", "-profile:v", "high",
            "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(path),
        ],
        stdin=subprocess.PIPE,
    )


def close_writer(writer: subprocess.Popen, label: str) -> None:
    if writer.stdin is None:
        fail(f"{label} writer did not expose stdin")
    writer.stdin.close()
    if writer.wait() != 0:
        fail(f"{label} ffmpeg encoding failed")


def feature_mask(box: np.ndarray) -> tuple[np.ndarray, float]:
    x, y, width, height = box.tolist()
    x = max(0.0, min(float(WIDTH - 1), x))
    y = max(0.0, min(float(HEIGHT - 1), y))
    width = max(2.0, min(float(WIDTH) - x, width))
    height = max(2.0, min(float(HEIGHT) - y, height))
    mask = np.zeros((HEIGHT, WIDTH), dtype=np.uint8)
    center = (round(x + width / 2), round(y + height / 2))
    axes = (max(1, round(width / 2)), max(1, round(height / 2)))
    cv2.ellipse(mask, center, axes, 0.0, 0.0, 360.0, 255, thickness=-1, lineType=cv2.LINE_AA)
    feather = max(5, min(15, round(min(width, height) * 0.07)))
    mask = cv2.GaussianBlur(mask, (feather * 2 + 1, feather * 2 + 1), 0)
    return mask.astype(np.float32) / 255.0, max(8.0, min(20.0, width * 0.075))


def blur_source(source: Path, output: Path, boxes: list[np.ndarray]) -> None:
    capture = cv2.VideoCapture(str(source))
    if not capture.isOpened():
        fail("could not reopen source for blur")
    writer = raw_writer(output)
    try:
        for frame_number in range(FRAME_COUNT):
            ok, frame = capture.read()
            if not ok:
                fail(f"source ended at frame {frame_number}")
            mask, sigma = feature_mask(boxes[frame_number])
            blurred = cv2.GaussianBlur(frame, (0, 0), sigmaX=sigma, sigmaY=sigma)
            composite = frame.astype(np.float32) * (1.0 - mask[..., None]) + blurred.astype(np.float32) * mask[..., None]
            if writer.stdin is None:
                fail("full-reference writer did not expose stdin")
            writer.stdin.write(np.clip(composite, 0, 255).astype(np.uint8).tobytes())
    finally:
        capture.release()
        close_writer(writer, "full blurred reference")


def container_from_full(full: Path, start_frame: int, active_frames: int, total_frames: int, output: Path) -> None:
    capture = cv2.VideoCapture(str(full))
    if not capture.isOpened():
        fail("could not open blurred full reference")
    capture.set(cv2.CAP_PROP_POS_FRAMES, start_frame)
    writer = raw_writer(output)
    last: np.ndarray | None = None
    try:
        for _ in range(active_frames):
            ok, frame = capture.read()
            if not ok:
                fail("blurred full reference ended during segment extraction")
            last = frame
            if writer.stdin is None:
                fail("segment writer did not expose stdin")
            writer.stdin.write(frame.tobytes())
        if last is None:
            fail("segment has no source frame")
        for _ in range(total_frames - active_frames):
            if writer.stdin is None:
                fail("segment writer did not expose stdin")
            writer.stdin.write(last.tobytes())
    finally:
        capture.release()
        close_writer(writer, f"segment {output.name}")


def probe(path: Path, expected_frames: int) -> dict:
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)],
        check=True, text=True, stdout=subprocess.PIPE,
    )
    payload = json.loads(result.stdout)
    streams = payload.get("streams", [])
    videos = [stream for stream in streams if stream.get("codec_type") == "video"]
    audios = [stream for stream in streams if stream.get("codec_type") == "audio"]
    if len(videos) != 1 or audios:
        fail(f"unexpected stream layout for {path.name}")
    video = videos[0]
    if (video.get("codec_name"), video.get("width"), video.get("height"), video.get("pix_fmt")) != ("h264", WIDTH, HEIGHT, "yuv420p"):
        fail(f"unexpected video encoding for {path.name}")
    frames = int(video.get("nb_frames", 0))
    if frames != expected_frames:
        fail(f"{path.name} has {frames} frames, expected {expected_frames}")
    return {
        "path": str(path),
        "sha256": sha256(path),
        "codec": video.get("codec_name"),
        "width": video.get("width"),
        "height": video.get("height"),
        "pixelFormat": video.get("pix_fmt"),
        "frameRate": video.get("avg_frame_rate"),
        "frameCount": frames,
        "durationSec": frames / FPS,
        "audioStreams": len(audios),
    }


def main() -> None:
    if len(sys.argv) != 8:
        fail("usage: derive-summer-bra-face-blur-v1.py SOURCE DETECTOR FULL_OUT SEG1_OUT SEG2_OUT LANDMARKS_JSON STATS_JSON")
    source, detector, full, segment_one, segment_two, landmarks, stats = (Path(item).resolve() for item in sys.argv[1:])
    require_source(source)
    for path, label in ((full, "full blurred reference"), (segment_one, "segment 1 blurred reference"), (segment_two, "segment 2 blurred reference"), (stats, "blur stats")):
        must_not_exist(path, label)
    data = run_landmark_detection(source, detector, landmarks)
    if (data.get("frameCount"), data.get("width"), data.get("height"), data.get("frameRate")) != (FRAME_COUNT, WIDTH, HEIGHT, FPS):
        fail("Vision detector output does not match locked source geometry")
    feature_boxes = [record.get("featureBox") for record in data.get("frames", [])]
    boxes, tracking = interpolate_boxes(feature_boxes)
    blur_source(source, full, boxes)
    container_from_full(full, 0, 66, 120, segment_one)
    container_from_full(full, 66, 229, 240, segment_two)
    stats.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "schemaVersion": 1,
        "source": {"path": str(source), "sha256": EXPECTED_SHA, "width": WIDTH, "height": HEIGHT, "frameRate": FPS, "frameCount": FRAME_COUNT},
        "detector": {"name": "macOS Vision VNDetectFaceLandmarksRequest", "geometryPath": str(landmarks)},
        "tracking": tracking,
        "mask": {"scope": "eyes, eyebrows, nose and lips only", "shape": "feathered ellipse", "featureMargin": "12% face width, 10% face height", "blurSigmaPx": "max(8, min(20, featureBoxWidth*0.075))"},
        "outputs": {
            "full": probe(full, 295),
            "segment001": probe(segment_one, 120),
            "segment002": probe(segment_two, 240),
        },
        "sourceTransferPolicy": "motion/camera/relative pose only; never identity, facial appearance, hair, clothing, product, background color or texture",
    }
    stats.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(payload, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
