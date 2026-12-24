# blurface.py <入.mp4> <出.mp4> <位置.json>：按手工标的椭圆把脸糊掉，只作生成输入，声音原样保留
# 可选第 4 个参数 嘴.json（同格式）：这块椭圆留清楚，保口型
# 位置.json：[[秒, cx, cy, rx, ry], ...]，坐标按 270x480 画面
import sys, json, subprocess, os, cv2, numpy as np
src, dst, pos = sys.argv[1:4]
K = np.array(json.load(open(pos, encoding='utf8')), float)
H = np.array(json.load(open(sys.argv[4], encoding='utf8')), float) if len(sys.argv) > 4 else None
cap = cv2.VideoCapture(src); fps = cap.get(5); w, h = int(cap.get(3)), int(cap.get(4)); s = w / 270
p = subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s',f'{w}x{h}','-r',str(fps),'-i','-','-i',src,'-map','0:v','-map','1:a?','-c:v','libx264','-crf','15','-pix_fmt','yuv420p','-c:a','copy','-r',str(min(30, fps)),dst], stdin=subprocess.PIPE)
n = 0
while True:
    ok, f = cap.read()
    if not ok: break
    t = n / fps; cx, cy, rx, ry = [np.interp(t, K[:, 0], K[:, i]) * s for i in (1, 2, 3, 4)]
    m = np.zeros((h // 4, w // 4), np.float32)
    cv2.ellipse(m, (int(cx / 4), int(cy / 4)), (int(rx / 4), int(ry / 4)), 0, 0, 360, 1, -1)
    m = cv2.resize(cv2.GaussianBlur(m, (0, 0), max(.8, min(5, rx / 4 * .18))), (w, h))[..., None]
    if H is not None:
        a, b, c, d = [np.interp(t, H[:, 0], H[:, i]) * s / 4 for i in (1, 2, 3, 4)]
        q = np.zeros((h // 4, w // 4), np.float32); cv2.ellipse(q, (int(a), int(b)), (int(c), int(d)), 0, 0, 360, 1, -1)
        m = m * (1 - cv2.resize(cv2.GaussianBlur(q, (0, 0), max(.8, min(3, c * .18))), (w, h))[..., None])
    sm = cv2.GaussianBlur(cv2.resize(f, (w // 8, h // 8), interpolation=cv2.INTER_AREA), (0, 0), 7)
    f = (f * (1 - m) + cv2.resize(sm, (w, h)) * m).astype(np.uint8)
    p.stdin.write(f.tobytes()); n += 1
p.stdin.close(); p.wait(); print('frames', n, 'fps', fps)
