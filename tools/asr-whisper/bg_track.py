"""背景跟踪（生产经验第 36 条，film shots / film bg 调用）：量背景的缩放和位移，输出 JSON。

两种用法（都只读本地文件、不联网、不下载模型）：
  python -I bg_track.py track <视频> --start <秒> --end <秒> --step 0.25 --cuts "1.38,6.71" [--mask-center 0.5]
      每 step 秒取一帧，量这帧背景相对“所在镜头第一帧”的缩放、位移；
      每个切点量切点前一帧 → 后一帧的背景变化（判断是不是同一机位）。
  python -I bg_track.py compare <底图> <图1> [<图2> ...] [--mask-center 0.5]
      量每张图背景相对底图的缩放、位移。图可以写成 “视频路径@秒数” 取视频里那一刻的帧。

遮人物：画面中间 mask-center 宽度的竖条（顶部 12% 保留）当作人物区域，不取特征点。
ORB 特征点 + RANSAC 相似变换；scale=1 同大小，dx/dy 是画面中心的位移，占画宽/画高的百分比。
配不上（特征点太少）时该项为 null，由调用方判“量不出来”。
"""
import json
import sys

import cv2
import numpy as np

WIDTH = 720


def resize(im):
    h = int(im.shape[0] * WIDTH / im.shape[1])
    return cv2.resize(im, (WIDTH, h))


def load_image(spec):
    if '@' in spec and not spec.lower().endswith(('.png', '.jpg', '.jpeg', '.webp')):
        path, t = spec.rsplit('@', 1)
        return frame_at(open_video(path), float(t))
    data = np.fromfile(spec, dtype=np.uint8)
    im = cv2.imdecode(data, cv2.IMREAD_GRAYSCALE)
    if im is None:
        raise SystemExit(f'cannot read image {spec}')
    return resize(im)


def open_video(path):
    cap = cv2.VideoCapture(path)
    if not cap.isOpened():
        raise SystemExit(f'cannot open video {path}')
    return cap


def frame_at(cap, t):
    cap.set(cv2.CAP_PROP_POS_MSEC, max(0.0, t) * 1000.0)
    ok, frame = cap.read()
    if not ok:
        return None
    return resize(cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY))


def mask(im, center):
    m = np.full(im.shape, 255, np.uint8)
    h, w = im.shape
    x0, x1 = int(w * (0.5 - center / 2)), int(w * (0.5 + center / 2))
    m[int(h * 0.12):, x0:x1] = 0
    return m


ORB = None


def features(im, center):
    global ORB
    if ORB is None:
        ORB = cv2.ORB_create(4000)
    return ORB.detectAndCompute(im, mask(im, center))


def measure(base_feat, other_feat, shape):
    k1, d1 = base_feat
    k2, d2 = other_feat
    if d1 is None or d2 is None or len(k1) < 12 or len(k2) < 12:
        return None
    bf = cv2.BFMatcher(cv2.NORM_HAMMING)
    pairs = [p for p in bf.knnMatch(d2, d1, k=2) if len(p) == 2]
    good = [m for m, n in pairs if m.distance < 0.75 * n.distance]
    if len(good) < 12:
        return None
    src = np.float32([k2[m.queryIdx].pt for m in good])
    dst = np.float32([k1[m.trainIdx].pt for m in good])
    M, inl = cv2.estimateAffinePartial2D(src, dst, method=cv2.RANSAC, ransacReprojThreshold=4)
    if M is None or inl is None or int(inl.sum()) < 12:
        return None
    s = float(np.sqrt(M[0, 0] ** 2 + M[1, 0] ** 2))
    h, w = shape
    nx, ny = M @ np.array([w / 2, h / 2, 1.0])
    return {'scale': round(s, 4), 'dx': round(float((nx - w / 2) / w * 100), 2),
            'dy': round(float((ny - h / 2) / h * 100), 2), 'inliers': int(inl.sum())}


def take(args, name, default=None):
    if name in args:
        i = args.index(name)
        value = args[i + 1]
        del args[i:i + 2]
        return value
    return default


def track(args):
    center = float(take(args, '--mask-center', '0.5'))
    start = float(take(args, '--start', '0'))
    end = take(args, '--end')
    step = float(take(args, '--step', '0.25'))
    cuts_raw = take(args, '--cuts', '')
    cuts = sorted(float(c) for c in cuts_raw.split(',') if c.strip())
    path = args[0]
    cap = open_video(path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    duration = (cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0) / fps
    end = float(end) if end is not None else duration
    bounds = [start] + [c for c in cuts if start < c < end] + [end]
    samples = []
    for a, b in zip(bounds, bounds[1:]):
        first = frame_at(cap, a + 0.05)
        if first is None:
            continue
        base = features(first, center)
        t = a + 0.05
        while t < b - 0.05:
            im = frame_at(cap, t)
            if im is not None:
                r = measure(base, features(im, center), im.shape)
                samples.append({'t': round(t, 3), 'shotStart': round(a, 3), **(r or {'scale': None})})
            t += step
    cut_pairs = []
    for c in cuts:
        if not (start < c < end):
            continue
        before, after = frame_at(cap, c - 0.1), frame_at(cap, c + 0.1)
        r = measure(features(before, center), features(after, center), before.shape) if before is not None and after is not None else None
        cut_pairs.append({'t': round(c, 3), **(r or {'scale': None})})
    print(json.dumps({'kind': 'bg_track_v1', 'path': path, 'start': start, 'end': round(end, 3),
                      'duration': round(duration, 3), 'step': step, 'samples': samples, 'cutPairs': cut_pairs}))


def compare(args):
    center = float(take(args, '--mask-center', '0.5'))
    base_im = load_image(args[0])
    base = features(base_im, center)
    rows = []
    for spec in args[1:]:
        im = load_image(spec)
        r = measure(base, features(im, center), base_im.shape) if im is not None else None
        rows.append({'item': spec, **(r or {'scale': None})})
    print(json.dumps({'kind': 'bg_compare_v1', 'base': args[0], 'rows': rows}))


def main():
    args = sys.argv[1:]
    if not args or args[0] not in ('track', 'compare'):
        raise SystemExit(__doc__)
    mode, rest = args[0], args[1:]
    (track if mode == 'track' else compare)(rest)


if __name__ == '__main__':
    main()
