#!/usr/bin/env python3
"""Remove the inner-face geometry from the existing locked depth control video.

This is deliberately not a colour-video reference. It keeps the approved depth
motion, head outline, body, camera path and occlusion, while a feathered moving
mask removes eyes/nose/mouth depth detail. The character board remains the only
identity authority and the black product board remains the only product authority.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
import subprocess
import sys

import cv2
import numpy as np


WIDTH = 720
HEIGHT = 1280
FPS = 30
FRAME_COUNT = 295


def fail(message: str) -> None:
    raise RuntimeError(message)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def require_missing(path: Path, label: str) -> None:
    if path.exists():
        fail(f"{label} already exists; refusing to overwrite: {path}")


def verify_depth(path: Path) -> None:
    capture = cv2.VideoCapture(str(path))
    if not capture.isOpened():
        fail("could not open locked depth reference")
    values = (
        int(capture.get(cv2.CAP_PROP_FRAME_WIDTH)),
        int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT)),
        round(float(capture.get(cv2.CAP_PROP_FPS))),
        int(capture.get(cv2.CAP_PROP_FRAME_COUNT)),
    )
    capture.release()
    if values != (WIDTH, HEIGHT, FPS, FRAME_COUNT):
        fail(f"locked depth metadata differs: {values}")


def boxes(landmarks: Path) -> list[np.ndarray]:
    data = json.loads(landmarks.read_text(encoding="utf-8"))
    if (data.get("frameCount"), data.get("width"), data.get("height"), data.get("frameRate")) != (FRAME_COUNT, WIDTH, HEIGHT, FPS):
        fail("landmark geometry does not match the locked source")
    values = [frame.get("featureBox") for frame in data.get("frames", [])]
    if len(values) != FRAME_COUNT or any(value is None for value in values):
        fail("face feature geometry must be complete before depth face scrub")
    return [np.array(value, dtype=np.float64) for value in values]


def writer(path: Path) -> subprocess.Popen:
    path.parent.mkdir(parents=True, exist_ok=True)
    return subprocess.Popen([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-n",
        "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{WIDTH}x{HEIGHT}", "-r", str(FPS), "-i", "pipe:0",
        "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "17", "-profile:v", "high",
        "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(path)
    ], stdin=subprocess.PIPE)


def close(process: subprocess.Popen, label: str) -> None:
    if process.stdin is None:
        fail(f"{label} writer stdin unavailable")
    process.stdin.close()
    if process.wait() != 0:
        fail(f"{label} encoding failed")


def mask_for(box: np.ndarray) -> np.ndarray:
    x, y, width, height = box.tolist()
    x = max(0.0, min(float(WIDTH - 1), x))
    y = max(0.0, min(float(HEIGHT - 1), y))
    width = max(2.0, min(float(WIDTH) - x, width))
    height = max(2.0, min(float(HEIGHT) - y, height))
    mask = np.zeros((HEIGHT, WIDTH), dtype=np.uint8)
    cv2.ellipse(mask, (round(x + width / 2), round(y + height / 2)), (max(1, round(width / 2)), max(1, round(height / 2))), 0.0, 0.0, 360.0, 255, -1, cv2.LINE_AA)
    feather = max(5, min(15, round(min(width, height) * 0.07)))
    return cv2.GaussianBlur(mask, (feather * 2 + 1, feather * 2 + 1), 0).astype(np.float32) / 255.0


def scrub_full(depth: Path, output: Path, feature_boxes: list[np.ndarray]) -> None:
    capture = cv2.VideoCapture(str(depth))
    process = writer(output)
    try:
        for frame_index in range(FRAME_COUNT):
            ok, frame = capture.read()
            if not ok:
                fail(f"depth video ended at frame {frame_index}")
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            # Strong spatial smoothing deletes feature-scale face geometry but retains
            # the outer head, head direction, body pose and camera movement.
            softened = cv2.GaussianBlur(gray, (0, 0), sigmaX=15.0, sigmaY=15.0)
            mask = mask_for(feature_boxes[frame_index])
            scrubbed = gray.astype(np.float32) * (1.0 - mask) + softened.astype(np.float32) * mask
            if process.stdin is None:
                fail("full depth writer stdin unavailable")
            process.stdin.write(np.clip(scrubbed, 0, 255).astype(np.uint8).tobytes())
    finally:
        capture.release()
        close(process, "full depth face scrub")


def container(full: Path, start: int, active: int, total: int, output: Path) -> None:
    capture = cv2.VideoCapture(str(full))
    if not capture.isOpened():
        fail("could not open face-scrubbed depth")
    capture.set(cv2.CAP_PROP_POS_FRAMES, start)
    process = writer(output)
    last: np.ndarray | None = None
    try:
        for _ in range(active):
            ok, frame = capture.read()
            if not ok:
                fail("face-scrubbed depth ended during segment extraction")
            last = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            if process.stdin is None:
                fail("segment writer stdin unavailable")
            process.stdin.write(last.tobytes())
        if last is None:
            fail("segment had no active frame")
        for _ in range(total - active):
            if process.stdin is None:
                fail("segment writer stdin unavailable")
            process.stdin.write(last.tobytes())
    finally:
        capture.release()
        close(process, f"container {output.name}")


def probe(path: Path, expected_frames: int) -> dict:
    result = subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)], text=True, stdout=subprocess.PIPE, check=True)
    payload = json.loads(result.stdout)
    videos = [stream for stream in payload.get("streams", []) if stream.get("codec_type") == "video"]
    audios = [stream for stream in payload.get("streams", []) if stream.get("codec_type") == "audio"]
    if len(videos) != 1 or audios:
        fail(f"unexpected streams in {path.name}")
    video = videos[0]
    if (video.get("codec_name"), video.get("width"), video.get("height"), video.get("pix_fmt"), int(video.get("nb_frames", 0))) != ("h264", WIDTH, HEIGHT, "yuv420p", expected_frames):
        fail(f"unexpected encoding in {path.name}")
    return {"path": str(path), "sha256": sha256(path), "codec": "h264", "width": WIDTH, "height": HEIGHT, "pixelFormat": "yuv420p", "frameRate": video.get("avg_frame_rate"), "frameCount": expected_frames, "durationSec": expected_frames / FPS, "audioStreams": 0}


def main() -> None:
    if len(sys.argv) != 7:
        fail("usage: derive-summer-bra-depth-face-scrub-v1.py DEPTH_FULL LANDMARKS FULL_OUT S01_OUT S02_OUT STATS_OUT")
    depth, landmarks, full, s01, s02, stats = (Path(item).resolve() for item in sys.argv[1:])
    for item in (depth, landmarks):
        if not item.is_file():
            fail(f"input missing: {item}")
    for item, label in ((full, "full face-scrubbed depth"), (s01, "segment 1 face-scrubbed depth"), (s02, "segment 2 face-scrubbed depth"), (stats, "face-scrubbed depth stats")):
        require_missing(item, label)
    verify_depth(depth)
    feature_boxes = boxes(landmarks)
    scrub_full(depth, full, feature_boxes)
    container(full, 0, 66, 120, s01)
    container(full, 66, 229, 240, s02)
    stats.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "schemaVersion": 1,
        "inputDepth": {"path": str(depth), "sha256": sha256(depth), "width": WIDTH, "height": HEIGHT, "frameRate": FPS, "frameCount": FRAME_COUNT},
        "featureGeometry": {"path": str(landmarks), "method": "macOS Vision face landmarks from the locked source, 295/295 frames"},
        "faceScrub": {"scope": "eyes, eyebrows, nose and lips depth detail only", "method": "feathered moving mask plus Gaussian smoothing sigma 15px", "preserved": ["head outline", "head movement", "body motion", "camera path", "occlusion", "relative depth"]},
        "outputs": {"full": probe(full, 295), "segment001": probe(s01, 120), "segment002": probe(s02, 240)},
        "transferPolicy": "relative depth, camera path, subject scale, occlusion and motion timing only; never identity, facial appearance, skin tone, hair, wardrobe, product, scene colour, text or audio"
    }
    stats.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(payload, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
