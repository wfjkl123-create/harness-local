"""Run: python3 -I analyze_confirm.py -> confirm-results.json"""
import json, os, statistics as st
ROOT = os.path.dirname(os.path.abspath(__file__)); C = os.path.join(ROOT, "judging", "confirm")
key = json.load(open(os.path.join(C, "key.json"))); rows = []
for ji, d in enumerate(("scores", "scores2")):
    for fn in os.listdir(os.path.join(C, d)):
        if fn.startswith("._") or not fn.endswith(".json"): continue
        data = json.load(open(os.path.join(C, d, fn)))
        for oid, a in data["answers"].items():
            arm = key[oid].split("__")[0]; it = a.get("items") or []
            rows.append(dict(j=ji, f=fn[:-5], arm=arm, o=a["overall"], g=a.get("gen_effect"), i=sum(it)/(2*len(it)) if it else None, v=bool(a.get("vetoes")), b=a.get("bloat")))
out = {}
for arm in ("A2", "A3", "A4"):
    r = [x for x in rows if x["arm"] == arm]
    m = lambda k: round(st.mean(x[k] for x in r if x[k] is not None), 2)
    out[arm] = dict(n=len(r), overall=m("o"), gen=m("g"), items=m("i"), bloat=m("b"), veto=round(sum(x["v"] for x in r)/len(r), 2))
perfix = {}
for f in sorted({x["f"] for x in rows}):
    perfix[f] = {arm: round(st.mean(x["o"] for x in rows if x["f"] == f and x["arm"] == arm), 2) for arm in ("A2", "A3", "A4")}
wins = sum(1 for v in perfix.values() if v["A4"] > v["A2"]); ties = sum(1 for v in perfix.values() if v["A4"] == v["A2"])
out["perFixture"] = perfix; out["A4_vs_A2"] = f"A4 higher on {wins}/{len(perfix)} fixtures, ties {ties}"
json.dump(out, open(os.path.join(ROOT, "confirm-results.json"), "w"), ensure_ascii=False, indent=1)
print(json.dumps(out, ensure_ascii=False, indent=1))
