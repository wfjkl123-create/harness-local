"""台词语气节奏拉片：从视频或音频里量出每句台词的语速、停顿、句尾走向和重读候选。

用法：
  python3 tools/prosody-pull/prosody_pull.py --input 片.mp4 --out 新的空目录 [--lines 台词.txt]

只在本地运行：ffmpeg 抽音频，mlx-whisper 用本机缓存模型转写（离线，不下载模型），
numpy 做音高和能量估计。结果是测量参考，不是验收结论；混了音乐和音效的成片误差更大。
"""
import argparse
import difflib
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"

MODEL_DIR = Path.home() / ".cache/huggingface/hub/models--mlx-community--whisper-large-v3-turbo/snapshots/a4aaeec0636e6fef84abdcbe3544cb2bf7e9f6fb"
SR = 16000
HANZI = re.compile(r"[一-鿿]")
PUNCT = re.compile(r"[，。？！、……,.?!~～\s]")

# 阈值（待用更多样本校准）
SHORT_PAUSE = 0.20   # 秒，以上记为短停，标“，”
LONG_PAUSE = 0.60    # 秒，以上记为长停，标“……”
TURN_GAP = 0.80     # 秒，同一段转写里超过这个间隔就拆成两句（常是换人说话）
RISE_ST = 1.5        # 半音，句尾比本句中位数高出这么多记为上扬
FALL_ST = -1.5       # 半音，低于这么多记为落下


def fail(msg):
    print(f"错误：{msg}", file=sys.stderr)
    sys.exit(2)


def check_env(out_dir, backend):
    if shutil.which("ffmpeg") is None:
        fail("找不到 ffmpeg")
    try:
        import numpy  # noqa: F401
        if backend == "mlx":
            if not MODEL_DIR.is_dir():
                fail(f"本机没有转写模型 {MODEL_DIR}；本工具不自动下载模型")
            import mlx_whisper  # noqa: F401
        else:
            import faster_whisper  # noqa: F401
    except ImportError as e:
        fail(f"缺少依赖：{e.name}（mlx 后端需要 mlx-whisper 0.4.x；faster-whisper 后端用 tools/asr-whisper 的虚拟环境运行）")
    if out_dir.exists() and any(out_dir.iterdir()):
        fail(f"输出目录不是空的：{out_dir}")


def extract_audio(src, wav):
    r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-ac", "1", "-ar", str(SR), str(wav)],
                       capture_output=True, text=True)
    if r.returncode != 0:
        fail(f"ffmpeg 抽音频失败：{r.stderr.strip()}")


def load_wav(wav):
    import numpy as np
    raw = wav.read_bytes()
    idx = raw.find(b"data")
    return np.frombuffer(raw[idx + 8:], dtype="<i2").astype("float32") / 32768.0


def pitch_track(x):
    """10ms 一帧的基频估计（归一化自相关），返回 (时间, 基频Hz或nan, 能量dB)。"""
    import numpy as np
    win, hop = int(0.04 * SR), int(0.01 * SR)
    lag_min, lag_max = SR // 450, SR // 70
    times, f0s, dbs = [], [], []
    for start in range(0, len(x) - win - lag_max, hop):
        frame = x[start:start + win + lag_max]
        seg = frame[:win] - frame[:win].mean()
        rms = float(np.sqrt(np.mean(seg ** 2)) + 1e-9)
        db = 20 * np.log10(rms)
        f0 = float("nan")
        if db > -45:
            best, best_lag = 0.0, 0
            e0 = float(np.dot(seg, seg))
            for lag in range(lag_min, lag_max):
                other = frame[lag:lag + win] - frame[lag:lag + win].mean()
                denom = np.sqrt(e0 * float(np.dot(other, other))) + 1e-9
                r = float(np.dot(seg, other)) / denom
                if r > best:
                    best, best_lag = r, lag
            if best > 0.6 and best_lag:
                f0 = SR / best_lag
        times.append(start / SR + win / SR / 2)
        f0s.append(f0)
        dbs.append(db)
    return np.array(times), np.array(f0s), np.array(dbs)


def semitones(f, ref):
    import numpy as np
    return 12 * np.log2(f / ref)


def utterances(result):
    """按转写分段，再在长间隔处拆开。"""
    for seg in result["segments"]:
        words = [w for w in seg.get("words", []) if PUNCT.sub("", w["word"])]
        cur = []
        for w in words:
            if cur and w["start"] - cur[-1]["end"] >= TURN_GAP:
                yield cur
                cur = []
            cur.append(w)
        if cur:
            yield cur


def analyse(result, track):
    import numpy as np
    t, f0, db = track
    lines = []
    for words in utterances(result):
        start, end = words[0]["start"], words[-1]["end"]
        hanzi = sum(len(HANZI.findall(w["word"])) for w in words)
        sep = "" if hanzi else " "   # 中文不加空格，英文、西语等按词加空格
        text = sep.join(w["word"].strip() for w in words)
        n = hanzi if hanzi else len([w for w in words if PUNCT.sub("", w["word"])])  # 中文数字，其他语言数词
        gaps = []
        for a, b in zip(words, words[1:]):
            g = b["start"] - a["end"]
            if g >= SHORT_PAUSE:
                gaps.append({"after": PUNCT.sub("", a["word"]), "at": round(a["end"], 2), "seconds": round(g, 2)})
        speaking = (end - start) - sum(g["seconds"] for g in gaps)
        rate = n / speaking if speaking > 0 else 0.0

        mask = (t >= start) & (t <= end) & ~np.isnan(f0)
        contour = "未测出"
        final_st = None
        pitch_range = None
        if mask.sum() >= 8:
            ref = float(np.median(f0[mask]))
            st = semitones(f0[mask], ref)
            pitch_range = float(np.percentile(st, 90) - np.percentile(st, 10))
            tail = mask & (t >= max(start, end - 0.35))
            if tail.sum() >= 3:
                final_st = float(np.mean(semitones(f0[tail], ref)))
                contour = "上扬" if final_st >= RISE_ST else "落下" if final_st <= FALL_ST else "平"

        loud = []
        for w in words:
            m = (t >= w["start"]) & (t <= w["end"])
            if m.any():
                loud.append((float(np.max(db[m])), PUNCT.sub("", w["word"])))
        stress = None
        if len(loud) >= 3:
            vals = np.array([v for v, _ in loud])
            z = (vals - vals.mean()) / (vals.std() + 1e-9)
            i = int(np.argmax(z))
            if z[i] > 1.0:
                stress = loud[i][1]

        notated = ""
        for i, w in enumerate(words):
            notated += (sep if i else "") + PUNCT.sub("", w["word"])
            if i < len(words) - 1:
                g = words[i + 1]["start"] - w["end"]
                notated += "……" if g >= LONG_PAUSE else "，" if g >= SHORT_PAUSE else ""
        notated += "？" if contour == "上扬" else "。"

        if hanzi:
            speed = "快" if rate > 5.0 else "慢" if rate < 3.5 else "平常"
        else:  # 英文、西语等按词：每秒 2–3.5 词算平常
            speed = "快" if rate > 3.5 else "慢" if rate < 2.0 else "平常"
        lines.append({
            "start": round(start, 2), "end": round(end, 2), "text": text, "hanzi": n,
            "chars_per_sec": round(rate, 2), "unit": "字" if hanzi else "词", "speed": speed, "pauses": gaps,
            "final_semitones": None if final_st is None else round(final_st, 1), "final_contour": contour,
            "pitch_range_semitones": None if pitch_range is None else round(pitch_range, 1),
            "stress_candidate": stress, "notated": notated,
        })
    for a, b in zip(lines, lines[1:]):
        a["gap_to_next"] = round(b["start"] - a["end"], 2)
    return lines


def compare(lines, expected):
    heard = PUNCT.sub("", "".join(l["text"] for l in lines)).lower()
    want = PUNCT.sub("", "".join(expected)).lower()
    ops = {"多": 0, "少": 0, "改": 0}
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, want, heard).get_opcodes():
        if tag == "insert":
            ops["多"] += j2 - j1
        elif tag == "delete":
            ops["少"] += i2 - i1
        elif tag == "replace":
            ops["改"] += max(i2 - i1, j2 - j1)
    return {"expected": want, "heard": heard, "char_diff": ops}


def to_markdown(src, lines, cmp):
    out = [f"# 台词语气节奏拉片：{src.name}", "",
           "测量参考，不是验收结论。转写可能有错字；音乐和音效会干扰音高估计。", "",
           "| 起止秒 | 转写 | 字数 | 字/秒 | 语速 | 停顿（在哪个字后，几秒） | 句尾 | 音高起伏（半音） | 重读候选 | 实测标注 |",
           "|---|---|---|---|---|---|---|---|---|---|"]
    for l in lines:
        pauses = "；".join(f"‘{p['after']}’后 {p['seconds']}" for p in l["pauses"]) or "无"
        tail = l["final_contour"] + ("" if l["final_semitones"] is None else f"（{l['final_semitones']:+} 半音）")
        out.append(f"| {l['start']}–{l['end']} | {l['text']} | {l['hanzi']} | {l['chars_per_sec']} | {l['speed']} | "
                   f"{pauses} | {tail} | {l['pitch_range_semitones'] if l['pitch_range_semitones'] is not None else '未测出'} | "
                   f"{l['stress_candidate'] or '无'} | {l['notated']} |")
    gaps = [f"{l['gap_to_next']}" for l in lines if "gap_to_next" in l]
    if gaps:
        out += ["", "句与句之间的间隔（秒）：" + "、".join(gaps)]
    if cmp:
        d = cmp["char_diff"]
        out += ["", f"逐字比对：多 {d['多']} 字，少 {d['少']} 字，改 {d['改']} 字。",
                f"- 应说：{cmp['expected']}", f"- 实说：{cmp['heard']}"]
    return "\n".join(out) + "\n"


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--input", required=True, type=Path)
    ap.add_argument("--out", required=True, type=Path)
    ap.add_argument("--lines", type=Path, help="可选：每行一句应说的台词，用于逐字比对")
    ap.add_argument("--prompt", default=None, help="转写提示，可写人名、产品名；不给时中文片用“以下是简体中文普通话的对白。”")
    ap.add_argument("--backend", choices=["mlx", "faster-whisper"], default="mlx",
                    help="mlx：Mac 本机 mlx-whisper；faster-whisper：Windows 用 tools/asr-whisper 虚拟环境里已缓存的模型（离线）")
    ap.add_argument("--model", default="small", help="faster-whisper 模型名，必须已在本机缓存")
    ap.add_argument("--language", default=None, help="zh / en / es …；不给就自动识别（2026-11-23 前固定为 zh，英文片会丢空格）")
    a = ap.parse_args()
    if a.prompt is None and a.language in (None, "zh"):
        a.prompt = "以下是简体中文普通话的对白。" if a.language == "zh" else None

    if not a.input.is_file():
        fail(f"找不到输入文件 {a.input}")
    check_env(a.out, a.backend)
    a.out.mkdir(parents=True, exist_ok=True)

    wav = a.out / "audio.wav"
    extract_audio(a.input, wav)
    if a.backend == "mlx":
        import mlx_whisper
        result = mlx_whisper.transcribe(str(wav), path_or_hf_repo=str(MODEL_DIR), language=a.language,
                                        initial_prompt=a.prompt, word_timestamps=True, verbose=None)
        model_name = MODEL_DIR.name
    else:
        from faster_whisper import WhisperModel
        try:
            model = WhisperModel(a.model, device="cpu", compute_type="int8", local_files_only=True)
        except Exception as e:  # noqa: BLE001
            fail(f"本机没有缓存 faster-whisper 模型 {a.model}；本工具不自动下载模型（{e}）")
        # 传 numpy 数组而不是文件路径：这个环境里的 PyAV 版本不接受 faster-whisper 的 open() 参数（同 tools/asr-whisper/transcribe.py）
        segs, _ = model.transcribe(load_wav(wav), language=a.language, initial_prompt=a.prompt, word_timestamps=True, vad_filter=True)
        result = {"segments": [{"start": s.start, "end": s.end, "text": s.text,
                                "words": [{"start": w.start, "end": w.end, "word": w.word} for w in (s.words or [])]}
                               for s in segs]}
        model_name = f"faster-whisper-{a.model}"
    lines = analyse(result, pitch_track(load_wav(wav)))
    expected = None
    if a.lines:
        expected = [s.strip() for s in a.lines.read_text(encoding="utf-8").splitlines() if s.strip()]
    cmp = compare(lines, expected) if expected else None

    report = {"input": str(a.input), "model": model_name, "thresholds": {
        "turn_gap": TURN_GAP, "short_pause": SHORT_PAUSE, "long_pause": LONG_PAUSE, "rise_semitones": RISE_ST, "fall_semitones": FALL_ST},
        "lines": lines, "comparison": cmp,
        "limits": "转写与对齐为自动结果；不能证明说话人归属；音乐、音效和混响会让音高与能量估计失真"}
    (a.out / "prosody.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    (a.out / "prosody.md").write_text(to_markdown(a.input, lines, cmp), encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    print((a.out / "prosody.md").read_text(encoding="utf-8"))


if __name__ == "__main__":
    main()
