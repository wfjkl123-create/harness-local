#!/usr/bin/env python3
"""Per-frame head+hair mask with SegFormer-B2 human parsing (offline ONNX).

Windows ARM64: runs in tools/depth-onnx/.venv (numpy, onnxruntime, pillow);
ffmpeg reads/writes video.  No network.

Modes
  mask   : write a grey mask video (white = original person's hair/face/hat/sunglasses).
  depth  : --apply-to <depth.mp4> -> replace the masked region of the depth video with a
           heavily low-passed fill (normalised convolution), so head position and coarse
           turn stay but face geometry and hair strands/outline detail are gone.
  colour : --apply-to <video.mp4> -> fill masked region with flat neutral grey.

Mask = classes {Hat, Hair, Sunglasses, Face} (+ optional --neck pixels above shoulders are
not separate in this model), dilated by --grow px, unioned with the previous and next
frame (temporal hold) so a one-frame miss never exposes the head.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageFilter

HEAD_CLASSES = (1, 2, 3, 11)  # Hat, Hair, Sunglasses, Face (Face cut at the chin, see head_from_labels)
MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)


def sha256(p: Path) -> str:
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()


def probe(p: Path) -> tuple[int, int, str, int]:
    out = subprocess.check_output(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-count_frames',
                                   '-show_entries', 'stream=width,height,r_frame_rate,nb_read_frames',
                                   '-of', 'json', str(p)])
    s = json.loads(out)['streams'][0]
    return int(s['width']), int(s['height']), s['r_frame_rate'], int(s['nb_read_frames'])


def read_frames(p: Path, w: int, h: int, fmt: str = 'rgb24'):
    ch = 3 if fmt == 'rgb24' else 1
    proc = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', str(p), '-f', 'rawvideo', '-pix_fmt', fmt, '-'],
                            stdout=subprocess.PIPE)
    n = w * h * ch
    while True:
        buf = proc.stdout.read(n)
        if len(buf) < n:
            break
        a = np.frombuffer(buf, np.uint8)
        yield a.reshape(h, w, ch) if ch == 3 else a.reshape(h, w)
    proc.wait()


class _RawThenEncode:
    # 2026-11-27: on Windows, piping frames straight into ffmpeg from this script produced
    # mp4s that only decode ~30-40% of frames (rc=0, no error). Same frames written to a raw
    # file first and encoded from that file decode fully, so buffer to disk, then encode.
    def __init__(self, p: Path, w: int, h: int, fps: str, fmt: str):
        self.p, self.raw = p, p.with_name(p.name + '.raw')
        self.args = ['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', fmt, '-s', f'{w}x{h}',
                     '-r', fps, '-i', str(self.raw), '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p',
                     '-movflags', '+faststart', str(p)]
        self.stdin = open(self.raw, 'wb')

    def wait(self) -> int:
        if not self.stdin.closed:
            self.stdin.close()
        try:
            return subprocess.run(self.args, stdin=subprocess.DEVNULL).returncode
        finally:
            self.raw.unlink(missing_ok=True)


def writer(p: Path, w: int, h: int, fps: str, fmt: str):
    return _RawThenEncode(p, w, h, fps, fmt)


def segment(sess, rgb: np.ndarray, in_w: int, in_h: int) -> np.ndarray:
    h, w = rgb.shape[:2]
    x = np.asarray(Image.fromarray(rgb).resize((in_w, in_h), Image.BILINEAR), np.float32) / 255.0
    x = ((x - MEAN) / STD).transpose(2, 0, 1)[None]
    logits = sess.run(None, {'pixel_values': x})[0][0]  # C,h/4,w/4
    return logits.argmax(0).astype(np.uint8)  # low-res label map


def head_from_labels(lab: np.ndarray) -> np.ndarray:
    """Hair/Hat/Sunglasses everywhere + Face class only down to the chin.

    This model labels neck, chest and belly skin as 'Face' too (checked 2026-11-27 on a
    bra try-on video), so Face pixels are kept only above the neck: walking down from the
    top of the face blob, the cut is the first row after the widest face row where the
    first row below the widest face row where the (3-row smoothed) Face width stops shrinking
    (the neck), plus a small margin.
    """
    other = np.isin(lab, (1, 2, 3))
    face = lab == 11
    rows = face.sum(1)
    ys = np.nonzero(rows)[0]
    if len(ys) == 0:
        return other
    y0 = ys[0]
    hair_rows = np.nonzero((lab == 2).any(1))[0]
    if len(hair_rows) and y0 - hair_rows[0] > 0.15 * lab.shape[0]:
        # back view: no face visible; the 'Face' blob far below the hair top is back/shoulder skin
        # (2026-11-27: gap >= 57 rows of 200 in back-view frames, <= 10 in front views)
        return other
    # only consider the face blob's own extent: the first run of rows with face pixels
    wtop = max(rows[y0:y0 + max(8, lab.shape[0] // 6)].max(), 1)
    sm = np.convolve(rows.astype(np.float32), np.ones(3) / 3, mode='same')
    end = min(lab.shape[0], int(y0 + 1.6 * wtop))    # cheeks lie within ~1.6 face-widths of the face top (2.5 reached the chest)
    ymax = y0 + int(np.argmax(sm[y0:end]))          # widest face row (cheeks / jaw)
    wmax = max(int(rows[ymax]), 1)
    hi = min(lab.shape[0], ymax + wmax + 1)          # neck lies within ~one face-width below the cheeks
    seg = sm[ymax:hi]
    y = ymax + int(np.nonzero(seg <= seg.min() + 1.0)[0][0])   # first row that is (nearly) the narrowest = neck
    cut = min(lab.shape[0], y + max(5, lab.shape[0] // 40))     # neck + margin (~50 px at 1920 high): chin must never show
    f = face.copy()
    f[cut:] = False
    return other | f


# classes that are never covered: clothes, arms, legs, bag + Face-class skin below the chin
PROTECT_CLASSES = (4, 5, 6, 7, 8, 12, 13, 14, 15, 16)


def _components(m: np.ndarray):
    """4-connected components of a small bool mask -> int label image (0 = background)."""
    h, w = m.shape
    lab = np.zeros((h, w), np.int32)
    k = 0
    for y0, x0 in zip(*np.nonzero(m)):
        if lab[y0, x0]:
            continue
        k += 1
        stack = [(y0, x0)]
        lab[y0, x0] = k
        while stack:
            y, x = stack.pop()
            for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= yy < h and 0 <= xx < w and m[yy, xx] and not lab[yy, xx]:
                    lab[yy, xx] = k
                    stack.append((yy, xx))
    return lab, k


def head_and_protect(lab: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """(head mask, protect mask) at label resolution.

    head    = Hair/Hat/Sunglasses + Face down to the chin, keeping ONLY the connected blob(s)
              that belong to the head (2026-11-27: stray 'hair' patches on bra cups and chest
              skin were being covered).  The head blob is the component containing the
              above-chin face pixels; with no face (back view) it is the component that
              reaches highest, plus any component at least half its size.
    protect = clothes/arms/legs/bag classes + Face-class skin below the chin; these pixels are
              never covered, even after dilation.
    """
    head = head_from_labels(lab)
    face_hi = head & (lab == 11)
    below_chin_skin = (lab == 11) & ~head
    protect = np.isin(lab, PROTECT_CLASSES) | below_chin_skin
    comp, k = _components(head)
    if k == 0:
        return head, protect
    if face_hi.any():
        keep = set(np.unique(comp[face_hi]).tolist()) - {0}
    else:
        sizes = np.bincount(comp.ravel())[1:]
        tops = [np.nonzero((comp == i + 1).any(1))[0][0] for i in range(k)]
        top_id = int(np.argmin(tops)) + 1
        keep = {top_id} | {i + 1 for i in range(k) if sizes[i] >= 0.5 * sizes[top_id - 1]}
    return np.isin(comp, list(keep)), protect


def full_res(m: np.ndarray, w: int, h: int) -> np.ndarray:
    if m.shape == (h, w):
        return m
    return np.asarray(Image.fromarray(m.astype(np.uint8) * 255).resize((w, h), Image.BILINEAR)) > 127


def grow(mask: np.ndarray, px: int) -> np.ndarray:
    if px <= 0:
        return mask
    im = Image.fromarray(mask.astype(np.uint8) * 255)
    # MaxFilter size must be odd; apply in steps to keep it fast on large radii
    step = 9
    left = px
    while left > 0:
        k = min(step, 2 * left + 1)
        k = k if k % 2 else k + 1
        im = im.filter(ImageFilter.MaxFilter(k))
        left -= k // 2
    return np.asarray(im) > 127


def box_blur(a: np.ndarray, r: int) -> np.ndarray:
    # separable box blur via cumulative sums, applied 3x ~ gaussian
    for _ in range(3):
        for ax in (0, 1):
            c = np.cumsum(np.pad(a, [(r + 1, r) if i == ax else (0, 0) for i in range(2)], mode='edge'), axis=ax)
            if ax == 0:
                a = (c[2 * r + 1:] - c[:-2 * r - 1]) / (2 * r + 1)
            else:
                a = (c[:, 2 * r + 1:] - c[:, :-2 * r - 1]) / (2 * r + 1)
    return a


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('--input', required=True, help='original colour video (segmentation source)')
    ap.add_argument('--model', required=True)
    ap.add_argument('--output', required=True)
    ap.add_argument('--metadata', required=True)
    ap.add_argument('--mode', choices=['mask', 'depth', 'colour'], default='mask')
    ap.add_argument('--apply-to', help='video to modify (depth or colour mode); same size/frame count as input')
    ap.add_argument('--grow', type=int, default=18, help='dilate mask by N px (input resolution)')
    ap.add_argument('--blur-radius', type=int, default=60, help='depth mode: low-pass radius px')
    ap.add_argument('--feather', type=int, default=6)
    ap.add_argument('--seg-width', type=int, default=576)
    ap.add_argument('--mask-video', help='reuse a mask video written by --mode mask (skips segmentation)')
    ap.add_argument('--stride', type=int, default=1, help='segment every Nth frame; frames between take the union of the two nearest segmented frames')
    ap.add_argument('--cache', help='directory for per-frame low-res masks; reruns resume from it')
    ap.add_argument('--dump-masks', help='directory to save every mask as PNG for checking')
    a = ap.parse_args()

    inp, out = Path(a.input), Path(a.output)
    if out.exists():
        raise SystemExit(f'refusing to overwrite {out}')
    w, h, fps, n = probe(inp)
    in_w = a.seg_width // 32 * 32
    in_h = int(round(h * in_w / w / 32)) * 32
    sess = ort.InferenceSession(a.model, providers=['CPUExecutionProvider'])

    if a.mask_video:
        held = None
        masks = None
        raw_cover = []
    else:
        cache = Path(a.cache) if a.cache else None
        if cache:
            cache.mkdir(parents=True, exist_ok=True)
        masks, protects = [], []
        for i, rgb in enumerate(read_frames(inp, w, h)):
            if i % a.stride and i != n - 1:
                masks.append(None)
                protects.append(None)
                continue
            cf = cache / f'{i:05d}.lab.npy' if cache else None
            if cf and cf.exists():
                lab = np.load(cf)
            else:
                lab = segment(sess, rgb, in_w, in_h)
                if cf:
                    np.save(cf, lab)
            m, pr = head_and_protect(lab)
            masks.append(m)
            protects.append(pr)
            if i % 50 == 0:
                print(f'[seg] {i}/{n}', flush=True)
        if len(masks) != n:
            raise SystemExit(f'decoded {len(masks)} of {n} frames')
        done = [i for i, m in enumerate(masks) if m is not None]
        # skipped frames whose two segmented neighbours disagree (hard cuts, fast moves) are
        # segmented too: the union of neighbours missed the head on a cut frame (2026-11-27)
        def iou(x, y):
            u = (x | y).sum()
            return (x & y).sum() / u if u else 1.0
        redo = []
        for i, m in enumerate(masks):
            if m is None:
                prev = max(j for j in done if j < i)
                nxt = min(j for j in done if j > i)
                if iou(masks[prev], masks[nxt]) < 0.6:
                    redo.append(i)
        if redo:
            want = set(redo)
            for i, rgb in enumerate(read_frames(inp, w, h)):
                if i not in want:
                    continue
                cf = cache / f'{i:05d}.lab.npy' if cache else None
                if cf and cf.exists():
                    lab = np.load(cf)
                else:
                    lab = segment(sess, rgb, in_w, in_h)
                    if cf:
                        np.save(cf, lab)
                masks[i], protects[i] = head_and_protect(lab)
            print(f'[seg] extra frames segmented (neighbours disagree): {redo}', flush=True)
        done = [i for i, m in enumerate(masks) if m is not None]
        for i, m in enumerate(masks):
            if m is None:
                prev = max(j for j in done if j < i)
                nxt = min(j for j in done if j > i)
                masks[i] = masks[prev] | masks[nxt]
                protects[i] = protects[prev] | protects[nxt]
        raw_cover = [float(m.mean()) for m in masks]
    def held_iter():
        if masks is None:
            k = 0
            for m in read_frames(Path(a.mask_video), w, h, 'gray'):
                k += 1
                yield m > 127
            if k != n:
                raise SystemExit('mask video frame count mismatch')
            return
        for i, m in enumerate(masks):
            u = m.copy()
            if i > 0:
                u |= masks[i - 1]
            if i + 1 < len(masks):
                u |= masks[i + 1]
            yield grow(full_res(u, w, h), a.grow) & ~full_res(protects[i], w, h)
    empty = [i for i, c in enumerate(raw_cover) if c < 0.002]

    if a.dump_masks:
        d = Path(a.dump_masks)
        d.mkdir(parents=True, exist_ok=True)
        for i, m in enumerate(held_iter()):
            if i % 8 == 0:
                Image.fromarray(m.astype(np.uint8) * 255).resize((w // 4, h // 4)).save(d / f'm{i:04d}.png')

    if a.mode == 'mask':
        enc = writer(out, w, h, fps, 'gray')
        for m in held_iter():
            enc.stdin.write((m.astype(np.uint8) * 255).tobytes())
    else:
        tgt = Path(a.apply_to)
        tw, th, _, tn = probe(tgt)
        if (tw, th) != (w, h) or tn != n:
            raise SystemExit(f'apply-to mismatch {tw}x{th}/{tn} vs {w}x{h}/{n}')
        if a.mode == 'depth':
            enc = writer(out, w, h, fps, 'gray')
            for m, d in zip(held_iter(), read_frames(tgt, w, h, 'gray')):
                df = d.astype(np.float32)
                soft = np.asarray(Image.fromarray(m.astype(np.uint8) * 255).filter(
                    ImageFilter.GaussianBlur(a.feather)), np.float32) / 255.0
                # normalised convolution of the depth INSIDE the mask only: low-frequency head blob
                r = a.blur_radius
                num = box_blur(df * m, r)
                den = box_blur(m.astype(np.float32), r)
                fill = np.where(den > 1e-3, num / np.maximum(den, 1e-3), df)
                o = df * (1 - soft) + fill * soft
                enc.stdin.write(np.clip(o, 0, 255).astype(np.uint8).tobytes())
        else:
            enc = writer(out, w, h, fps, 'rgb24')
            grey = np.array([128, 128, 128], np.float32)
            for m, f in zip(held_iter(), read_frames(tgt, w, h)):
                soft = np.asarray(Image.fromarray(m.astype(np.uint8) * 255).filter(
                    ImageFilter.GaussianBlur(a.feather)), np.float32)[..., None] / 255.0
                o = f.astype(np.float32) * (1 - soft) + grey * soft
                enc.stdin.write(np.clip(o, 0, 255).astype(np.uint8).tobytes())
    enc.stdin.close()
    if enc.wait() != 0:
        raise RuntimeError('ffmpeg encode failed')

    meta = {
        'input': str(inp), 'inputSha256': sha256(inp), 'applyTo': a.apply_to,
        'applyToSha256': sha256(Path(a.apply_to)) if a.apply_to else None,
        'maskVideo': a.mask_video, 'model': a.model, 'modelSha256': sha256(Path(a.model)), 'modelName': 'Xenova/segformer_b2_clothes',
        'classes': {'1': 'Hat', '2': 'Hair', '3': 'Sunglasses', '11': 'Face'},
        'mode': a.mode, 'grow': a.grow, 'blurRadius': a.blur_radius, 'feather': a.feather,
        'segInput': [in_w, in_h], 'stride': a.stride, 'frames': n, 'fps': fps,
        'rawCoverMin': min(raw_cover) if raw_cover else None, 'rawCoverMax': max(raw_cover) if raw_cover else None,
        'framesWithNoHeadDetected': empty,
        'output': str(out), 'outputSha256': sha256(out),
    }
    Path(a.metadata).write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({k: meta[k] for k in ('frames', 'rawCoverMin', 'rawCoverMax', 'framesWithNoHeadDetected')}))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
