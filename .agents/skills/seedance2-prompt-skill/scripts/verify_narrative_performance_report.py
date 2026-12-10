#!/usr/bin/env python3
"""Verify that a PASS performance report still binds the exact prompt bytes."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

from validate_narrative_performance import VALIDATOR_VERSION, validate


def verify(prompt_path: Path, report_path: Path) -> list[str]:
    try:
        report = json.loads(report_path.read_text(encoding="utf-8"))
        raw = prompt_path.read_bytes()
        text = raw.decode("utf-8")
    except (OSError, ValueError) as exc:
        return [f"cannot read prompt/report: {exc}"]
    if not isinstance(report, dict):
        return ["report must be an object"]
    actual_sha = hashlib.sha256(raw).hexdigest()
    errors: list[str] = []
    if report.get("status") != "PASS":
        errors.append("report status is not PASS")
    if report.get("promptSha256") != actual_sha:
        errors.append(f"prompt SHA mismatch: report={report.get('promptSha256')} actual={actual_sha}")
    if report.get("promptPath") != str(prompt_path.resolve()):
        errors.append("report promptPath does not resolve to the supplied prompt")
    if report.get("validatorVersion") != VALIDATOR_VERSION:
        errors.append("report validatorVersion is stale or missing; rerun current validator")
    if report.get("control") not in ("sequence", "timeline"):
        errors.append("report control is invalid or missing")
    if report.get("profile") not in ("dialogue", "character-action"):
        errors.append("report profile is invalid or missing")
    duration = report.get("duration")
    if duration is not None and (isinstance(duration, bool) or not isinstance(duration, (int, float))):
        errors.append("report duration must be numeric or null")
    if errors:
        return errors
    current = validate(text, report["profile"], duration, report["control"])
    # A correct SHA alone cannot certify a forged PASS or erased warnings.
    for key, value in current.items():
        if report.get(key) != value:
            errors.append(f"report {key} differs from current validator result")
    return errors


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("prompt", type=Path)
    parser.add_argument("report", type=Path)
    args = parser.parse_args()
    errors = verify(args.prompt, args.report)
    if errors:
        print("FAIL")
        for error in errors:
            print(f"- {error}")
        return 1
    print("PASS: current mechanical report matches prompt SHA and validation settings; semantic review and video testing remain required.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
