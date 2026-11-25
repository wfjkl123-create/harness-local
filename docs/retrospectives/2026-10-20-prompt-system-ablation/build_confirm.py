"""Confirmation round: blind packets with A2/A3/A4 x 2 reps per prompt fixture.
Run: python3 -I build_confirm.py -> judging/confirm/packets/*.md, judging/confirm/key.json"""
import json, os, random, re
ROOT = os.path.dirname(os.path.abspath(__file__))
J = os.path.join(ROOT, "judging"); C = os.path.join(J, "confirm")
os.makedirs(os.path.join(C, "packets"), exist_ok=True); os.makedirs(os.path.join(C, "scores"), exist_ok=True); os.makedirs(os.path.join(C, "scores2"), exist_ok=True)
rub = json.load(open(os.path.join(J, "rubrics.json")))
groups = {"shot": ["shot-01", "shot-02"], "cd": ["cd-01", "cd-02", "cd-03", "cd-04"], "probe-01": ["probe-01"], "probe-02": ["probe-02"]}
def sections(path):
    t = open(path, encoding="utf-8").read()
    p = re.split(r"^###\s*([A-Za-z0-9\-]+)\s*$", t, flags=re.M)
    return {p[i].strip(): p[i + 1].strip() for i in range(1, len(p) - 1, 2)}
prompts = {}
for g in groups:
    t = open(os.path.join(ROOT, "packs", f"A0__{g}__r1.md"), encoding="utf-8").read()
    for m in re.finditer(r"^### ([A-Za-z0-9\-]+)\n(.*?)(?=\n### |\n===== 输出格式)", t, flags=re.M | re.S):
        prompts[m.group(1)] = m.group(2).strip()
rng = random.Random(1020); key = {}
for g, fids in groups.items():
    for fid in fids:
        ans = []
        for arm in ("A2", "A3", "A4"):
            for rep in (1, 2):
                run = f"{arm}__{g}__r{rep}"
                ans.append((run, sections(os.path.join(ROOT, "outputs", run + ".md"))[fid]))
        rng.shuffle(ans)
        L = [f"# 盲评题 {fid}\n", "## 题目\n", prompts[fid], "\n## 评审要点（仅评审可见）\n"] + [f"- E{i+1}: {e}" for i, e in enumerate(rub[fid]["expected"])]
        if rub[fid].get("counterexample"): L.append(f"- 反例: {rub[fid]['counterexample']}")
        L.append("\n## 候选答案（随机顺序）\n")
        for i, (run, body) in enumerate(ans):
            oid = f"{fid}-C{i+1:02d}"; key[oid] = run
            L.append(f"\n---\n\n### 答案 {oid}（{len(body)} 字）\n\n{body}\n")
        open(os.path.join(C, "packets", f"{fid}.md"), "w", encoding="utf-8").write("\n".join(L))
json.dump(key, open(os.path.join(C, "key.json"), "w"), ensure_ascii=False, indent=1)
print(len(key), "answers")
