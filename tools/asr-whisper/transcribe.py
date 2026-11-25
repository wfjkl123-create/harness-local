"""Transcribe a media file with faster-whisper and write a whisper-style JSON.

Usage: .venv/Scripts/python.exe transcribe.py <media> <out.json> [--model small] [--language en]
"""
import argparse
import json
import subprocess
import sys

import numpy as np

from faster_whisper import WhisperModel


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("media")
    ap.add_argument("out")
    ap.add_argument("--model", default="small")
    ap.add_argument("--language", default=None)
    args = ap.parse_args()

    # Decode with the system ffmpeg (argument list, no shell) instead of PyAV:
    # the PyAV version resolved for this environment rejects faster-whisper's open() call.
    pcm = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", args.media, "-vn", "-ac", "1", "-ar", "16000",
         "-f", "f32le", "-"],
        check=True, capture_output=True,
    ).stdout
    audio = np.frombuffer(pcm, dtype=np.float32)

    model = WhisperModel(args.model, device="cpu", compute_type="int8")
    segments, info = model.transcribe(
        audio, language=args.language, word_timestamps=True, vad_filter=True
    )
    out = {"language": info.language, "duration": info.duration, "segments": []}
    for s in segments:
        out["segments"].append(
            {
                "start": round(s.start, 2),
                "end": round(s.end, 2),
                "text": s.text.strip(),
                "words": [
                    {"start": round(w.start, 2), "end": round(w.end, 2), "word": w.word.strip()}
                    for w in (s.words or [])
                ],
            }
        )
        print(f"[{s.start:6.2f}-{s.end:6.2f}] {s.text.strip()}")
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    return 0


if __name__ == "__main__":
    sys.exit(main())
