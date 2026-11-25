"""Heavily blur every detected head (face + hair) in a reference video, so a video model cannot copy identities.

Usage: .venv/Scripts/python.exe blur_heads.py <in.mp4> <out_noaudio.mp4> [--pad 1.0] [--hold 6]
Detection: OpenCV Haar frontal + profile (both directions). A detected box is held for --hold frames
to cover missed detections; each box is enlarged by --pad times its size upward/sideways to cover hair.
"""
import argparse

import cv2
import numpy as np


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src"); ap.add_argument("dst")
    ap.add_argument("--pad", type=float, default=1.0)
    ap.add_argument("--hold", type=int, default=6)
    a = ap.parse_args()
    base = cv2.data.haarcascades
    front = cv2.CascadeClassifier(base + "haarcascade_frontalface_default.xml")
    alt = cv2.CascadeClassifier(base + "haarcascade_frontalface_alt2.xml")
    prof = cv2.CascadeClassifier(base + "haarcascade_profileface.xml")
    cap = cv2.VideoCapture(a.src)
    fps = cap.get(cv2.CAP_PROP_FPS)
    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)); h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    out = cv2.VideoWriter(a.dst, cv2.VideoWriter_fourcc(*"mp4v"), fps, (w, h))
    tracks = []  # [x0,y0,x1,y1,ttl]
    n = 0; hits = 0
    while True:
        ok, f = cap.read()
        if not ok:
            break
        g = cv2.equalizeHist(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY))
        ms = int(min(w, h) * 0.06)
        dets = list(front.detectMultiScale(g, 1.1, 5, minSize=(ms, ms)))
        dets += list(alt.detectMultiScale(g, 1.1, 5, minSize=(ms, ms)))
        dets += list(prof.detectMultiScale(g, 1.1, 5, minSize=(ms, ms)))
        fl = cv2.flip(g, 1)
        for (x, y, bw, bh) in prof.detectMultiScale(fl, 1.1, 5, minSize=(ms, ms)):
            dets.append((w - x - bw, y, bw, bh))
        tracks = [[*t[:4], t[4] - 1] for t in tracks if t[4] > 1]
        for (x, y, bw, bh) in dets:
            p = a.pad
            tracks.append([max(0, int(x - bw * p * 0.6)), max(0, int(y - bh * p)),
                           min(w, int(x + bw * (1 + p * 0.6))), min(h, int(y + bh * (1 + p * 0.35))), a.hold])
        if dets:
            hits += 1
        for x0, y0, x1, y1, _ in tracks:
            roi = f[y0:y1, x0:x1]
            if roi.size:
                k = max(31, (min(x1 - x0, y1 - y0) // 2) | 1)
                small = cv2.resize(roi, (max(1, (x1 - x0) // 12), max(1, (y1 - y0) // 12)))
                f[y0:y1, x0:x1] = cv2.GaussianBlur(cv2.resize(small, (x1 - x0, y1 - y0)), (k, k), 0)
        out.write(f)
        n += 1
    out.release()
    print(f"frames={n} frames_with_detection={hits}")


if __name__ == "__main__":
    main()
