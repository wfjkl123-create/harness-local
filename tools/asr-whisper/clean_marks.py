"""Remove small dark marks (tattoos) and small bright specks (rings, earrings)
that sit on skin, frame by frame, from a reference video or image.

Only for preparing generation *inputs* (reference videos/images); never run on
generated output. Faces are excluded (Haar cascade shipped with OpenCV) so
eyes, brows and lips are untouched.

Usage:
  python -I clean_marks.py <in.mp4|in.png> <out.mp4|out.png>
         [--dark 28] [--bright 40] [--kernel 17] [--debug <dir>]
Video output is silent H.264; re-mux audio separately if needed.
"""
import argparse
import os
import sys

import cv2
import numpy as np


def skin_mask(bgr):
    ycc = cv2.cvtColor(bgr, cv2.COLOR_BGR2YCrCb)
    m = cv2.inRange(ycc, (40, 138, 92), (255, 178, 128))
    # close holes left by ink / metal so marks fall inside the skin region
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (25, 25)))
    m = cv2.erode(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    return m


_cascades = [cv2.CascadeClassifier(os.path.join(cv2.data.haarcascades, n))
             for n in ("haarcascade_frontalface_default.xml", "haarcascade_frontalface_alt2.xml",
                       "haarcascade_profileface.xml")]
_last_face = {"boxes": [], "age": 0}


def face_mask(gray, carry=True):
    """Protect the whole head: face boxes from frontal + profile cascades,
    padded generously. In video, when no face is found (eyes shut, hands over
    the face, motion blur) the last boxes are reused for up to 45 frames."""
    m = np.zeros_like(gray)
    small = cv2.resize(gray, None, fx=0.5, fy=0.5)
    boxes = []
    for c in _cascades:
        for (x, y, w, h) in c.detectMultiScale(small, 1.1, 3, minSize=(50, 50)):
            boxes.append([int(v * 2) for v in (x, y, w, h)])
        flipped = cv2.flip(small, 1)
        if c is _cascades[2]:
            for (x, y, w, h) in c.detectMultiScale(flipped, 1.1, 3, minSize=(50, 50)):
                boxes.append([int((small.shape[1] - x - w) * 2), int(y * 2), int(w * 2), int(h * 2)])
    if boxes:
        _last_face["boxes"], _last_face["age"] = boxes, 0
    elif carry and _last_face["boxes"] and _last_face["age"] < 45:
        boxes = _last_face["boxes"]
        _last_face["age"] += 1
    for (x, y, w, h) in boxes:
        pad = int(0.2 * w)
        cv2.rectangle(m, (x - pad, y - pad), (x + w + pad, y + h + int(0.1 * h)), 255, -1)
    # face cascades miss eyes-shut / blurred / turned frames and sometimes fire on
    # the body; in a vertical talking-head frame the head always sits in the top
    # band, so that band is always protected as well
    m[: int(gray.shape[0] * 0.35), :] = 255
    return m


def hand_mask(bgr, skin, head=None):
    """Hands are located from long light nails: small bright, low-saturation
    blobs touching skin. The hand region is a disc around each nail."""
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    nails = ((hsv[..., 2] > 190) & (hsv[..., 1] < 60)).astype(np.uint8) * 255
    near_skin = cv2.dilate(skin, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (21, 21)))
    nails = cv2.bitwise_and(nails, near_skin)
    if head is not None:
        # eye whites and teeth look like nails; never seed a hand inside the head box
        nails = cv2.bitwise_and(nails, cv2.bitwise_not(head))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(nails)
    keep = np.zeros_like(nails)
    for i in range(1, n):
        if 40 <= stats[i, cv2.CC_STAT_AREA] <= 2500:
            keep[lab == i] = 255
    r = max(61, int(bgr.shape[1] * 0.18)) | 1
    return cv2.dilate(keep, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (r * 2 + 1, r * 2 + 1)))


OPTS = {"arms": False, "rings": False}


def ring_mask(bgr, skin):
    """Gold / metal rings: small saturated yellow-orange bright blobs sitting on skin."""
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    gold = ((hsv[..., 0] >= 8) & (hsv[..., 0] <= 32) & (hsv[..., 1] > 70) & (hsv[..., 2] > 110)).astype(np.uint8) * 255
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    shiny = (cv2.morphologyEx(gray, cv2.MORPH_TOPHAT, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))) > 25).astype(np.uint8) * 255
    near_skin = cv2.dilate(skin, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
    m = cv2.bitwise_and(cv2.bitwise_or(cv2.bitwise_and(gold, cv2.dilate(shiny, np.ones((9, 9), np.uint8))), shiny & gold), near_skin)
    n, lab, st, _ = cv2.connectedComponentsWithStats(cv2.dilate(m, np.ones((5, 5), np.uint8)))
    keep = np.zeros_like(m)
    for i in range(1, n):
        if 15 <= st[i, cv2.CC_STAT_AREA] <= 3000:
            keep[lab == i] = 255
    return cv2.dilate(keep, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11)))


def clean(bgr, dark, bright, kernel):
    out = bgr.copy()
    full_marks = np.zeros(bgr.shape[:2], np.uint8)
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    skin = skin_mask(bgr)
    fm = face_mask(gray)  # always run so the carried face box stays fresh
    hands = hand_mask(bgr, skin, fm)
    if OPTS["arms"]:
        # whole visible body skin below the head: forearm / wrist tattoos
        hands = cv2.bitwise_and(skin, cv2.bitwise_not(fm))
    if not hands.any():
        return out, full_marks
    x, y, w, h = cv2.boundingRect(hands)
    pad = kernel * 2
    x0, y0 = max(0, x - pad), max(0, y - pad)
    x1, y1 = min(bgr.shape[1], x + w + pad), min(bgr.shape[0], y + h + pad)
    g = gray[y0:y1, x0:x1]
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (kernel, kernel))
    marks = (cv2.morphologyEx(g, cv2.MORPH_BLACKHAT, k) > dark).astype(np.uint8) * 255
    if bright > 0:
        marks |= (cv2.morphologyEx(g, cv2.MORPH_TOPHAT, k) > bright).astype(np.uint8) * 255
    allowed = cv2.bitwise_and(skin[y0:y1, x0:x1], cv2.bitwise_not(fm[y0:y1, x0:x1]))
    allowed = cv2.bitwise_and(allowed, hands[y0:y1, x0:x1])
    marks = cv2.bitwise_and(marks, allowed)
    # keep compact blobs (tattoo outlines, dots); drop long thin lines (finger
    # creases, the gaps between fingers), which inpainting would smear
    n, lab, st, _ = cv2.connectedComponentsWithStats(cv2.dilate(marks, np.ones((5, 5), np.uint8)))
    keep = np.zeros_like(marks)
    for i in range(1, n):
        bw, bh_, area = st[i, cv2.CC_STAT_WIDTH], st[i, cv2.CC_STAT_HEIGHT], st[i, cv2.CC_STAT_AREA]
        compact = max(bw, bh_) <= 4 * max(1, min(bw, bh_)) and max(bw, bh_) <= kernel * 6
        script = OPTS["arms"] and max(bw, bh_) <= kernel * 10 and area >= 60
        if compact or script:
            keep[lab == i] = 255
    marks = cv2.bitwise_and(marks, keep)
    marks = cv2.dilate(marks, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    if OPTS["rings"]:
        marks |= cv2.bitwise_and(ring_mask(bgr, skin), cv2.bitwise_not(fm))[y0:y1, x0:x1]
    if marks.any():
        out[y0:y1, x0:x1] = cv2.inpaint(bgr[y0:y1, x0:x1], marks, 6, cv2.INPAINT_TELEA)
        full_marks[y0:y1, x0:x1] = marks
    return out, full_marks


def read_image(path):
    data = np.fromfile(path, dtype=np.uint8)
    return cv2.imdecode(data, cv2.IMREAD_COLOR)


def write_image(path, img):
    ok, buf = cv2.imencode(os.path.splitext(path)[1] or ".png", img)
    if not ok:
        raise RuntimeError("encode failed")
    buf.tofile(path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("dst")
    ap.add_argument("--dark", type=int, default=28)
    ap.add_argument("--bright", type=int, default=0)
    ap.add_argument("--kernel", type=int, default=17)
    ap.add_argument("--debug", default=None)
    ap.add_argument("--arms", action="store_true", help="also clean forearm/wrist skin, not only hands")
    ap.add_argument("--rings", action="store_true", help="also remove gold rings on fingers")
    a = ap.parse_args()
    OPTS["arms"], OPTS["rings"] = a.arms, a.rings

    if a.src.lower().endswith((".png", ".jpg", ".jpeg")):
        img = read_image(a.src)
        out, marks = clean(img, a.dark, a.bright, a.kernel)
        write_image(a.dst, out)
        if a.debug:
            os.makedirs(a.debug, exist_ok=True)
            write_image(os.path.join(a.debug, "mask.png"), marks)
        return 0

    cap = cv2.VideoCapture(a.src)
    if not cap.isOpened():
        print("cannot open " + a.src, file=sys.stderr)
        return 2
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    tmp = a.dst + ".tmp.avi"
    vw = cv2.VideoWriter(tmp, cv2.VideoWriter_fourcc(*"MJPG"), fps, (w, h))
    n = 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        out, marks = clean(frame, a.dark, a.bright, a.kernel)
        vw.write(out)
        if a.debug and n % 8 == 0:
            os.makedirs(a.debug, exist_ok=True)
            write_image(os.path.join(a.debug, "mask-%04d.png" % n), marks)
        n += 1
    cap.release()
    vw.release()
    print("frames %d" % n)
    print("tmp " + tmp)
    return 0


if __name__ == "__main__":
    sys.exit(main())
