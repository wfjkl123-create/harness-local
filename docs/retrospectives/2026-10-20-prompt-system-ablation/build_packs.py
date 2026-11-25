"""Build isolated context packs for the 2026-10-20 prompt-system ablation.

Run: python3 -I build_packs.py  (from any cwd; paths are absolute)
Snapshots the live current-harness files, then writes one pack per (arm, group, rep)
into packs/. Each pack is fully self-contained: executor reads only that file.
"""
import hashlib, json, os, shutil

ROOT = os.path.dirname(os.path.abspath(__file__))
PRIOR = os.path.join(ROOT, "..", "2026-10-01-skill-system-review")
SK = os.path.expanduser("~/.codex/skills")
SEED = os.path.join(SK, "seedance2-prompt-skill")
DL = "/Users/wangfan/Downloads"
SCRATCH_CD = os.environ["CD_SKILL"]  # extracted cinedance SKILL.md
SBB_DIR = os.environ["SBB_DIR"]      # extracted story-bible-builder dir


def ref(n):
    for f in os.listdir(os.path.join(SEED, "references")):
        if f.startswith(f"{n}_"):
            return os.path.join(SEED, "references", f)
    raise FileNotFoundError(n)


SETUP = os.path.join(SK, "short-video-ad-asset-setup", "SKILL.md")
IMG = os.path.join(SK, "gpt-image-2-style-library", "SKILL.md")
SEEDSKILL = os.path.join(SEED, "SKILL.md")

HARNESS = {
    "bible": [SETUP, ref(29), ref(30), ref(44)],
    "cast": [SETUP, IMG, ref(34), ref(44)],
    "scene": [SETUP, IMG, ref(31), ref(40), ref(41), ref(42)],
    "shot": [SEEDSKILL, ref(27), ref(28), ref(32), ref(33), ref(35), ref(39), ref(44)],
    "motion": [SEEDSKILL, ref(27), ref(32), ref(34)],
    "cd": [SEEDSKILL, ref(27), ref(28), ref(32), ref(34), ref(39), ref(43), ref(44)],
}
HARNESS["probe-01"] = sorted(set(HARNESS["bible"] + HARNESS["shot"]))
HARNESS["probe-02"] = sorted(set(HARNESS["cast"] + HARNESS["scene"] + HARNESS["shot"]))

SBB = [os.path.join(SBB_DIR, f) for f in sorted(os.listdir(SBB_DIR)) if f.endswith(".md")]
SOURCE = {
    "bible": SBB,
    "cast": [f"{DL}/castkit-v1-SKILL (1).md"],
    "scene": [f"{DL}/scenecraft-v1-SKILL (1).md"],
    "shot": [f"{DL}/shotcaller-v1-SKILL (1).md"],
    "motion": [f"{DL}/motiondojo-v1-SKILL (1).md"],
    "cd": [SCRATCH_CD],
}
SOURCE["probe-01"] = SBB + SOURCE["shot"]
SOURCE["probe-02"] = SOURCE["cast"] + SOURCE["scene"] + SOURCE["shot"]

CANDS = {
    "bible": ["intent-bridge", "speech-performance"],
    "cast": ["scoped-assets", "visibility-contact", "cd-contamination"],
    "scene": ["scoped-assets", "visibility-contact"],
    "shot": ["intent-bridge", "speech-performance", "visibility-contact",
             "cd-trick-rule", "cd-fail-inversion", "cd-measure", "cd-task-objective"],
    "motion": ["transfer-roles", "cd-contamination"],
    "cd": ["intent-bridge", "visibility-contact", "cd-trick-rule", "cd-fail-inversion",
           "cd-measure", "cd-contamination", "cd-task-objective"],
    "probe-01": ["intent-bridge", "speech-performance", "cd-task-objective"],
    "probe-02": ["scoped-assets", "visibility-contact", "intent-bridge",
                 "cd-contamination", "cd-fail-inversion"],
}
LOO_GROUPS = ["shot", "cd", "probe-01", "probe-02"]
REP2_GROUPS = ["shot", "cd", "probe-01", "probe-02"]


def sha(p):
    return hashlib.sha256(open(p, "rb").read()).hexdigest()


def main():
    old = json.load(open(os.path.join(PRIOR, "test-prompts.json")))
    new = json.load(open(os.path.join(ROOT, "new-fixtures.json")))
    cands = {m["id"]: m for m in json.load(open(os.path.join(ROOT, "candidate-methods.json")))["methods"]}
    constraints = json.load(open(os.path.join(PRIOR, "common-experiment-constraints.json")))["constraints"]

    group_of = {"story-bible-builder": "bible", "castkit-v1": "cast", "scenecraft-v1": "scene",
                "shotcaller-v1": "shot", "motiondojo-v1": "motion", "cinedance-block-library": "cd"}
    fixtures, rubrics = {}, {}
    for t in old["tests"]:
        fixtures.setdefault(group_of[t["skill"]], []).append({"id": t["id"], "prompt": t["prompt"]})
        rubrics[t["id"]] = {"expected": t["expected"], "counterexample": t.get("counterexample")}
    for p in old["discriminationProbes"]:
        fixtures[p["id"]] = [{"id": p["id"], "prompt": p["prompt"]}]
        rubrics[p["id"]] = {"expected": p["expected"], "counterexample": p["counterexample"]}
    for t in new["fixtures"]:
        fixtures.setdefault("cd", []).append({"id": t["id"], "prompt": t["prompt"]})
        rubrics[t["id"]] = {"expected": t["expected"], "counterexample": t["counterexample"]}
    for r in old["systemRegressions"]:
        rubrics[r["id"]] = {"expected": [r["expected"]], "counterexample": None}
    json.dump(rubrics, open(os.path.join(ROOT, "judging", "rubrics.json"), "w"), ensure_ascii=False, indent=1)

    # snapshot live harness files
    snap = {}
    for files in HARNESS.values():
        for f in files:
            if f in snap:
                continue
            rel = os.path.relpath(f, SK)
            dst = os.path.join(ROOT, "snapshot", rel)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copy2(f, dst)
            snap[f] = {"snapshot": os.path.relpath(dst, ROOT), "sha256": sha(f), "bytes": os.path.getsize(f)}

    def material_block(files):
        parts = []
        for f in files:
            parts.append(f"\n\n===== 材料文件：{os.path.basename(f)} =====\n\n" + open(f, encoding="utf-8").read())
        return "".join(parts)

    def overlay_block(ids):
        if not ids:
            return ""
        lines = "\n".join(f"- [{i}] {cands[i]['instructions']}" for i in ids)
        return ("\n\n===== 附加写作方法（本次必须应用） =====\n\n" + lines)

    def pack(arm, group, overlay_ids, rep, tag):
        if arm == "A0":
            mats = ""
        elif arm == "A1":
            mats = material_block(SOURCE[group])
        else:
            mats = material_block(HARNESS[group])
        fx = fixtures[group]
        head = (
            "你在执行一项封闭的文字实验。只依据本文件内容作答：不要读取任何其他文件、不要联网、不要调用生成工具。\n"
            "下面的“材料”是你本次可用的写作方法（若有）。请把每道题当作彼此独立的新任务来答，题与题之间不要互相引用。\n"
            "统一约束（对所有题有效）：\n" + "\n".join(f"- {c}" for c in constraints) +
            "\n- 模型正文/方案用简体中文书写。只交题目要求的内容，不写实验说明或自我评价。"
        )
        body = head + mats + overlay_block(overlay_ids)
        body += "\n\n===== 题目 =====\n"
        for f in fx:
            body += f"\n### {f['id']}\n{f['prompt']}\n"
        body += ("\n===== 输出格式 =====\n对每道题，用 `### <题号>` 作为标题，下面直接给出你的完整作答。")
        name = f"{tag}__{group}__r{rep}.md"
        open(os.path.join(ROOT, "packs", name), "w", encoding="utf-8").write(body)
        return {"pack": name, "arm": tag, "baseArm": arm, "group": group, "rep": rep,
                "overlay": overlay_ids, "fixtures": [f["id"] for f in fx], "bytes": len(body.encode())}

    runs = []
    for group in fixtures:
        reps = [1, 2] if group in REP2_GROUPS else [1]
        for rep in reps:
            runs.append(pack("A0", group, [], rep, "A0"))
            runs.append(pack("A1", group, [], rep, "A1"))
            runs.append(pack("A2", group, [], rep, "A2"))
            runs.append(pack("A3", group, CANDS[group], rep, "A3"))
        if group in LOO_GROUPS:
            for c in CANDS[group]:
                runs.append(pack("A3", group, [x for x in CANDS[group] if x != c], 1, f"LOO-{c}"))
    json.dump({"snapshot": snap, "runs": runs, "candidateMap": CANDS,
               "harnessLoadMap": {g: [os.path.relpath(f, SK) for f in v] for g, v in HARNESS.items()},
               "sourceLoadMap": {g: [os.path.basename(f) for f in v] for g, v in SOURCE.items()}},
              open(os.path.join(ROOT, "run-manifest.json"), "w"), ensure_ascii=False, indent=1)
    print(len(runs), "packs;", sum(r["bytes"] for r in runs) // 1024, "KB total")


if __name__ == "__main__":
    main()
