"""Remove burned-in caption text from a video by inpainting only the text pixels inside given boxes.

Usage: .venv/Scripts/python.exe inpaint_text.py <in.mp4> <out_noaudio.mp4> <boxes.json>
boxes.json: [{"x":..,"y":..,"w":..,"h":..,"t0":0,"t1":3.2,"mode":"white|pink"}, ...]  (pixel coords of the input)
Audio is not handled here; mux it back with ffmpeg afterwards.
"""
import json
import sys

import cv2
import numpy as np


def text_mask(roi, mode):
    hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
    if mode == "all":  # whole box (colourful stickers, arrows)
        return np.full(roi.shape[:2], 255, np.uint8)
    if mode == "outlined":  # pure-white lettering with a thin black outline, plus a yellow emoji star; leaves teeth and skin alone
        white = cv2.inRange(roi, (238, 238, 238), (255, 255, 255))
        yellow = cv2.inRange(hsv, (18, 150, 180), (36, 255, 255))
        dark = cv2.inRange(roi, (0, 0, 0), (70, 70, 70))
        near = cv2.dilate(white, np.ones((9, 9), np.uint8)) | cv2.dilate(yellow, np.ones((13, 13), np.uint8))
        return cv2.dilate(white | yellow | (dark & near), np.ones((3, 3), np.uint8), iterations=2)
    if mode == "faint":  # thin semi-transparent light watermark: only strokes brighter than their surroundings
        gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
        top = cv2.morphologyEx(gray, cv2.MORPH_TOPHAT, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (17, 17)))
        m = cv2.inRange(top, 9, 255)
        return cv2.dilate(m, np.ones((3, 3), np.uint8), iterations=2)
    if mode == "sticker":  # red outline/arrow + pure-white text + the dark shadow right next to the text
        # outline flashes red / orange / yellow, so take every fully saturated warm hue (skin is far less saturated)
        red = cv2.inRange(hsv, (0, 170, 150), (35, 255, 255)) | cv2.inRange(hsv, (168, 170, 150), (180, 255, 255))
        white = cv2.inRange(roi, (242, 242, 242), (255, 255, 255))
        near = cv2.dilate(white, np.ones((15, 15), np.uint8))
        dark = cv2.inRange(roi, (0, 0, 0), (45, 45, 45)) & near
        return cv2.dilate(red | white | dark, np.ones((5, 5), np.uint8), iterations=2)
    if mode == "pink":
        m1 = cv2.inRange(hsv, (150, 60, 120), (180, 255, 255))
        m2 = cv2.inRange(hsv, (0, 60, 120), (8, 255, 255))
        white = cv2.inRange(roi, (225, 225, 225), (255, 255, 255))
        m = m1 | m2 | white
    else:
        m = cv2.inRange(roi, (205, 205, 205), (255, 255, 255))
    return cv2.dilate(m, np.ones((5, 5), np.uint8), iterations=2)


def static_masks(src, boxes):
    """For boxes with mode "static" / "static_faint": the overlay never moves, so find its exact pixels once.

    A pixel belongs to the overlay when it looks the same in almost every frame of [t0, t1) while the footage
    behind it keeps changing: always near-white (lettering), always saturated warm (emoji star, sticker outline),
    or always dark right next to those (black outline). "static_faint" is for a semi-transparent light watermark:
    always brighter than its surroundings. Teeth, clouds and skin fail the "almost every frame" test.
    """
    todo = [b for b in boxes if b.get("mode") in ("static", "static_faint")]
    if not todo:
        return
    cap = cv2.VideoCapture(src)
    fps = cap.get(cv2.CAP_PROP_FPS)
    acc = [dict(n=0, white=0.0, warm=0.0, dark=0.0, top=0.0) for _ in todo]
    i = 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        t = i / fps
        if i % 3 == 0:
            for b, a in zip(todo, acc):
                if b.get("t0", 0) <= t < b.get("t1", 1e9):
                    roi = frame[b["y"]:b["y"] + b["h"], b["x"]:b["x"] + b["w"]]
                    hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
                    a["n"] += 1
                    a["white"] = a["white"] + (cv2.inRange(roi, (222, 222, 222), (255, 255, 255)) > 0)
                    a["warm"] = a["warm"] + (cv2.inRange(hsv, (0, 150, 150), (40, 255, 255)) > 0)
                    a["dark"] = a["dark"] + (cv2.inRange(roi, (0, 0, 0), (85, 85, 85)) > 0)
                    gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
                    top = cv2.morphologyEx(gray, cv2.MORPH_TOPHAT, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (17, 17)))
                    a["top"] = a["top"] + (top > 7)
        i += 1
    cap.release()
    for b, a in zip(todo, acc):
        n = max(a["n"], 1)
        keep = float(b.get("keep", 0.8))
        if b["mode"] == "static_faint":
            m = (a["top"] / n > keep)
        else:
            core = (a["white"] / n > keep) | (a["warm"] / n > keep)
            near = cv2.dilate(core.astype(np.uint8), np.ones((15, 15), np.uint8)) > 0
            m = core | ((a["dark"] / n > keep) & near)
        m = cv2.dilate(m.astype(np.uint8) * 255, np.ones((3, 3), np.uint8), iterations=int(b.get("grow", 2)))
        b["_mask"] = m
        print(f"static mask {b['mode']} box=({b['x']},{b['y']},{b['w']},{b['h']}) frames={a['n']} pixels={int((m > 0).sum())}")
        if b.get("dump"):
            cv2.imwrite(b["dump"], m)


def main():
    src, dst, boxes_path = sys.argv[1:4]
    radius = int(sys.argv[4]) if len(sys.argv) > 4 else 7  # inpaint radius; a smaller one keeps thin fills sharper
    boxes = json.load(open(boxes_path, encoding="utf-8"))
    static_masks(src, boxes)
    cap = cv2.VideoCapture(src)
    fps = cap.get(cv2.CAP_PROP_FPS)
    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)); h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    out = cv2.VideoWriter(dst, cv2.VideoWriter_fourcc(*"mp4v"), fps, (w, h))
    i = 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        t = i / fps
        mask = np.zeros((h, w), np.uint8)
        for b in boxes:
            if b.get("t0", 0) <= t < b.get("t1", 1e9):
                x, y, bw, bh = b["x"], b["y"], b["w"], b["h"]
                if "_mask" in b:
                    mask[y:y + bh, x:x + bw] |= b["_mask"]
                else:
                    mask[y:y + bh, x:x + bw] |= text_mask(frame[y:y + bh, x:x + bw], b.get("mode", "white"))
        if mask.any():
            frame = cv2.inpaint(frame, mask, radius, cv2.INPAINT_TELEA)
        out.write(frame)
        i += 1
    out.release()
    print(f"frames={i} fps={fps}")


if __name__ == "__main__":
    main()
