#!/usr/bin/env python3
"""Regression tests for mechanical guardrails and non-authoritative hints."""

from __future__ import annotations

import importlib.util
import json
import hashlib
import subprocess
import sys
import tempfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
VALIDATOR_PATH = ROOT / "scripts" / "validate_narrative_performance.py"
CASES_PATH = ROOT / "tests" / "narrative-performance-cases.json"


def load_validator():
    spec = importlib.util.spec_from_file_location("narrative_performance_validator", VALIDATOR_PATH)
    if spec is None or spec.loader is None:
        raise RuntimeError("cannot load validator")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def main() -> int:
    validator = load_validator()
    cases = json.loads(CASES_PATH.read_text(encoding="utf-8"))
    for duration in (None, 12):
        cases.append({
            "name": f"400_digit_time_endpoint_fails_duration_{duration}",
            "profile": "character-action", "control": "timeline", "duration": duration,
            "expectedStatus": "FAIL", "expectedCodes": ["NONFINITE_TIME_RANGE"],
            "prompt": "0-" + "9" * 400 + "秒：看到文件后继续整理，最后收好。",
        })
    failures: list[str] = []
    for case in cases:
        result = validator.validate(case["prompt"], case["profile"], case["duration"], case.get("control", "timeline"))
        codes = {finding["code"] for finding in result["findings"]}
        try:
            json.dumps(result, allow_nan=False)
        except ValueError:
            failures.append(f"{case['name']}: non-finite JSON output")
        if result["status"] != case["expectedStatus"]:
            failures.append(f"{case['name']}: expected {case['expectedStatus']}, got {result['status']}")
        if "expectedDialogueCount" in case and result["dialogueCount"] != case["expectedDialogueCount"]:
            failures.append(f"{case['name']}: expected dialogueCount {case['expectedDialogueCount']}, got {result['dialogueCount']}")
        missing = set(case["expectedCodes"]) - codes
        if missing:
            failures.append(f"{case['name']}: missing codes {sorted(missing)}")
        unexpected = set(case.get("forbiddenCodes", [])) & codes
        if unexpected:
            failures.append(f"{case['name']}: forbidden codes {sorted(unexpected)}")
        for code, expected in case.get("expectedSeverities", {}).items():
            actual = {item["severity"] for item in result["findings"] if item["code"] == code}
            if actual != {expected}:
                failures.append(f"{case['name']}: {code} severity {actual}, expected {expected}")
        if result.get("requiresSemanticReview") is not True or "mechanical-only" not in result.get("validationScope", ""):
            failures.append(f"{case['name']}: missing explicit semantic-review boundary")

    # Exercise actual CLI report production and verification, not handcrafted
    # success fixtures. Changes below occur only inside a disposable directory.
    verifier = ROOT / "scripts" / "verify_narrative_performance_report.py"
    report_checks = 0
    with tempfile.TemporaryDirectory(prefix="performance-report-test-") as tmp:
        prompt_path = Path(tmp) / "prompt.txt"
        report_path = Path(tmp) / "report.json"
        cli_fixture = next(case for case in cases if case["name"] == "sequence_motive_task_no_muscle_quota")
        prompt_path.write_text(cli_fixture["prompt"], encoding="utf-8")
        run = subprocess.run([sys.executable, str(VALIDATOR_PATH), str(prompt_path), "--control", "sequence", "--duration", "8", "--report", str(report_path)], capture_output=True, text=True)
        if run.returncode:
            failures.append(f"CLI report creation failed: {run.stdout} {run.stderr}")
        else:
            original = json.loads(report_path.read_text(encoding="utf-8"))
            def check_report(label, data, expected_ok):
                nonlocal report_checks
                report_checks += 1
                report_path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
                checked = subprocess.run([sys.executable, str(verifier), str(prompt_path), str(report_path)], capture_output=True, text=True)
                if (checked.returncode == 0) != expected_ok:
                    failures.append(f"report {label}: {checked.stdout} {checked.stderr}")
            check_report("current", original, True)
            check_report("stale-version", {**original, "validatorVersion": "narrative-performance-1.0"}, False)
            check_report("missing-control", {key: value for key, value in original.items() if key != "control"}, False)
            check_report("changed-control", {**original, "control": "timeline"}, False)
            check_report("wrong-sha", {**original, "promptSha256": "0" * 64}, False)
            check_report("wrong-path", {**original, "promptPath": str(Path(tmp) / "other.txt")}, False)
            check_report("removed-review-boundary", {**original, "requiresSemanticReview": False}, False)
            check_report("invalid-duration", {**original, "duration": "8"}, False)
            prompt_path.write_text(prompt_path.read_text(encoding="utf-8") + "\nAU4", encoding="utf-8")
            check_report("forged-pass-correct-sha", {**original, "promptSha256": hashlib.sha256(prompt_path.read_bytes()).hexdigest()}, False)
    if failures:
        print("FAIL")
        for failure in failures:
            print(f"- {failure}")
        return 1
    print(f"PASS: {len(cases)}/{len(cases)} narrative performance regression cases; {report_checks} CLI report integrity cases.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
