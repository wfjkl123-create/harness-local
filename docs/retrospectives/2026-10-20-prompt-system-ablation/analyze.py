"""Unblind judge scores and summarize arms / leave-one-out ablations.

Run: python3 -I analyze.py  -> prints tables, writes results.json
"""
import json, os, statistics as st
from collections import defaultdict

ROOT = os.path.dirname(os.path.abspath(__file__))
J = os.path.join(ROOT, "judging")
key = json.load(open(os.path.join(J, "key.json")))
manifest = json.load(open(os.path.join(ROOT, "run-manifest.json")))
group_of_run = {r["pack"][:-3]: r["group"] for r in manifest["runs"]}

def load(d):
    out = {}
    p = os.path.join(J, d)
    if not os.path.isdir(p):
        return out
    for fn in os.listdir(p):
        if fn.endswith(".json") and not fn.startswith("._"):
            try:
                out[fn[:-5]] = json.load(open(os.path.join(p, fn)))
            except Exception as e:
                print("BAD JSON", d, fn, e)
    return out

judges = [load("scores"), load("scores2")]
rows = []  # one per (answer, judge)
for ji, sc in enumerate(judges):
    for fid, data in sc.items():
        for oid, a in data["answers"].items():
            run = key.get(oid)
            if run is None:
                continue
            tag, group, rep = run.split("__")
            items = a.get("items") or []
            rows.append({
                "judge": ji, "fixture": fid, "run": run, "arm": tag, "group": group, "rep": rep,
                "overall": a.get("overall"), "items": sum(items) / (2 * len(items)) if items else None,
                "vetoes": a.get("vetoes") or [], "cx": bool(a.get("counterexample_hit")),
                "bloat": a.get("bloat"), "gen": a.get("gen_effect"),
            })

# answer lengths
lens = {}
for fid in [f for f in os.listdir(os.path.join(J, "packets")) if not f.startswith("._")]:
    t = open(os.path.join(J, "packets", fid), encoding="utf-8").read()
    for line in t.splitlines():
        if line.startswith("### 答案 "):
            oid = line.split()[2].split("（")[0]
            n = int(line.split("（")[1].split(" ")[0])
            lens[key[oid]] = lens.get(key[oid], {})
            lens[key[oid]][fid[:-3]] = n

def agg(rs):
    def m(k):
        v = [r[k] for r in rs if r[k] is not None]
        return round(st.mean(v), 2) if v else None
    return {"n": len(rs), "overall": m("overall"), "items": m("items"), "gen": m("gen"), "bloat": m("bloat"),
            "veto_rate": round(sum(1 for r in rs if r["vetoes"]) / len(rs), 2) if rs else None,
            "cx_rate": round(sum(1 for r in rs if r["cx"]) / len(rs), 2) if rs else None}

res = {"byArm": {}, "byArmGroup": {}, "loo": {}, "judgeAgreement": None, "vetoDetail": defaultdict(list)}
main = [r for r in rows if r["arm"] in ("A0", "A1", "A2", "A3")]
for arm in ("A0", "A1", "A2", "A3"):
    res["byArm"][arm] = agg([r for r in main if r["arm"] == arm])
groups = sorted({r["group"] for r in main})
for g in groups:
    res["byArmGroup"][g] = {arm: agg([r for r in main if r["arm"] == arm and r["group"] == g]) for arm in ("A0", "A1", "A2", "A3")}
for r in rows:
    if r["vetoes"]:
        res["vetoDetail"][r["arm"]].append(f"{r['fixture']}:{','.join(r['vetoes'])}")

# LOO: compare against A3 r1/r2 on same fixtures, same judges
for r in rows:
    if not r["arm"].startswith("LOO-"):
        continue
    m = r["arm"][4:]
    res["loo"].setdefault(m, {"pairs": []})
    base = [x for x in rows if x["arm"] == "A3" and x["fixture"] == r["fixture"] and x["judge"] == r["judge"]]
    if base:
        res["loo"][m]["pairs"].append({"fixture": r["fixture"], "judge": r["judge"], "loo": r["overall"],
                                       "a3": round(st.mean(b["overall"] for b in base), 2),
                                       "a3_spread": max(b["overall"] for b in base) - min(b["overall"] for b in base)})
for m, d in res["loo"].items():
    diffs = [p["a3"] - p["loo"] for p in d["pairs"]]
    d["mean_contribution"] = round(st.mean(diffs), 2) if diffs else None  # >0 => removing it hurts
    d["n"] = len(diffs)
    d["median_a3_rep_spread"] = st.median(p["a3_spread"] for p in d["pairs"]) if d["pairs"] else None

# replicate noise for main arms
noise = []
for fid in {r["fixture"] for r in main}:
    for arm in ("A0", "A1", "A2", "A3"):
        for ji in (0, 1):
            v = [r["overall"] for r in main if r["fixture"] == fid and r["arm"] == arm and r["judge"] == ji]
            if len(v) == 2:
                noise.append(abs(v[0] - v[1]))
res["replicateAbsDiffMean"] = round(st.mean(noise), 2) if noise else None

# judge agreement
pairs = defaultdict(dict)
for r in rows:
    pairs[(r["fixture"], r["run"])][r["judge"]] = r["overall"]
both = [(v[0], v[1]) for v in pairs.values() if 0 in v and 1 in v]
if len(both) > 3:
    a, b = zip(*both)
    ma, mb = st.mean(a), st.mean(b)
    cov = sum((x - ma) * (y - mb) for x, y in both)
    res["judgeAgreement"] = {"n": len(both), "pearson": round(cov / ((sum((x-ma)**2 for x in a) * sum((y-mb)**2 for y in b)) ** .5), 2),
                             "meanJudge1": round(ma, 2), "meanJudge2": round(mb, 2)}

# mean length per arm (chars)
armlen = defaultdict(list)
for run, d in lens.items():
    armlen[run.split("__")[0]].extend(d.values())
res["meanChars"] = {k: round(st.mean(v)) for k, v in armlen.items() if k in ("A0", "A1", "A2", "A3")}
res["vetoDetail"] = dict(res["vetoDetail"])
json.dump(res, open(os.path.join(ROOT, "results.json"), "w"), ensure_ascii=False, indent=1)
print(json.dumps({k: res[k] for k in ("byArm", "loo", "replicateAbsDiffMean", "judgeAgreement", "meanChars")}, ensure_ascii=False, indent=1))
for g in groups:
    print(g, {a: (v["overall"], v["gen"]) for a, v in res["byArmGroup"][g].items()})
