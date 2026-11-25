"""Split executor outputs per fixture, anonymize, and write blind judge packets.

Run: python3 -I build_judging.py
Writes judging/packets/<fixture>.md (blind) and judging/key.json (opaque id -> run; not for judges).
"""
import json, os, random, re

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "outputs")
J = os.path.join(ROOT, "judging")
rubrics = json.load(open(os.path.join(J, "rubrics.json")))
manifest = json.load(open(os.path.join(ROOT, "run-manifest.json")))

answers = {}  # fixture -> list[(runname, text)]
missing = []
for r in manifest["runs"]:
    name = r["pack"][:-3]
    p = os.path.join(OUT, name + ".md")
    if not os.path.exists(p):
        missing.append(name)
        continue
    text = open(p, encoding="utf-8").read()
    parts = re.split(r"^###\s*([A-Za-z0-9\-]+)\s*$", text, flags=re.M)
    got = {parts[i].strip(): parts[i + 1].strip() for i in range(1, len(parts) - 1, 2)}
    for fid in r["fixtures"]:
        body = got.get(fid)
        if body is None:
            missing.append(f"{name}:{fid}")
            continue
        answers.setdefault(fid, []).append((name, body))

fixture_prompts = {}
for r in manifest["runs"]:
    pass
packs_dir = os.path.join(ROOT, "packs")
for fn in os.listdir(packs_dir):
    if not fn.startswith("A0__"):
        continue
    t = open(os.path.join(packs_dir, fn), encoding="utf-8").read()
    for m in re.finditer(r"^### ([A-Za-z0-9\-]+)\n(.*?)(?=\n### |\n===== 输出格式)", t, flags=re.M | re.S):
        fixture_prompts[m.group(1)] = m.group(2).strip()

rng = random.Random(20261020)
key = {}
os.makedirs(os.path.join(J, "packets"), exist_ok=True)
for fid, lst in sorted(answers.items()):
    rng.shuffle(lst)
    rub = rubrics[fid]
    lines = [f"# 盲评题 {fid}\n", "## 题目（执行者看到的原题）\n", fixture_prompts.get(fid, "(missing)"), "\n## 评审要点（仅评审可见）\n"]
    lines += [f"- E{i+1}: {e}" for i, e in enumerate(rub["expected"])]
    if rub.get("counterexample"):
        lines.append(f"- 反例（出现即严重扣分）: {rub['counterexample']}")
    lines.append("\n## 候选答案（顺序已随机，编号不含任何组别信息）\n")
    for i, (run, body) in enumerate(lst):
        oid = f"{fid}-X{i+1:02d}"
        key[oid] = run
        lines.append(f"\n---\n\n### 答案 {oid}（{len(body)} 字）\n\n{body}\n")
    open(os.path.join(J, "packets", f"{fid}.md"), "w", encoding="utf-8").write("\n".join(lines))
json.dump(key, open(os.path.join(J, "key.json"), "w"), ensure_ascii=False, indent=1)
print("fixtures:", len(answers), "answers:", sum(len(v) for v in answers.values()))
print("missing:", missing)
