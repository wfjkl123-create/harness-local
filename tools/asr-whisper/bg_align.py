"""背景对齐测量（生产经验第 36 条）：量每张图的背景相对底图的缩放和位移。

用法：python -I bg_align.py <底图> <图1> [<图2> ...] [--mask-center 0.5]
- 只用画面左右两侧和顶部的特征点（中间 mask-center 宽度的竖条当作人物区域遮掉），
  ORB 特征点匹配 + RANSAC 求相似变换（缩放、旋转、平移）。
- 输出每张：scale（1.00 = 同大小）、dx/dy（占画宽/画高的百分比）、内点数；
  超过阈值（缩放差 >2%、位移 >1.5% 画宽）标 FAIL。
"""
import sys
import cv2
import numpy as np

def load(p, w=720):
    im = cv2.imdecode(np.fromfile(p, dtype=np.uint8), cv2.IMREAD_GRAYSCALE)
    h = int(im.shape[0] * w / im.shape[1])
    return cv2.resize(im, (w, h))

def mask(im, center):
    m = np.full(im.shape, 255, np.uint8)
    h, w = im.shape
    x0, x1 = int(w * (0.5 - center / 2)), int(w * (0.5 + center / 2))
    m[int(h * 0.12):, x0:x1] = 0  # 人物竖条（顶部 12% 保留：多为天花板/墙顶）
    return m

def measure(base, other, center):
    orb = cv2.ORB_create(4000)
    k1, d1 = orb.detectAndCompute(base, mask(base, center))
    k2, d2 = orb.detectAndCompute(other, mask(other, center))
    if d1 is None or d2 is None:
        return None
    bf = cv2.BFMatcher(cv2.NORM_HAMMING)
    ms = [m for m, n in (p for p in bf.knnMatch(d2, d1, k=2) if len(p) == 2) if m.distance < 0.75 * n.distance]
    if len(ms) < 12:
        return None
    src = np.float32([k2[m.queryIdx].pt for m in ms])
    dst = np.float32([k1[m.trainIdx].pt for m in ms])
    M, inl = cv2.estimateAffinePartial2D(src, dst, method=cv2.RANSAC, ransacReprojThreshold=4)
    if M is None:
        return None
    s = float(np.sqrt(M[0, 0] ** 2 + M[1, 0] ** 2))
    h, w = base.shape
    # 画面中心经变换后的位移
    cx, cy = w / 2, h / 2
    nx, ny = M @ np.array([cx, cy, 1.0])
    return s, (nx - cx) / w * 100, (ny - cy) / h * 100, int(inl.sum())

def main():
    args = [a for a in sys.argv[1:]]
    center = 0.5
    if '--mask-center' in args:
        i = args.index('--mask-center'); center = float(args[i + 1]); del args[i:i + 2]
    base = load(args[0])
    for p in args[1:]:
        r = measure(base, load(p), center)
        if r is None:
            print(f"{p}\tNO_MATCH"); continue
        s, dx, dy, n = r
        bad = abs(s - 1) > 0.02 or abs(dx) > 1.5
        print(f"{p}\tscale={s:.3f}\tdx={dx:+.1f}%\tdy={dy:+.1f}%\tinliers={n}\t{'FAIL' if bad else 'ok'}")

if __name__ == '__main__':
    main()
