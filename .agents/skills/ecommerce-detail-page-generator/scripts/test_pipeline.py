#!/usr/bin/env python3
"""Run isolated regression checks for the detail-page composition pipeline."""

from __future__ import annotations

import copy
import json
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw

from compose_detail_page import SpecError, compose, validate_spec
from validate_output import validate


PLATFORMS = {
    "taobao-tmall": {"mode": "long_page_slices", "width": 750, "format": "jpg", "max_file_mb": None},
    "amazon": {"mode": "a_plus_modules", "width": 970, "format": "jpg", "max_file_mb": 2},
    "xiaohongshu": {"mode": "gallery_and_long_preview", "width": 1242, "format": "jpg", "max_file_mb": 3},
    "temu": {"mode": "gallery_cards", "width": 1200, "format": "jpg", "max_file_mb": None},
}


def write_json(path: Path, data: dict) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def create_product_photo(path: Path) -> None:
    image = Image.new("RGB", (1400, 1400), "#EEE9E1")
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((480, 180, 920, 1160), radius=130, fill="#E6D9C8", outline="#5E5144", width=12)
    draw.rounded_rectangle((560, 80, 840, 270), radius=52, fill="#5E5144")
    draw.ellipse((620, 410, 780, 570), fill="#B87951")
    draw.rounded_rectangle((565, 720, 835, 790), radius=28, fill="#5E5144")
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, quality=95)


def make_spec(platform: str, settings: dict, photo: Path) -> dict:
    width = settings["width"]
    compact = platform == "amazon"
    heights = [600 if compact else 760, 620, 620, 620, 640, 600]
    layouts = ["image-full", "image-right", "image-left", "cards", "steps", "closing"]
    titles = [
        "随身鲜榨，从一杯开始" if platform != "amazon" else "Fresh Blending, Made Portable",
        "简洁杯身，握持自然" if platform != "amazon" else "A Clean, Portable Form",
        "可见结构，操作直观" if platform != "amazon" else "Visible, Straightforward Controls",
        "融入通勤与日常" if platform != "amazon" else "Designed for Everyday Routines",
        "三步完成日常使用" if platform != "amazon" else "A Simple Three-Step Routine",
        "把轻松的一杯带在身边" if platform != "amazon" else "Bring a Better Routine With You",
    ]
    modules = []
    for index, title in enumerate(titles):
        compact_card = index in {3, 4}
        modules.append(
            {
                "id": ["hero", "form", "control", "scene", "steps", "closing"][index],
                "type": ["hero", "feature", "detail", "scene", "steps", "closing"][index],
                "title": title,
                "subtitle": "" if compact_card else ("Portable blender concept based only on visible product form." if platform == "amazon" else "仅表达图片中可见的便携杯形态"),
                "body": "" if compact_card else ("Seller-confirmed technical specifications are still required." if platform == "amazon" else "容量、功率、材质与充电参数需由商家补充后才能发布。"),
                "bullets": (["日常场景", "动作清晰"] if compact_card else ["杯形轮廓清晰", "按钮位置可见"]) if platform != "amazon" else ["Visible cup form"],
                "layout": layouts[index],
                "height": heights[index],
                "background_image": str(photo),
                "overlay": "gradient-dark" if index in {0, 5} else "none",
                "text_mode": "overlay" if index in {0, 5} else "panel",
                "text_align": "left",
                "facts": ["product-form", "visible-control"],
            }
        )
    return {
        "version": "1.0",
        "platform": platform,
        "product_name": "便携式无线榨汁杯",
        "locale": "en-US" if platform in {"amazon", "temu"} else "zh-CN",
        "product_images": [str(photo)],
        "output": {
            "mode": settings["mode"],
            "width": width,
            "format": settings["format"],
            "quality": 88,
            "max_file_mb": settings["max_file_mb"],
            "long_preview": True,
        },
        "style": {
            "palette": {
                "background": "#EEE9E1",
                "surface": "#FAF8F4",
                "primary": "#5E5144",
                "accent": "#B87951",
                "text": "#211C18",
                "muted": "#786F67",
            },
            "font_family": "auto",
            "content_margin": max(42, round(width * 0.07)),
            "corner_radius": max(24, round(width * 0.035)),
        },
        "facts": [
            {"key": "product-form", "value": "portable cup-shaped product", "source": "visible", "publish": True},
            {"key": "visible-control", "value": "one visible front control", "source": "visible", "publish": True},
            {"key": "capacity", "value": "unknown", "source": "unconfirmed", "publish": False},
        ],
        "warnings": ["Test fixture: replace placeholder copy with seller-confirmed facts."],
        "modules": modules,
    }


def run() -> None:
    with tempfile.TemporaryDirectory(prefix="ecommerce-detail-test-") as temp:
        root = Path(temp)
        photo = root / "product.jpg"
        create_product_photo(photo)
        results = {}

        for platform, settings in PLATFORMS.items():
            case_dir = root / platform
            spec_path = case_dir / "source-page-spec.json"
            output_dir = case_dir / "output"
            case_dir.mkdir(parents=True)
            spec = make_spec(platform, settings, photo)
            write_json(spec_path, spec)
            manifest = compose(spec_path, None, output_dir)
            errors, warnings = validate(spec_path, output_dir)
            if errors:
                raise AssertionError(f"{platform} validation errors: {errors}")
            results[platform] = {
                "mode": manifest["mode"],
                "width": manifest["output_width"],
                "warnings": len(warnings),
            }

        if len({item["mode"] for item in results.values()}) != len(PLATFORMS):
            raise AssertionError("Platform modes are not distinct")
        if len({item["width"] for item in results.values()}) != len(PLATFORMS):
            raise AssertionError("Platform output widths are not distinct")

        bad_spec = make_spec("taobao-tmall", PLATFORMS["taobao-tmall"], photo)
        bad_spec["facts"][2]["publish"] = True
        bad_spec["modules"][0]["facts"].append("capacity")
        try:
            validate_spec(bad_spec)
        except SpecError:
            pass
        else:
            raise AssertionError("Unconfirmed publishable fact was not rejected")

        missing_required = copy.deepcopy(bad_spec)
        missing_required.pop("platform")
        try:
            validate_spec(missing_required)
        except SpecError:
            pass
        else:
            raise AssertionError("Missing required input was not rejected")

        overflow_spec = make_spec("taobao-tmall", PLATFORMS["taobao-tmall"], photo)
        overflow_spec["modules"][0]["title"] = "这是一段必须被验证器识别而不能悄悄缩小的超长详情页标题" * 18
        overflow_spec["modules"][0]["height"] = 400
        overflow_case = root / "overflow"
        overflow_case.mkdir()
        overflow_spec_path = overflow_case / "source-page-spec.json"
        overflow_output = overflow_case / "output"
        write_json(overflow_spec_path, overflow_spec)
        compose(overflow_spec_path, None, overflow_output)
        overflow_errors, _ = validate(overflow_spec_path, overflow_output)
        if not any("text overflow" in error for error in overflow_errors):
            raise AssertionError("Long-copy overflow was not rejected")

        print(json.dumps(results, ensure_ascii=False, indent=2))
        print("Pipeline regression tests passed.")


if __name__ == "__main__":
    run()
