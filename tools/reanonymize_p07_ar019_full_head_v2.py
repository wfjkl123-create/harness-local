#!/usr/bin/env python3
"""Create the complete, head-only anonymous motion plate for P07 / AR019.

This is deliberately source-specific.  It refuses any source other than the
locked 147-frame AR019 authority and writes every decoded frame to an ffmpeg
raw-video pipe, avoiding the dropped-tail-frame behaviour of OpenCV's MP4
writer.  The source audio is copied only after video-frame parity is proven.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import tempfile
from pathlib import Path
from typing import Any

import cv2
import numpy as np


EXPECTED_SOURCE_NAME = "AROLL_PACK_07.mp4"
EXPECTED_SOURCE_SHA256 = "29f71ad2cd26b7286603c68e608125c4dc23b0011e292c164d9e39ea3a782e29"
EXPECTED_WIDTH = 1080
EXPECTED_HEIGHT = 1920
EXPECTED_FPS = 30
EXPECTED_FRAMES = 147


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def probe_video(path: Path, *, count_frames: bool = False) -> dict[str, Any]:
    command = [
        "ffprobe", "-v", "error", "-select_streams", "v:0",
        "-show_entries", "stream=codec_name,width,height,avg_frame_rate,r_frame_rate,nb_frames,nb_read_frames,duration",
        "-of", "json",
    ]
    if count_frames:
        command.insert(1, "-count_frames")
    command.append(str(path))
    data = json.loads(subprocess.check_output(command, text=True))
    streams = data.get("streams", [])
    if len(streams) != 1:
        raise RuntimeError(f"{path.name}: expected exactly one video stream")
    return streams[0]


def decoded_audio_sha256(path: Path) -> str:
    command = [
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-i", str(path),
        "-map", "0:a:0", "-f", "s16le", "-",
    ]
    process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    assert process.stdout is not None
    digest = hashlib.sha256()
    for chunk in iter(lambda: process.stdout.read(1024 * 1024), b""):
        digest.update(chunk)
    stderr = process.stderr.read().decode("utf-8", errors="replace") if process.stderr else ""
    if process.wait() != 0:
        raise RuntimeError(f"cannot decode audio from {path.name}: {stderr[-1000:]}")
    return digest.hexdigest()


def choose_presenter(raw: np.ndarray | None, width: int, height: int) -> tuple[tuple[int, int, int, int], list[tuple[int, int]]] | None:
    """Choose the upper, largest real face and retain its five YuNet landmarks."""
    if raw is None:
        return None
    choices: list[tuple[float, tuple[int, int, int, int], list[tuple[int, int]]]] = []
    for face in raw:
        x, y, w, h = (float(v) for v in face[:4])
        score = float(face[14])
        center_x, center_y = x + w / 2, y + h / 2
        if not (
            score >= 0.10
            and w >= 120
            and h >= 120
            and 0.16 * width <= center_x <= 0.84 * width
            and 0.05 * height <= center_y <= 0.58 * height
        ):
            continue
        landmarks = [(int(round(face[idx])), int(round(face[idx + 1]))) for idx in range(4, 14, 2)]
        choices.append((score * w * h, (int(x), int(y), int(w), int(h)), landmarks))
    if not choices:
        return None
    _, box, landmarks = max(choices, key=lambda item: item[0])
    return box, landmarks


def full_head_mask(
    shape: tuple[int, ...],
    box: tuple[int, int, int, int],
    landmarks: list[tuple[int, int]] | None = None,
) -> np.ndarray:
    """Return a head-only mask: hair/top of head through chin, excluding neck."""
    x, y, w, h = box
    center_x = x + w // 2
    top = max(0, int(round(y - 0.48 * h)))
    # YuNet's lower edge tracks the chin in this locked close-up.  Do not add
    # a neck allowance: the user explicitly requires that the microphone,
    # hands and all body pixels remain outside the anonymization envelope.
    bottom = min(shape[0] - 1, int(round(y + 1.00 * h)))
    center_y = (top + bottom) // 2
    radius_x = max(40, int(round(0.73 * w)))
    radius_y = max(55, (bottom - top) // 2)
    solid = np.zeros(shape[:2], dtype=np.uint8)
    cv2.ellipse(solid, (center_x, center_y), (radius_x, radius_y), 0, 0, 360, 255, -1)
    # A dedicated face-plane guard guarantees that jaw/lip landmarks stay well
    # inside the opaque zone even on a brief detection-size fluctuation.  Its
    # lower edge is intentionally constrained to the face box, never neck.
    cv2.ellipse(
        solid,
        (x + w // 2, y + h // 2),
        (max(32, int(round(0.60 * w))), max(48, int(round(0.52 * h)))),
        0,
        0,
        360,
        255,
        -1,
    )
    if landmarks:
        # Detector boxes can wobble by a few pixels.  A small, bounded inner
        # guard explicitly contains all five face landmarks, but never grows
        # beyond the detector's chin boundary into neck/body pixels.
        xs, ys = zip(*landmarks)
        pad_x = max(14, int(round(0.06 * w)))
        pad_y = max(14, int(round(0.06 * h)))
        left = max(0, min(xs) - pad_x)
        right = min(shape[1] - 1, max(xs) + pad_x)
        upper = max(0, min(ys) - pad_y)
        lower = min(shape[0] - 1, y + h, max(ys) + pad_y)
        cv2.rectangle(solid, (left, upper), (right, lower), 255, -1)
    return solid


def feather(mask: np.ndarray) -> np.ndarray:
    # Edge-only feathering keeps the boundary natural while all facial
    # landmarks remain in the fully opaque interior checked below.
    return cv2.GaussianBlur(mask, (31, 31), 0)


def anonymize(frame: np.ndarray, alpha_mask: np.ndarray) -> np.ndarray:
    """Make facial detail unrecoverable without touching pixels outside head."""
    width, height = frame.shape[1], frame.shape[0]
    mosaic = cv2.resize(
        frame,
        (max(1, width // 128), max(1, height // 128)),
        interpolation=cv2.INTER_AREA,
    )
    mosaic = cv2.resize(mosaic, (width, height), interpolation=cv2.INTER_NEAREST)
    broad_blur = cv2.GaussianBlur(frame, (151, 151), 0)
    scrubbed = cv2.addWeighted(mosaic, 0.88, broad_blur, 0.12, 0)
    alpha = (alpha_mask.astype(np.float32) / 255.0)[..., None]
    return (frame * (1.0 - alpha) + scrubbed * alpha).astype(np.uint8)


def encoded_contract(path: Path) -> dict[str, Any]:
    stream = probe_video(path, count_frames=True)
    contract = {
        "codec": stream.get("codec_name"),
        "width": int(stream.get("width", 0)),
        "height": int(stream.get("height", 0)),
        "avgFrameRate": stream.get("avg_frame_rate"),
        "encodedFrames": int(stream.get("nb_frames", 0)),
        "decodedFrames": int(stream.get("nb_read_frames", 0)),
        "duration": float(stream.get("duration", 0.0)),
    }
    if (
        contract["width"],
        contract["height"],
        contract["avgFrameRate"],
        contract["encodedFrames"],
        contract["decodedFrames"],
    ) != (EXPECTED_WIDTH, EXPECTED_HEIGHT, "30/1", EXPECTED_FRAMES, EXPECTED_FRAMES):
        raise RuntimeError(f"encoded frame contract failed: {contract}")
    return contract


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", required=True, type=Path)
    parser.add_argument("--model", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--stats", required=True, type=Path)
    args = parser.parse_args()
    source = args.source.resolve()
    output = args.output.resolve()
    stats = args.stats.resolve()
    if output.exists() or stats.exists():
        raise SystemExit("refusing to overwrite P07 evidence or a derivative")
    if source.name != EXPECTED_SOURCE_NAME or sha256(source) != EXPECTED_SOURCE_SHA256:
        raise SystemExit("source is not the locked P07 / AR019 authority")
    if not args.model.is_file():
        raise SystemExit("YuNet detector model is missing")

    source_stream = probe_video(source, count_frames=True)
    source_contract = (
        int(source_stream.get("width", 0)),
        int(source_stream.get("height", 0)),
        source_stream.get("avg_frame_rate"),
        int(source_stream.get("nb_frames", 0)),
        int(source_stream.get("nb_read_frames", 0)),
    )
    if source_contract != (EXPECTED_WIDTH, EXPECTED_HEIGHT, "30/1", EXPECTED_FRAMES, EXPECTED_FRAMES):
        raise SystemExit(f"unexpected locked-source contract: {source_contract}")

    fd, scratch_name = tempfile.mkstemp(prefix="p07-ar019-v2-", suffix=".mp4")
    os.close(fd)
    os.unlink(scratch_name)
    scratch = Path(scratch_name)
    encoder = [
        "ffmpeg", "-n", "-hide_banner", "-loglevel", "error", "-nostdin",
        "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{EXPECTED_WIDTH}x{EXPECTED_HEIGHT}",
        "-r", str(EXPECTED_FPS), "-i", "pipe:0", "-an",
        "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-pix_fmt", "yuv420p",
        "-r", str(EXPECTED_FPS), "-movflags", "+faststart", str(scratch),
    ]
    process = subprocess.Popen(encoder, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    detector = cv2.FaceDetectorYN.create(str(args.model), "", (EXPECTED_WIDTH, EXPECTED_HEIGHT), 0.10, 0.3, 5000)
    capture = cv2.VideoCapture(str(source))
    previous: tuple[int, int, int, int] | None = None
    fallback = (int(EXPECTED_WIDTH * 0.26), int(EXPECTED_HEIGHT * 0.12), int(EXPECTED_WIDTH * 0.48), int(EXPECTED_HEIGHT * 0.40))
    fresh = bridged = landmark_points = 0
    minimum_landmark_alpha = 255
    written = 0
    try:
        for index in range(EXPECTED_FRAMES):
            ok, frame = capture.read()
            if not ok or frame.shape != (EXPECTED_HEIGHT, EXPECTED_WIDTH, 3):
                raise RuntimeError(f"source decode failed at frame {index}")
            _, raw = detector.detect(frame)
            selected = choose_presenter(raw, EXPECTED_WIDTH, EXPECTED_HEIGHT)
            if selected is not None:
                box, landmarks = selected
                previous = box
                fresh += 1
            else:
                box, landmarks = previous or fallback, []
                bridged += 1
            solid = full_head_mask(frame.shape, box, landmarks)
            for x, y in landmarks:
                if not (0 <= x < EXPECTED_WIDTH and 0 <= y < EXPECTED_HEIGHT):
                    raise RuntimeError(f"frame {index}: invalid YuNet landmark {(x, y)}")
                minimum_landmark_alpha = min(minimum_landmark_alpha, int(solid[y, x]))
                landmark_points += 1
                if solid[y, x] != 255:
                    raise RuntimeError(f"frame {index}: facial landmark not fully covered")
            rendered = anonymize(frame, feather(solid))
            if process.stdin is None:
                raise RuntimeError("ffmpeg raw-video stdin unavailable")
            process.stdin.write(rendered.tobytes())
            written += 1
        extra_ok, _ = capture.read()
        if extra_ok:
            raise RuntimeError("source decoded more frames than locked contract")
    finally:
        capture.release()
    assert process.stdin is not None
    process.stdin.close()
    stderr = process.stderr.read().decode("utf-8", errors="replace") if process.stderr else ""
    if process.wait() != 0:
        raise RuntimeError(f"raw-video encode failed: {stderr[-2000:]}")
    if written != EXPECTED_FRAMES:
        raise RuntimeError(f"writer emitted {written} frames, expected {EXPECTED_FRAMES}")

    video_contract = encoded_contract(scratch)
    mux = [
        "ffmpeg", "-n", "-hide_banner", "-loglevel", "error", "-nostdin",
        "-i", str(scratch), "-i", str(source),
        "-map", "0:v:0", "-map", "1:a:0?", "-c:v", "copy", "-c:a", "copy",
        "-movflags", "+faststart", str(output),
    ]
    try:
        subprocess.run(mux, check=True)
    finally:
        if scratch.exists():
            scratch.unlink()

    output_contract = encoded_contract(output)
    source_audio = decoded_audio_sha256(source)
    output_audio = decoded_audio_sha256(output)
    if source_audio != output_audio:
        raise RuntimeError("decoded original audio differs after v2 mux")
    stats.write_text(
        json.dumps(
            {
                "source": str(source),
                "sourceSha256": EXPECTED_SOURCE_SHA256,
                "output": str(output),
                "outputSha256": sha256(output),
                "expectedFrameCount": EXPECTED_FRAMES,
                "rawFramesWrittenToFfmpeg": written,
                "freshYuNetPresenterDetections": fresh,
                "bridgedOrFallbackHeadMasks": bridged,
                "yuNetFacialLandmarksChecked": landmark_points,
                "minimumSolidMaskValueAtYuNetLandmarks": minimum_landmark_alpha,
                "videoOnlyEncodedContract": video_contract,
                "muxedOutputEncodedContract": output_contract,
                "decodedOriginalAudioSha256": source_audio,
                "decodedOutputAudioSha256": output_audio,
                "policy": "Every locked source frame is encoded once. Only an ellipse from hair/top-of-head through chin is strongly mosaicked and blurred; neck, shoulders, torso, hands, microphone, product, subtitles and background are outside the mask.",
                "supersedes": "P07 v1 action plate: video stream was 143/147 frames despite a 4.899410s audio container duration.",
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
