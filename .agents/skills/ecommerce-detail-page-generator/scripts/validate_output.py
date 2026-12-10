#!/usr/bin/env python3
"""Validate an e-commerce detail-page specification and rendered output bundle."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from PIL import Image


def read_json(path: Path) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError as exc:
        raise ValueError(f"File not found: {path}") from exc
    except json.JSONDecodeError as exc:
        raise ValueError(f"Invalid JSON in {path}: {exc}") from exc


def normalized(path_value: str, base: Path) -> Path:
    path = Path(path_value).expanduser()
    return (path if path.is_absolute() else base / path).resolve()


def load_profile(skill_dir: Path, platform: str) -> dict | None:
    data = read_json(skill_dir / "references" / "platform-profiles.json")
    platform_lower = platform.strip().lower()
    for profile in data["profiles"]:
        candidates = [profile["id"], profile["display_name"], *profile.get("aliases", [])]
        if platform_lower in {candidate.lower() for candidate in candidates}:
            return profile
    return None


def validate(spec_path: Path, output_dir: Path) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []
    spec = read_json(spec_path)
    skill_dir = Path(__file__).resolve().parent.parent
    profile = load_profile(skill_dir, spec.get("platform", ""))
    modules = spec.get("modules", [])
    facts = spec.get("facts", [])

    required = ["version", "platform", "product_name", "locale", "output", "style", "facts", "modules"]
    for key in required:
        if key not in spec:
            errors.append(f"Missing required page-spec key: {key}")
    if spec.get("version") != "1.0":
        errors.append("page-spec version must be 1.0")
    if not 6 <= len(modules) <= 10:
        errors.append(f"Expected 6-10 modules, found {len(modules)}")
    ids = [module.get("id") for module in modules]
    if len(ids) != len(set(ids)):
        errors.append("Module ids are not unique")

    facts_by_key = {}
    for fact in facts:
        key = fact.get("key")
        facts_by_key[key] = fact
        if fact.get("source") not in {"user", "visible", "unconfirmed"}:
            errors.append(f"Fact {key} has invalid source")
        if fact.get("source") == "unconfirmed" and fact.get("publish"):
            errors.append(f"Unconfirmed fact is marked publishable: {key}")
    for module in modules:
        for fact_key in module.get("facts", []):
            fact = facts_by_key.get(fact_key)
            if fact is None:
                errors.append(f"Module {module.get('id')} references missing fact: {fact_key}")
            elif fact.get("source") == "unconfirmed" or not fact.get("publish"):
                errors.append(f"Module {module.get('id')} references unpublished fact: {fact_key}")

    if profile is None:
        warnings.append(f"No platform profile matched: {spec.get('platform')}")
    else:
        policy = profile.get("image_text_policy")
        if policy == "forbidden":
            for module in modules:
                if module.get("text_mode", "panel") != "none":
                    errors.append(f"{profile['display_name']} forbids added image text: module {module.get('id')}")
        for rule in profile.get("hard_rules", []):
            if rule.get("evidence") == "seller_backend_confirmation":
                warnings.append(f"Seller backend confirmation required: {rule['rule']}")

        ai_policy = profile.get("ai_visual_policy")
        if ai_policy in {"digital_renderings_forbidden", "original_actual_product_photos_required"}:
            product_images = {
                normalized(path, spec_path.parent) for path in spec.get("product_images", [])
            }
            for module in modules:
                background = module.get("background_image")
                if not background:
                    errors.append(f"Module {module.get('id')} requires a real product photo")
                    continue
                if normalized(background, spec_path.parent) not in product_images:
                    errors.append(
                        f"Module {module.get('id')} background is not one of the declared original product photos"
                    )

    expected_width = int(spec.get("output", {}).get("width", 0) or 0)
    max_file_mb = spec.get("output", {}).get("max_file_mb")
    max_bytes = round(max_file_mb * 1024 * 1024) if max_file_mb else None
    manifest_path = output_dir / "manifest.json"
    if not manifest_path.exists():
        errors.append("Missing manifest.json")
        return errors, warnings
    manifest = read_json(manifest_path)
    if manifest.get("module_count") != len(modules):
        errors.append("Manifest module count does not match page spec")

    total_height = 0
    for index, module in enumerate(modules):
        try:
            record = manifest["modules"][index]
        except (KeyError, IndexError):
            errors.append(f"Manifest record missing for module {index + 1}")
            continue
        if record.get("id") != module.get("id"):
            errors.append(f"Manifest module order mismatch at position {index + 1}")
        module_path = output_dir / record.get("file", "")
        if not module_path.exists():
            errors.append(f"Missing rendered module: {module_path}")
            continue
        try:
            with Image.open(module_path) as image:
                width, height = image.size
        except OSError as exc:
            errors.append(f"Unreadable image {module_path}: {exc}")
            continue
        if width != expected_width:
            errors.append(f"{module_path.name} width {width} != expected {expected_width}")
        if height != int(module.get("height", 0)):
            errors.append(f"{module_path.name} height {height} != expected {module.get('height')}")
        total_height += height
        if max_bytes and module_path.stat().st_size > max_bytes:
            errors.append(f"{module_path.name} exceeds {max_file_mb} MB")
        if record.get("text_overflow"):
            errors.append(f"{module_path.name} has text overflow: {record['text_overflow']}")
        if not record.get("background_found"):
            warnings.append(f"{module_path.name} used a placeholder background")
        if record.get("preview_only"):
            warnings.append(f"{module_path.name} is marked preview-only")

    if spec.get("output", {}).get("long_preview", True):
        long_path = output_dir / "detail-page-long.jpg"
        if not long_path.exists():
            errors.append("Missing detail-page-long.jpg")
        else:
            with Image.open(long_path) as image:
                if image.width != expected_width:
                    errors.append(f"Long preview width {image.width} != expected {expected_width}")
                if image.height != total_height:
                    errors.append(f"Long preview height {image.height} != module total {total_height}")

    for warning in manifest.get("warnings", []):
        warnings.append(f"Manifest: {warning}")
    return sorted(set(errors)), sorted(set(warnings))


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--spec", required=True, type=Path, help="Path to source page-spec.json")
    parser.add_argument("--output", required=True, type=Path, help="Rendered output directory")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    try:
        errors, warnings = validate(args.spec.resolve(), args.output.resolve())
    except (ValueError, OSError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1
    for warning in warnings:
        print(f"WARNING: {warning}")
    for error in errors:
        print(f"ERROR: {error}")
    if errors:
        print(f"Validation failed with {len(errors)} error(s) and {len(warnings)} warning(s).")
        return 1
    print(f"Validation passed with {len(warnings)} warning(s).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
