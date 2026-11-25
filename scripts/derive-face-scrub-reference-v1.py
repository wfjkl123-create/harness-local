#!/usr/bin/env python3
"""Remove readable source-face identity while preserving the reference video.

The input geometry is produced by detect-face-landmarks.swift.  Only the inner
face oval is blurred.  Frames without a detected face remain byte-visually
unchanged apart from the unavoidable video re-encode.  Original audio is copied
from the source into the derived reference.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
import subprocess
import sys

import cv2
import numpy as np


MAX_INTERPOLATION_GAP = 6


def fail(message: str) -> None:
    raise RuntimeError(message)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def probe(path: Path) -> dict:
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)],
        check=True,
        text=True,
        stdout=subprocess.PIPE,
    )
    return json.loads(result.stdout)


def source_contract(path: Path, expected_sha: str) -> dict:
    if not path.is_file():
        fail(f"source does not exist: {path}")
    actual_sha = sha256(path)
    if actual_sha != expected_sha:
        fail(f"source SHA mismatch: expected {expected_sha}, got {actual_sha}")
    payload = probe(path)
    videos = [stream for stream in payload.get("streams", []) if stream.get("codec_type") == "video"]
    audios = [stream for stream in payload.get("streams", []) if stream.get("codec_type") == "audio"]
    if len(videos) != 1:
        fail("source must contain exactly one video stream")
    video = videos[0]
    fps_num, fps_den = (int(item) for item in video["avg_frame_rate"].split("/"))
    fps = fps_num / fps_den
    if abs(fps - round(fps)) > 1e-6:
        fail(f"non-integer frame rate is not supported: {fps}")
    frame_count = int(video.get("nb_frames") or 0)
    if frame_count <= 0:
        fail("source frame count is unavailable")
    return {
        "path": str(path),
        "sha256": actual_sha,
        "width": int(video["width"]),
        "height": int(video["height"]),
        "frameRate": int(round(fps)),
        "frameCount": frame_count,
        "durationSec": float(payload["format"]["duration"]),
        "audioStreams": len(audios),
        "audio": [
            {
                "codec": stream.get("codec_name"),
                "sampleRate": stream.get("sample_rate"),
                "channels": stream.get("channels"),
            }
            for stream in audios
        ],
    }


def load_corrections(path: Path | None, frame_count: int) -> list[dict]:
    if path is None:
        return []
    payload = json.loads(path.read_text(encoding="utf-8"))
    corrections = payload.get("forceInterpolations")
    if not isinstance(corrections, list):
        fail("correction file must contain forceInterpolations")
    normalized = []
    for index, correction in enumerate(corrections):
        if not isinstance(correction, dict):
            fail(f"forceInterpolations[{index}] must be an object")
        values = {key: int(correction[key]) for key in ("startFrame", "endFrame")}
        if not (0 <= values["startFrame"] <= values["endFrame"] < frame_count):
            fail(f"forceInterpolations[{index}] has an invalid replacement range")
        fixed_box = correction.get("fixedBox")
        if fixed_box is not None:
            if (not isinstance(fixed_box, list) or len(fixed_box) != 4
                    or float(fixed_box[2]) <= 0 or float(fixed_box[3]) <= 0):
                fail(f"forceInterpolations[{index}].fixedBox must contain x, y and positive width, height")
            values["fixedBox"] = [float(item) for item in fixed_box]
            extra_fixed_boxes = correction.get("extraFixedBoxes", [])
            if not isinstance(extra_fixed_boxes, list):
                fail(f"forceInterpolations[{index}].extraFixedBoxes must be an array")
            normalized_extra_boxes = []
            for extra_index, extra_box in enumerate(extra_fixed_boxes):
                if (not isinstance(extra_box, list) or len(extra_box) != 4
                        or float(extra_box[2]) <= 0 or float(extra_box[3]) <= 0):
                    fail(f"forceInterpolations[{index}].extraFixedBoxes[{extra_index}] must contain x, y and positive width, height")
                normalized_extra_boxes.append([float(item) for item in extra_box])
            values["extraFixedBoxes"] = normalized_extra_boxes
        else:
            values.update({key: int(correction[key]) for key in ("leftAnchorFrame", "rightAnchorFrame")})
            if not (0 <= values["leftAnchorFrame"] < frame_count and 0 <= values["rightAnchorFrame"] < frame_count):
                fail(f"forceInterpolations[{index}] has an invalid anchor")
        normalized.append({**values, "reason": str(correction.get("reason", "manual visual audit correction"))})
    return normalized


def load_track(path: Path, contract: dict, corrections: list[dict]) -> tuple[list[np.ndarray | None], dict, dict[int, list[np.ndarray]]]:
    document = json.loads(path.read_text(encoding="utf-8"))
    frames = document.get("frames")
    if not isinstance(frames, list) or len(frames) != contract["frameCount"]:
        fail("geometry frame count does not match source")
    raw: list[np.ndarray | None] = []
    for frame in frames:
        box = frame.get("bbox") if isinstance(frame, dict) else None
        raw.append(np.array(box, dtype=np.float64) if isinstance(box, list) and len(box) == 4 else None)

    applied_corrections = []
    extra_fixed_boxes_by_frame: dict[int, list[np.ndarray]] = {}
    for correction in corrections:
        if "fixedBox" in correction:
            fixed = np.array(correction["fixedBox"], dtype=np.float64)
            extras = [np.array(box, dtype=np.float64) for box in correction.get("extraFixedBoxes", [])]
            for frame_index in range(correction["startFrame"], correction["endFrame"] + 1):
                raw[frame_index] = fixed.copy()
                if extras:
                    extra_fixed_boxes_by_frame[frame_index] = [box.copy() for box in extras]
        else:
            left = raw[correction["leftAnchorFrame"]]
            right = raw[correction["rightAnchorFrame"]]
            if left is None or right is None:
                fail("forced interpolation anchors must both contain detected face boxes")
            span = correction["endFrame"] - correction["startFrame"] + 1
            for offset, frame_index in enumerate(range(correction["startFrame"], correction["endFrame"] + 1), start=1):
                alpha = offset / (span + 1)
                raw[frame_index] = left * (1.0 - alpha) + right * alpha
        applied_corrections.append(correction)

    detected = sum(box is not None for box in raw)
    if detected == 0:
        fail("no face was detected in the source clip")

    interpolated = 0
    index = 0
    while index < len(raw):
        if raw[index] is not None:
            index += 1
            continue
        start = index
        while index < len(raw) and raw[index] is None:
            index += 1
        end = index - 1
        gap = end - start + 1
        left = raw[start - 1] if start > 0 else None
        right = raw[index] if index < len(raw) else None
        if gap <= MAX_INTERPOLATION_GAP and left is not None and right is not None:
            left_center = left[:2] + left[2:] * 0.5
            right_center = right[:2] + right[2:] * 0.5
            mean_width = max(1.0, (left[2] + right[2]) * 0.5)
            size_ratio = max(left[2] / max(right[2], 1.0), right[2] / max(left[2], 1.0))
            if np.linalg.norm(left_center - right_center) <= mean_width * 0.9 and size_ratio <= 1.8:
                for offset in range(1, gap + 1):
                    alpha = offset / (gap + 1)
                    raw[start + offset - 1] = left * (1.0 - alpha) + right * alpha
                    interpolated += 1

    forced_reset_frames = {
        frame_index
        for correction in corrections
        for frame_index in (correction["startFrame"], correction["endFrame"] + 1)
        if frame_index < len(raw)
    }
    smoothed: list[np.ndarray | None] = []
    previous: np.ndarray | None = None
    previous_index: int | None = None
    resets = 0
    for frame_index, box in enumerate(raw):
        if box is None:
            smoothed.append(None)
            previous = None
            previous_index = None
            continue
        if previous is None or previous_index is None or frame_index in forced_reset_frames:
            current = box.copy()
            resets += 1
        else:
            prior_center = previous[:2] + previous[2:] * 0.5
            center = box[:2] + box[2:] * 0.5
            jump = np.linalg.norm(center - prior_center)
            size_ratio = max(previous[2] / max(box[2], 1.0), box[2] / max(previous[2], 1.0))
            if frame_index - previous_index > 1 or jump > max(previous[2], box[2]) * 0.9 or size_ratio > 1.8:
                current = box.copy()
                resets += 1
            else:
                current = previous * 0.72 + box * 0.28
        smoothed.append(current)
        previous = current
        previous_index = frame_index

    return smoothed, {
        "detectedFrames": detected,
        "interpolatedFrames": interpolated,
        "unmodifiedNoFaceFrames": sum(box is None for box in smoothed),
        "trackResets": resets,
        "forcedInterpolationCorrections": applied_corrections,
        "maxInterpolationGap": MAX_INTERPOLATION_GAP,
        "smoothing": "EMA 0.72 previous + 0.28 current; reset on cut/jump",
    }, extra_fixed_boxes_by_frame


def face_mask(box: np.ndarray, width: int, height: int, full_head: bool = False) -> tuple[np.ndarray, float]:
    x, y, box_width, box_height = box.tolist()
    # The default only removes facial identity.  Full-head mode intentionally
    # includes hair, ears and the complete head silhouette down to the chin,
    # but stops above the neck and shoulders.
    if full_head:
        center = (round(x + box_width * 0.50), round(y + box_height * 0.29))
        axes = (max(2, round(box_width * 0.78)), max(2, round(box_height * 0.86)))
    else:
        center = (round(x + box_width * 0.50), round(y + box_height * 0.50))
        axes = (max(2, round(box_width * 0.68)), max(2, round(box_height * 0.75)))
    mask = np.zeros((height, width), dtype=np.uint8)
    cv2.ellipse(mask, center, axes, 0, 0, 360, 255, thickness=-1, lineType=cv2.LINE_AA)
    feather = max(7, min(25, round(min(box_width, box_height) * 0.11)))
    mask = cv2.GaussianBlur(mask, (feather * 2 + 1, feather * 2 + 1), 0)
    # Large partially cropped faces can leave readable brow/eye contours at
    # sigma 48.  Sigma 96 keeps a soft photographic edge while removing the
    # identity-bearing feature contrast required by this mechanical route.
    sigma = max(18.0, min(96.0, box_width * (0.27 if full_head else 0.20)))
    return mask.astype(np.float32) / 255.0, sigma


def encode_video_only(
    source: Path,
    output: Path,
    boxes: list[np.ndarray | None],
    contract: dict,
    extra_fixed_boxes_by_frame: dict[int, list[np.ndarray]] | None = None,
    full_head: bool = False,
) -> None:
    capture = cv2.VideoCapture(str(source))
    if not capture.isOpened():
        fail("could not open source for derivation")
    process = subprocess.Popen(
        [
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-n",
            "-f", "rawvideo", "-pix_fmt", "bgr24",
            "-s", f"{contract['width']}x{contract['height']}",
            "-r", str(contract["frameRate"]), "-i", "pipe:0",
            "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "17",
            "-profile:v", "high", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(output),
        ],
        stdin=subprocess.PIPE,
    )
    try:
        for frame_index, box in enumerate(boxes):
            ok, frame = capture.read()
            if not ok:
                fail(f"source ended at frame {frame_index}")
            result = frame
            if box is not None:
                mask, sigma = face_mask(box, contract["width"], contract["height"], full_head)
                blurred = cv2.GaussianBlur(frame, (0, 0), sigmaX=sigma, sigmaY=sigma)
                mixed = frame.astype(np.float32) * (1.0 - mask[..., None]) + blurred.astype(np.float32) * mask[..., None]
                result = np.clip(mixed, 0, 255).astype(np.uint8)
            if extra_fixed_boxes_by_frame and frame_index in extra_fixed_boxes_by_frame:
                for extra_box in extra_fixed_boxes_by_frame[frame_index]:
                    mask, sigma = face_mask(extra_box, contract["width"], contract["height"], full_head)
                    blurred = cv2.GaussianBlur(frame, (0, 0), sigmaX=sigma, sigmaY=sigma)
                    mixed = result.astype(np.float32) * (1.0 - mask[..., None]) + blurred.astype(np.float32) * mask[..., None]
                    result = np.clip(mixed, 0, 255).astype(np.uint8)
            if process.stdin is None:
                fail("encoder stdin is unavailable")
            process.stdin.write(result.tobytes())
    finally:
        capture.release()
        if process.stdin is not None:
            process.stdin.close()
        if process.wait() != 0:
            fail("face-scrub video encoder failed")


def mux_audio(video_only: Path, source: Path, output: Path) -> None:
    subprocess.run(
        [
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-n",
            "-i", str(video_only), "-i", str(source),
            "-map", "0:v:0", "-map", "1:a?", "-c:v", "copy", "-c:a", "copy",
            "-movflags", "+faststart", str(output),
        ],
        check=True,
    )


def output_contract(path: Path, source: dict) -> dict:
    payload = probe(path)
    videos = [stream for stream in payload.get("streams", []) if stream.get("codec_type") == "video"]
    audios = [stream for stream in payload.get("streams", []) if stream.get("codec_type") == "audio"]
    if len(videos) != 1:
        fail("derived output does not contain exactly one video stream")
    video = videos[0]
    actual = {
        "width": int(video["width"]),
        "height": int(video["height"]),
        "frameCount": int(video.get("nb_frames") or 0),
        "frameRate": video.get("avg_frame_rate"),
        "audioStreams": len(audios),
    }
    expected = {
        "width": source["width"],
        "height": source["height"],
        "frameCount": source["frameCount"],
        "frameRate": f"{source['frameRate']}/1",
        "audioStreams": source["audioStreams"],
    }
    if actual != expected:
        fail(f"derived output contract mismatch: expected {expected}, got {actual}")
    return {
        "path": str(path),
        "sha256": sha256(path),
        **actual,
        "durationSec": float(payload["format"]["duration"]),
    }


def main() -> None:
    if len(sys.argv) not in (6, 7, 8):
        fail("usage: derive-face-scrub-reference-v1.py SOURCE EXPECTED_SHA LANDMARKS_JSON OUTPUT_MP4 STATS_JSON [CORRECTIONS_JSON] [--full-head]")
    source = Path(sys.argv[1]).resolve()
    expected_sha = sys.argv[2]
    landmarks = Path(sys.argv[3]).resolve()
    output = Path(sys.argv[4]).resolve()
    stats = Path(sys.argv[5]).resolve()
    flag = sys.argv[-1] if len(sys.argv) in (7, 8) and sys.argv[-1] == "--full-head" else None
    full_head = flag == "--full-head"
    corrections_arg = sys.argv[6] if (len(sys.argv) == 7 and not full_head) or len(sys.argv) == 8 else None
    corrections_path = Path(corrections_arg).resolve() if corrections_arg else None
    for path, label in ((output, "output"), (stats, "stats")):
        if path.exists():
            fail(f"{label} already exists; refusing to overwrite: {path}")

    source_info = source_contract(source, expected_sha)
    corrections = load_corrections(corrections_path, source_info["frameCount"])
    boxes, tracking, extra_fixed_boxes_by_frame = load_track(landmarks, source_info, corrections)
    output.parent.mkdir(parents=True, exist_ok=True)
    stats.parent.mkdir(parents=True, exist_ok=True)
    video_only = output.with_name(f".{output.stem}.video-only.tmp.mp4")
    if video_only.exists():
        fail(f"temporary output already exists: {video_only}")
    try:
        encode_video_only(source, video_only, boxes, source_info, extra_fixed_boxes_by_frame, full_head)
        mux_audio(video_only, source, output)
    finally:
        if video_only.exists():
            video_only.unlink()

    payload = {
        "schemaVersion": 1,
        "method": "macOS Vision largest-face track plus feathered Gaussian blur",
        "source": source_info,
        "geometrySource": {"path": str(landmarks), "detector": "VNDetectFaceLandmarksRequest"},
        "correctionSource": str(corrections_path) if corrections_path else None,
        "tracking": tracking,
        "mask": {
            "scope": "full head through chin; no neck or shoulders" if full_head else "full facial identity envelope; old brows, eyes, nose, mouth, cheek and jaw detail removed",
            "preserved": "neck, body, wardrobe, product, subtitles, background and edit" if full_head else "hair, hairline, ears, earrings, head outline, body, wardrobe, product, subtitles, background and edit",
            "blurSigmaPx": "max(18, min(96, faceBoxWidth*0.27))" if full_head else "max(18, min(96, faceBoxWidth*0.20))",
        },
        "audioPolicy": "copy original audio stream without semantic change",
        "output": output_contract(output, source_info),
    }
    stats.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(payload, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
