"""Confirmation arm A4: harness + the methods that helped in LOO, with planning-only hygiene.
Run: python3 -I gen_a4.py  (reuses A3 packs, swaps only the overlay block)."""
import json, os, re
ROOT = os.path.dirname(os.path.abspath(__file__))
A4 = [
 ("cd-trick-rule-v2", "写正文前，先在内部用一句话定下本条唯一必须成立的观众读点（有特殊摄影装置时就是那条物理/摄影规则），并排出最不可牺牲的1–2条。正文里只写由它推出的2–4个画面上可见的后果；'读点''规则''最不可牺牲''如果出现X就错了'这类元说明一律不写进正文。普通剧情不硬造把戏。"),
 ("cd-measure", "把'小/稍微/很大/一点'换成数值或身体部位对照；对易漂移的尺寸给2–3个独立对照（占画幅比例、与手掌/头部比较、与场景地标比较）；对数量写'每一帧恰好N个'。只锁观众可核验且会漂移的量，不伪精确。"),
 ("cd-task-objective", "给人物一个贯穿事件、不会放下的小任务（优先用原本正在做的活动，不新增无关动作），她对事件的反应小于对任务的投入。表演按'此刻想做到什么→被什么挡住→用什么办法应对'组织，用视线落点和手上动作呈现，不写肌肉清单；除指定时刻外视线不看镜头。"),
 ("visibility-contact", "仅对关键接触动作，检查谁在何处支撑什么、允许的材料响应、可见结果与被遮挡区域。对当前480p景别删除不可读细节但保护核心产品/人物证据。先识别参考状态与目标的矛盾，再给最小局部修复；静态资产和动态过程分开验收。"),
]
block = "\n\n===== 附加写作方法（本次必须应用） =====\n\n" + "\n".join(f"- [{i}] {t}" for i, t in A4)
man = json.load(open(os.path.join(ROOT, "run-manifest.json")))
new = []
for g in ["shot", "cd", "probe-01", "probe-02"]:
    for rep in (1, 2):
        src = open(os.path.join(ROOT, "packs", f"A3__{g}__r1.md"), encoding="utf-8").read()
        out = re.sub(r"\n\n===== 附加写作方法（本次必须应用） =====\n\n.*?(?=\n\n===== 题目 =====)", lambda m: block, src, flags=re.S)
        assert out != src
        name = f"A4__{g}__r{rep}.md"
        open(os.path.join(ROOT, "packs", name), "w", encoding="utf-8").write(out)
        fx = next(r["fixtures"] for r in man["runs"] if r["pack"] == f"A3__{g}__r1.md")
        new.append({"pack": name, "arm": "A4", "baseArm": "A3", "group": g, "rep": rep, "overlay": [i for i, _ in A4], "fixtures": fx, "bytes": len(out.encode())})
man["runs"] = [r for r in man["runs"] if r["arm"] != "A4"] + new
man["a4Methods"] = dict(A4)
json.dump(man, open(os.path.join(ROOT, "run-manifest.json"), "w"), ensure_ascii=False, indent=1)
print([n["pack"] for n in new])
