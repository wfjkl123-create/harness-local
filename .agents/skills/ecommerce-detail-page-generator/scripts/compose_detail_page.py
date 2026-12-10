#!/usr/bin/env python3
"""Compose exact-copy e-commerce detail-page modules from a page specification."""

from __future__ import annotations

import argparse
import json
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps


FONT_CANDIDATES = {
    "cjk_bold": [
        "/System/Library/Fonts/STHeiti Medium.ttc",
        "/System/Library/Fonts/Hiragino Sans GB.ttc",
        "/System/Library/Fonts/PingFang.ttc",
        "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
    ],
    "cjk_regular": [
        "/System/Library/Fonts/STHeiti Light.ttc",
        "/System/Library/Fonts/Hiragino Sans GB.ttc",
        "/System/Library/Fonts/PingFang.ttc",
        "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
    ],
    "latin_bold": [
        "/System/Library/Fonts/HelveticaNeue.ttc",
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/System/Library/Fonts/Supplemental/Arial.ttf",
    ],
    "latin_regular": [
        "/System/Library/Fonts/HelveticaNeue.ttc",
        "/System/Library/Fonts/Supplemental/Arial.ttf",
    ],
}


class SpecError(ValueError):
    pass


def read_json(path: Path) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError as exc:
        raise SpecError(f"File not found: {path}") from exc
    except json.JSONDecodeError as exc:
        raise SpecError(f"Invalid JSON in {path}: {exc}") from exc


def color(value: str, alpha: int | None = None) -> tuple[int, ...]:
    value = value.lstrip("#")
    if len(value) != 6:
        raise SpecError(f"Invalid color: #{value}")
    rgb = tuple(int(value[index : index + 2], 16) for index in (0, 2, 4))
    return rgb if alpha is None else rgb + (alpha,)


def blend(a: tuple[int, int, int], b: tuple[int, int, int], amount: float) -> tuple[int, int, int]:
    return tuple(round(a[i] * (1 - amount) + b[i] * amount) for i in range(3))


def has_cjk(text: str) -> bool:
    return any("\u3400" <= char <= "\u9fff" for char in text)


def load_font(size: int, bold: bool, locale: str) -> ImageFont.FreeTypeFont:
    family = ("cjk_" if locale.lower().startswith(("zh", "ja", "ko")) else "latin_") + (
        "bold" if bold else "regular"
    )
    for candidate in FONT_CANDIDATES[family]:
        path = Path(candidate)
        if not path.exists():
            continue
        try:
            return ImageFont.truetype(str(path), size=max(8, size))
        except OSError:
            continue
    return ImageFont.load_default(size=max(8, size))


def wrap_paragraph(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.FreeTypeFont, max_width: int) -> list[str]:
    if not text:
        return []
    if has_cjk(text):
        tokens = list(text)
        separator = ""
    else:
        tokens = text.split()
        separator = " "
    lines: list[str] = []
    current = ""
    for token in tokens:
        candidate = token if not current else f"{current}{separator}{token}"
        if draw.textlength(candidate, font=font) <= max_width or not current:
            current = candidate
        else:
            lines.append(current)
            current = token
    if current:
        lines.append(current)
    return lines


def wrap_text(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.FreeTypeFont, max_width: int) -> str:
    lines: list[str] = []
    for paragraph in (text or "").splitlines():
        if not paragraph:
            lines.append("")
            continue
        lines.extend(wrap_paragraph(draw, paragraph, font, max_width))
    return "\n".join(lines)


def fit_text(
    draw: ImageDraw.ImageDraw,
    text: str,
    locale: str,
    max_width: int,
    max_height: int,
    start_size: int,
    min_size: int,
    bold: bool,
    spacing_ratio: float = 0.28,
) -> tuple[ImageFont.FreeTypeFont, str, int, bool]:
    if not text:
        font = load_font(start_size, bold, locale)
        return font, "", max(2, round(start_size * spacing_ratio)), False
    for size in range(start_size, min_size - 1, -2):
        font = load_font(size, bold, locale)
        wrapped = wrap_text(draw, text, font, max_width)
        spacing = max(2, round(size * spacing_ratio))
        box = draw.multiline_textbbox((0, 0), wrapped, font=font, spacing=spacing)
        if box[2] - box[0] <= max_width and box[3] - box[1] <= max_height:
            return font, wrapped, spacing, False
    font = load_font(min_size, bold, locale)
    wrapped = wrap_text(draw, text, font, max_width)
    spacing = max(2, round(min_size * spacing_ratio))
    box = draw.multiline_textbbox((0, 0), wrapped, font=font, spacing=spacing)
    overflow = box[2] - box[0] > max_width or box[3] - box[1] > max_height
    return font, wrapped, spacing, overflow


def gradient_image(size: tuple[int, int], start: tuple[int, int, int], end: tuple[int, int, int]) -> Image.Image:
    width, height = size
    image = Image.new("RGB", size, start)
    draw = ImageDraw.Draw(image)
    for y in range(height):
        amount = y / max(1, height - 1)
        draw.line((0, y, width, y), fill=blend(start, end, amount))
    return image


def resolve_asset(path_value: str | None, spec_dir: Path) -> Path | None:
    if not path_value:
        return None
    path = Path(path_value).expanduser()
    return path if path.is_absolute() else (spec_dir / path).resolve()


def crop_fill(image: Image.Image, size: tuple[int, int]) -> Image.Image:
    return ImageOps.fit(image.convert("RGB"), size, method=Image.Resampling.LANCZOS, centering=(0.5, 0.5))


def rounded_mask(size: tuple[int, int], radius: int) -> Image.Image:
    mask = Image.new("L", size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size[0], size[1]), radius=radius, fill=255)
    return mask


def paste_rounded(canvas: Image.Image, image: Image.Image, box: tuple[int, int, int, int], radius: int) -> None:
    x0, y0, x1, y1 = box
    fitted = crop_fill(image, (x1 - x0, y1 - y0))
    canvas.paste(fitted, (x0, y0), rounded_mask(fitted.size, radius))


def add_overlay(image: Image.Image, mode: str, palette: dict) -> Image.Image:
    if mode == "none":
        return image
    result = image.convert("RGBA")
    width, height = result.size
    overlay = Image.new("RGBA", result.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay, "RGBA")
    if mode in {"dark", "light"}:
        fill = (0, 0, 0, 108) if mode == "dark" else (255, 255, 255, 150)
        draw.rectangle((0, 0, width, height), fill=fill)
    else:
        dark = mode == "gradient-dark"
        base = (0, 0, 0) if dark else (255, 255, 255)
        for x in range(width):
            alpha = round(210 * (1 - x / max(1, width - 1)) ** 1.7)
            draw.line((x, 0, x, height), fill=base + (alpha,))
    return Image.alpha_composite(result, overlay).convert("RGB")


def draw_abstract_background(size: tuple[int, int], palette: dict, seed: int) -> Image.Image:
    background = color(palette["background"])
    surface = color(palette["surface"])
    primary = color(palette["primary"])
    accent = color(palette["accent"])
    image = gradient_image(size, blend(background, surface, 0.15), blend(background, primary, 0.14))
    overlay = Image.new("RGBA", size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay, "RGBA")
    width, height = size
    radius = max(width, height) // 3
    positions = [
        (-radius // 3 + seed * 7 % 100, -radius // 4, primary),
        (width - radius + seed * 11 % 120, height // 2, accent),
    ]
    for x, y, fill in positions:
        draw.ellipse((x, y, x + radius, y + radius), fill=fill + (45,))
    overlay = overlay.filter(ImageFilter.GaussianBlur(max(12, width // 30)))
    return Image.alpha_composite(image.convert("RGBA"), overlay).convert("RGB")


def validate_spec(spec: dict) -> None:
    required = ["version", "platform", "product_name", "locale", "output", "style", "facts", "modules"]
    missing = [key for key in required if key not in spec]
    if missing:
        raise SpecError(f"Missing required page-spec keys: {', '.join(missing)}")
    if spec["version"] != "1.0":
        raise SpecError("Only page-spec version 1.0 is supported")
    modules = spec["modules"]
    if not 6 <= len(modules) <= 10:
        raise SpecError("Page spec must contain 6-10 modules")
    ids = [module.get("id") for module in modules]
    if len(ids) != len(set(ids)):
        raise SpecError("Module ids must be unique")
    facts = {fact.get("key"): fact for fact in spec["facts"]}
    for fact in spec["facts"]:
        if fact.get("source") == "unconfirmed" and fact.get("publish"):
            raise SpecError(f"Unconfirmed fact cannot be published: {fact.get('key')}")
    for module in modules:
        for key in module.get("facts", []):
            fact = facts.get(key)
            if fact is None:
                raise SpecError(f"Module {module.get('id')} references missing fact: {key}")
            if fact.get("source") == "unconfirmed" or not fact.get("publish"):
                raise SpecError(f"Module {module.get('id')} references unpublished fact: {key}")
        if int(module.get("height", 0)) < 400:
            raise SpecError(f"Module {module.get('id')} height must be at least 400")


def alignment(value: str) -> str:
    return value if value in {"left", "center", "right"} else "left"


def draw_badge(
    image: Image.Image,
    draw: ImageDraw.ImageDraw,
    text: str,
    x: int,
    y: int,
    max_width: int,
    locale: str,
    palette: dict,
) -> int:
    if not text:
        return y
    font, wrapped, spacing, _ = fit_text(draw, text, locale, max_width - 36, 80, 24, 16, True)
    box = draw.multiline_textbbox((0, 0), wrapped, font=font, spacing=spacing)
    width = min(max_width, box[2] - box[0] + 36)
    height = box[3] - box[1] + 22
    draw.rounded_rectangle((x, y, x + width, y + height), radius=height // 2, fill=color(palette["accent"]))
    draw.multiline_text((x + 18, y + 9), wrapped, font=font, fill=color(palette["text"]), spacing=spacing)
    return y + height + 18


def draw_text_block(
    image: Image.Image,
    box: tuple[int, int, int, int],
    module: dict,
    spec: dict,
    text_color: tuple[int, int, int],
    accent_color: tuple[int, int, int],
) -> list[str]:
    x0, y0, x1, y1 = box
    width = x1 - x0
    height = y1 - y0
    draw = ImageDraw.Draw(image)
    locale = spec["locale"]
    align = alignment(module.get("text_align", "left"))
    overflows: list[str] = []
    cursor = y0

    badge = module.get("badge", "")
    cursor = draw_badge(image, draw, badge, x0, cursor, width, locale, spec["style"]["palette"])

    eyebrow = module.get("eyebrow", "")
    if eyebrow:
        font, wrapped, spacing, overflow = fit_text(
            draw, eyebrow, locale, width, round(height * 0.12), max(18, round(width * 0.035)), 14, True
        )
        draw.multiline_text((x0, cursor), wrapped, font=font, fill=accent_color, spacing=spacing, align=align)
        box_height = draw.multiline_textbbox((0, 0), wrapped, font=font, spacing=spacing)[3]
        cursor += box_height + max(10, round(height * 0.025))
        if overflow:
            overflows.append("eyebrow")

    title = module.get("title", "")
    title_height = max(80, round(height * 0.30))
    font, wrapped, spacing, overflow = fit_text(
        draw, title, locale, width, title_height, max(34, round(width * 0.09)), max(22, round(width * 0.045)), True
    )
    draw.multiline_text((x0, cursor), wrapped, font=font, fill=text_color, spacing=spacing, align=align)
    used = draw.multiline_textbbox((0, 0), wrapped, font=font, spacing=spacing)[3] if wrapped else 0
    cursor += used + max(14, round(height * 0.025))
    if overflow:
        overflows.append("title")

    subtitle = module.get("subtitle", "")
    if subtitle:
        available = max(60, round(height * 0.15))
        font, wrapped, spacing, overflow = fit_text(
            draw, subtitle, locale, width, available, max(24, round(width * 0.045)), max(17, round(width * 0.03)), True
        )
        draw.multiline_text((x0, cursor), wrapped, font=font, fill=text_color, spacing=spacing, align=align)
        used = draw.multiline_textbbox((0, 0), wrapped, font=font, spacing=spacing)[3]
        cursor += used + max(12, round(height * 0.02))
        if overflow:
            overflows.append("subtitle")

    body = module.get("body", "")
    if body:
        available = max(80, y1 - cursor - round(height * 0.22))
        font, wrapped, spacing, overflow = fit_text(
            draw, body, locale, width, available, max(19, round(width * 0.032)), max(14, round(width * 0.024)), False
        )
        draw.multiline_text((x0, cursor), wrapped, font=font, fill=text_color, spacing=spacing, align=align)
        used = draw.multiline_textbbox((0, 0), wrapped, font=font, spacing=spacing)[3]
        cursor += used + max(12, round(height * 0.022))
        if overflow:
            overflows.append("body")

    bullets = module.get("bullets", [])
    if bullets:
        bullet_size = max(17, round(width * 0.029))
        bullet_font = load_font(bullet_size, False, locale)
        line_gap = max(10, round(bullet_size * 0.65))
        for index, item in enumerate(bullets):
            remaining = y1 - cursor
            if remaining < bullet_size * 1.5:
                overflows.append(f"bullet-{index + 1}")
                break
            marker_x = x0 + 5
            marker_y = cursor + bullet_size // 2
            draw.ellipse(
                (marker_x, marker_y, marker_x + max(7, bullet_size // 3), marker_y + max(7, bullet_size // 3)),
                fill=accent_color,
            )
            text_x = x0 + max(24, bullet_size)
            wrapped = wrap_text(draw, item, bullet_font, max(20, width - (text_x - x0)))
            text_box = draw.multiline_textbbox((0, 0), wrapped, font=bullet_font, spacing=round(bullet_size * 0.35))
            text_height = text_box[3] - text_box[1]
            if text_height > remaining:
                overflows.append(f"bullet-{index + 1}")
                break
            draw.multiline_text(
                (text_x, cursor),
                wrapped,
                font=bullet_font,
                fill=text_color,
                spacing=round(bullet_size * 0.35),
            )
            cursor += text_height + line_gap

    footnote = module.get("footnote", "")
    if footnote:
        foot_font = load_font(max(13, round(width * 0.021)), False, locale)
        wrapped = wrap_text(draw, footnote, foot_font, width)
        foot_box = draw.multiline_textbbox((0, 0), wrapped, font=foot_font, spacing=5)
        foot_height = foot_box[3] - foot_box[1]
        foot_y = y1 - foot_height
        if foot_y < cursor:
            overflows.append("footnote")
        draw.multiline_text((x0, max(cursor, foot_y)), wrapped, font=foot_font, fill=blend(text_color, color(spec["style"]["palette"]["muted"]), 0.55), spacing=5)

    return overflows


def render_module(module: dict, spec: dict, spec_dir: Path, index: int) -> tuple[Image.Image, dict]:
    width = int(spec["output"]["width"])
    height = int(module["height"])
    palette = spec["style"]["palette"]
    margin = min(int(spec["style"]["content_margin"]), width // 4)
    radius = int(spec["style"]["corner_radius"])
    background_path = resolve_asset(module.get("background_image"), spec_dir)
    source_exists = bool(background_path and background_path.exists())
    source_image = Image.open(background_path).convert("RGB") if source_exists else None
    base = draw_abstract_background((width, height), palette, index)
    layout = module.get("layout", "image-full")
    text_mode = module.get("text_mode", "panel")
    overlay = module.get("overlay", "none")
    text_box: tuple[int, int, int, int] | None = None
    text_color = color(palette["text"])
    accent = color(palette["accent"])

    if layout in {"image-full", "closing", "photo-only"}:
        if source_image:
            base = crop_fill(source_image, (width, height))
        base = add_overlay(base, overlay, palette)
        if text_mode != "none" and layout != "photo-only":
            text_width = width - margin * 2
            if module.get("text_align") == "center" or layout == "closing":
                text_box = (margin, margin, width - margin, height - margin)
            else:
                text_box = (margin, margin, margin + round(text_width * 0.68), height - margin)
            text_color = (247, 247, 244) if overlay in {"dark", "gradient-dark"} else color(palette["text"])
    elif layout in {"image-left", "image-right", "split"}:
        image_width = round(width * 0.53)
        gutter = max(12, margin // 3)
        if layout == "image-left":
            image_box = (0, 0, image_width, height)
            text_box = (image_width + margin, margin, width - margin, height - margin)
        else:
            image_box = (width - image_width, 0, width, height)
            text_box = (margin, margin, width - image_width - margin, height - margin)
        if source_image:
            paste_rounded(base, source_image, image_box, 0 if layout != "split" else radius)
        else:
            placeholder = draw_abstract_background((image_box[2] - image_box[0], height), palette, index + 20)
            base.paste(placeholder, (image_box[0], 0))
        if layout == "split":
            draw = ImageDraw.Draw(base)
            draw.rounded_rectangle(
                (text_box[0] - gutter, text_box[1] - gutter, text_box[2] + gutter, text_box[3] + gutter),
                radius=radius,
                fill=color(palette["surface"]),
            )
    elif layout in {"cards", "steps", "specs"}:
        image_height = round(height * (0.42 if layout != "specs" else 0.34))
        if source_image:
            base.paste(crop_fill(source_image, (width, image_height)), (0, 0))
        else:
            base.paste(draw_abstract_background((width, image_height), palette, index + 30), (0, 0))
        panel_top = image_height - max(0, radius)
        draw = ImageDraw.Draw(base)
        draw.rounded_rectangle((margin // 2, panel_top, width - margin // 2, height + radius), radius=radius, fill=color(palette["surface"]))
        text_box = (margin, panel_top + margin, width - margin, height - margin)
    else:
        raise SpecError(f"Unsupported layout: {layout}")

    overflows: list[str] = []
    if text_mode != "none" and text_box is not None:
        overflows = draw_text_block(base, text_box, module, spec, text_color, accent)

    meta = {
        "id": module["id"],
        "type": module["type"],
        "layout": layout,
        "text_mode": text_mode,
        "text_overflow": overflows,
        "background_image": str(background_path) if background_path else None,
        "background_found": source_exists,
        "preview_only": bool(module.get("preview_only", False)),
    }
    return base, meta


def save_image(
    image: Image.Image,
    path: Path,
    output_format: str,
    quality: int,
    max_file_mb: float | None,
) -> tuple[int | None, int, bool]:
    path.parent.mkdir(parents=True, exist_ok=True)
    output_format = output_format.lower()
    if output_format in {"jpg", "jpeg"}:
        used_quality = quality
        limit_bytes = round(max_file_mb * 1024 * 1024) if max_file_mb else None
        while True:
            image.convert("RGB").save(path, format="JPEG", quality=used_quality, optimize=True, progressive=True)
            size_bytes = path.stat().st_size
            if not limit_bytes or size_bytes <= limit_bytes or used_quality <= 60:
                return used_quality, size_bytes, not limit_bytes or size_bytes <= limit_bytes
            used_quality -= 4
    image.save(path, format="PNG", optimize=True)
    size_bytes = path.stat().st_size
    limit_bytes = round(max_file_mb * 1024 * 1024) if max_file_mb else None
    return None, size_bytes, not limit_bytes or size_bytes <= limit_bytes


def build_copy_markdown(spec: dict) -> str:
    lines = [f"# {spec['product_name']}", "", f"- Platform: `{spec['platform']}`", f"- Locale: `{spec['locale']}`", ""]
    for index, module in enumerate(spec["modules"], start=1):
        lines.extend([f"## {index:02d}. {module.get('title', '')}", ""])
        if module.get("eyebrow"):
            lines.append(f"**{module['eyebrow']}**")
        if module.get("subtitle"):
            lines.extend(["", module["subtitle"]])
        if module.get("body"):
            lines.extend(["", module["body"]])
        for bullet in module.get("bullets", []):
            lines.append(f"- {bullet}")
        if module.get("footnote"):
            lines.extend(["", f"> {module['footnote']}"])
        if module.get("text_mode") == "none":
            lines.extend(["", "_Copy is delivered separately because this platform profile uses text-free listing images._"])
        lines.append("")
    return "\n".join(lines).rstrip() + "\n"


def write_json(path: Path, data: dict) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def compose(spec_path: Path, brief_path: Path | None, output_dir: Path) -> dict:
    spec_path = spec_path.resolve()
    spec = read_json(spec_path)
    validate_spec(spec)
    output_dir.mkdir(parents=True, exist_ok=True)
    modules_dir = output_dir / "modules"
    modules_dir.mkdir(parents=True, exist_ok=True)

    copied_spec = output_dir / "page-spec.json"
    shutil.copy2(spec_path, copied_spec)
    if brief_path:
        shutil.copy2(brief_path.resolve(), output_dir / "brief.json")
    else:
        derived_brief = {
            "platform": spec["platform"],
            "product_name": spec["product_name"],
            "locale": spec["locale"],
            "product_images": spec.get("product_images", []),
            "facts": spec["facts"],
            "derived": True,
        }
        write_json(output_dir / "brief.json", derived_brief)
    (output_dir / "copy.md").write_text(build_copy_markdown(spec), encoding="utf-8")

    output_format = spec["output"]["format"].lower()
    extension = "jpg" if output_format in {"jpg", "jpeg"} else "png"
    module_records: list[dict] = []
    rendered_images: list[Image.Image] = []
    warnings = list(spec.get("warnings", []))

    for index, module in enumerate(spec["modules"], start=1):
        image, meta = render_module(module, spec, spec_path.parent, index)
        filename = f"{index:02d}-{module['id']}.{extension}"
        path = modules_dir / filename
        used_quality, size_bytes, within_limit = save_image(
            image,
            path,
            output_format,
            int(spec["output"]["quality"]),
            spec["output"].get("max_file_mb"),
        )
        if not meta["background_found"]:
            warnings.append(f"Module {module['id']} used a generated placeholder because its background image was missing.")
        if meta["text_overflow"]:
            warnings.append(f"Module {module['id']} has text overflow: {', '.join(meta['text_overflow'])}.")
        if not within_limit:
            warnings.append(f"Module {module['id']} exceeds the configured file-size limit after compression.")
        meta.update(
            {
                "file": str(path.relative_to(output_dir)),
                "width": image.width,
                "height": image.height,
                "bytes": size_bytes,
                "quality": used_quality,
                "within_file_limit": within_limit,
            }
        )
        module_records.append(meta)
        rendered_images.append(image.convert("RGB"))

    long_path = output_dir / "detail-page-long.jpg"
    if spec["output"].get("long_preview", True):
        total_height = sum(image.height for image in rendered_images)
        long_image = Image.new("RGB", (int(spec["output"]["width"]), total_height), color(spec["style"]["palette"]["background"]))
        y = 0
        for image in rendered_images:
            long_image.paste(image, (0, y))
            y += image.height
        long_image.save(long_path, format="JPEG", quality=min(90, int(spec["output"]["quality"])), optimize=True, progressive=True)

    manifest = {
        "schema_version": "1.0",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "platform": spec["platform"],
        "product_name": spec["product_name"],
        "mode": spec["output"]["mode"],
        "output_width": int(spec["output"]["width"]),
        "module_count": len(module_records),
        "modules": module_records,
        "long_preview": str(long_path.relative_to(output_dir)) if long_path.exists() else None,
        "warnings": sorted(set(warnings)),
        "status": "needs-review" if warnings else "ready-for-review",
    }
    write_json(output_dir / "manifest.json", manifest)
    return manifest


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--spec", required=True, type=Path, help="Path to page-spec.json")
    parser.add_argument("--brief", type=Path, help="Optional path to brief.json")
    parser.add_argument("--output", required=True, type=Path, help="Output directory")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    try:
        manifest = compose(args.spec, args.brief, args.output.resolve())
    except (SpecError, OSError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1
    print(
        f"Composed {manifest['module_count']} modules for {manifest['platform']} "
        f"at {args.output.resolve()} ({manifest['status']})."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
