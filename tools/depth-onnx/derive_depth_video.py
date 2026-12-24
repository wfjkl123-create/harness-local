#!/usr/bin/env python3
"""Convert one local video into a monocular relative-depth video (near white, far black).

Windows ARM64 helper: ffmpeg decodes/encodes, onnxruntime runs Depth Anything V2 Small
(local ONNX file only, no network), Pillow resizes. Input is read-only; existing outputs
are refused. One global P1-P99 range is locked over all frames (pass 1), then every frame
is mapped with that same range (pass 2). No history blending is applied (current-frame
weight 1.0), which satisfies the contract limit of <=0.25 history weight and cannot
produce ghosting; flicker is checked afterwards.

Usage:
  python derive_depth_video.py --input IN.mp4 --model models/depth-anything-v2-small/model.onnx \
      --output OUT.mp4 --metadata OUT.json
"""
from __future__ import annotations
# 2026-12-22 用户放开本地深度：“深度视频可以走本地，但是不要把我的cpu吃满”。限 3 线程、最低优先级，一次跑一段。
import argparse
import hashlib
import json
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image

MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open('rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def probe(path: Path) -> dict:
    out = subprocess.run(
        ['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-count_frames',
         '-show_entries', 'stream=width,height,r_frame_rate,avg_frame_rate,nb_read_frames,codec_name',
         '-show_entries', 'format=duration', '-of', 'json', str(path)],
        check=True, capture_output=True, text=True).stdout
    data = json.loads(out)
    s = data['streams'][0]
    audio = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index',
                            '-of', 'csv=p=0', str(path)], check=True, capture_output=True, text=True).stdout.strip()
    return {'width': int(s['width']), 'height': int(s['height']), 'avgFrameRate': s['avg_frame_rate'],
            'rFrameRate': s['r_frame_rate'], 'frames': int(s['nb_read_frames']), 'codec': s['codec_name'],
            'duration': float(data['format']['duration']), 'hasAudio': bool(audio)}


def model_size(w: int, h: int, target: int = 518, multiple: int = 14) -> tuple[int, int]:
    sh, sw = target / h, target / w
    scale = sw if abs(1 - sw) < abs(1 - sh) else sh
    nh = int(round(h * scale / multiple) * multiple)
    nw = int(round(w * scale / multiple) * multiple)
    return nw, nh


def frames(path: Path, w: int, h: int):
    proc = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', str(path), '-f', 'rawvideo', '-pix_fmt', 'rgb24',
                             '-fps_mode', 'passthrough', '-'], stdout=subprocess.PIPE)
    size = w * h * 3
    while True:
        buf = proc.stdout.read(size)
        if len(buf) < size:
            break
        yield np.frombuffer(buf, dtype=np.uint8).reshape(h, w, 3)
    proc.wait()
    if proc.returncode != 0:
        raise RuntimeError('ffmpeg decode failed')


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('--input', required=True)
    ap.add_argument('--model', required=True)
    ap.add_argument('--output', required=True)
    ap.add_argument('--metadata', required=True)
    ap.add_argument('--low', type=float, default=1.0)
    ap.add_argument('--high', type=float, default=99.0)
    ap.add_argument('--threads', type=int, default=0, help='CPU threads for inference (0 = onnxruntime default)')
    a = ap.parse_args()
    a.threads = min(a.threads or 3, 3)
    if sys.platform == 'win32':  # 最低优先级并限 3 个核，ffmpeg 子进程继承
        import ctypes
        k = ctypes.windll.kernel32
        k.GetCurrentProcess.restype = ctypes.c_void_p
        k.SetPriorityClass.argtypes = [ctypes.c_void_p, ctypes.c_uint32]
        k.SetProcessAffinityMask.argtypes = [ctypes.c_void_p, ctypes.c_size_t]
        k.SetPriorityClass(k.GetCurrentProcess(), 0x40)
        k.SetProcessAffinityMask(k.GetCurrentProcess(), 0b111)
    src, model, out, meta = Path(a.input), Path(a.model), Path(a.output), Path(a.metadata)
    for p in (out, meta):
        if p.exists():
            raise SystemExit(f'refusing to overwrite existing output: {p}')
    started = time.time()
    src_sha, model_sha = sha256(src), sha256(model)
    info = probe(src)
    w, h = info['width'], info['height']
    mw, mh = model_size(w, h)
    so = ort.SessionOptions()
    if a.threads > 0:
        so.intra_op_num_threads = a.threads
        so.inter_op_num_threads = 1
    sess = ort.InferenceSession(str(model), sess_options=so, providers=['CPUExecutionProvider'])
    in_name = sess.get_inputs()[0].name

    depths = []
    for rgb in frames(src, w, h):
        img = Image.fromarray(rgb).resize((mw, mh), Image.BICUBIC)
        x = (np.asarray(img, dtype=np.float32) / 255.0 - MEAN) / STD
        x = x.transpose(2, 0, 1)[None]
        d = sess.run(None, {in_name: x})[0][0]
        depths.append(d.astype(np.float16))
        if len(depths) % 25 == 0:
            print(f'[depth] pass1 {len(depths)}/{info["frames"]}', file=sys.stderr, flush=True)
    if len(depths) != info['frames']:
        raise RuntimeError(f'frame count mismatch: decoded {len(depths)} vs probed {info["frames"]}')

    stack = np.stack(depths)
    del depths
    lo, hi = np.percentile(stack[::3, ::4, ::4].astype(np.float32), [a.low, a.high])  # subsample: bounded memory
    if not hi > lo:
        raise RuntimeError('degenerate depth range')

    enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', f'{w}x{h}',
                            '-r', info['avgFrameRate'], '-i', '-', '-an', '-c:v', 'libx264', '-crf', '14',
                            '-preset', 'slow', '-pix_fmt', 'yuv420p', str(out)], stdin=subprocess.PIPE)
    means = []
    for d in stack:
        # inverse depth: larger = nearer -> white
        g = np.clip((d - lo) / (hi - lo), 0.0, 1.0)
        img = Image.fromarray((g * 255.0 + 0.5).astype(np.uint8)).resize((w, h), Image.BICUBIC)
        arr = np.asarray(img)
        means.append(float(arr.mean()))
        enc.stdin.write(arr.tobytes())
    enc.stdin.close()
    enc.wait()
    if enc.returncode != 0:
        raise RuntimeError('ffmpeg encode failed')

    out_info = probe(out)
    jumps = np.abs(np.diff(np.array(means)))
    result = {
        'input': str(src), 'inputSha256': src_sha, 'inputShaAfter': sha256(src), 'inputProbe': info,
        'model': str(model), 'modelSha256': model_sha, 'modelName': 'onnx-community/depth-anything-v2-small',
        'modelOutput': 'inverse_depth (larger = nearer = white)', 'modelInputSize': [mw, mh],
        'globalRange': {'lowPercentile': a.low, 'highPercentile': a.high, 'low': float(lo), 'high': float(hi)},
        'temporal': {'currentWeight': 1.0, 'historyWeight': 0.0, 'note': 'no history blending; per-frame mean jump stats below'},
        'meanLuma': {'min': min(means), 'max': max(means), 'maxFrameJump': float(jumps.max()), 'p95FrameJump': float(np.percentile(jumps, 95))},
        'output': str(out), 'outputSha256': sha256(out), 'outputProbe': out_info,
        'elapsedSec': round(time.time() - started, 1),
        'versions': {'numpy': np.__version__, 'onnxruntime': ort.__version__, 'pillow': Image.__version__},
    }
    checks = {
        'inputUnchanged': result['inputSha256'] == result['inputShaAfter'],
        'h264': out_info['codec'] == 'h264', 'noAudio': not out_info['hasAudio'],
        'sameSize': (out_info['width'], out_info['height']) == (w, h),
        'sameFrames': out_info['frames'] == info['frames'],
        'shortSideAtLeast720': min(out_info['width'], out_info['height']) >= 720,
        'atMost15s': out_info['duration'] <= 15.0,
    }
    result['checks'] = checks
    meta.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({'checks': checks, 'meanLuma': result['meanLuma'], 'elapsedSec': result['elapsedSec']}, ensure_ascii=False))
    return 0 if all(checks.values()) else 1


if __name__ == '__main__':
    raise SystemExit(main())
