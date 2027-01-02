#!/usr/bin/env python3
"""Generate 512x512 Raycast icons and light/dark contact sheets."""

from __future__ import annotations

import argparse
import concurrent.futures
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ASSETS_ICONS_DIR = ROOT / "assets" / "icons"
ICONS_TS_PATH = ROOT / "src" / "lib" / "icons.ts"
TYPES_TS_PATH = ROOT / "src" / "lib" / "types.ts"

# Ensure sibling scripts/icons package is importable when invoked from anywhere.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from icons import ICONS, PALETTES, render_svg  # noqa: E402
from icons.template import wrap_svg  # noqa: E402

EXTENSION_NAME = "extension"


def render_extension_svg(theme: str) -> str:
    """Render the graphite T-shaped adjustable wrench."""
    palette = "graphite"
    cutout = PALETTES[theme][palette]["glyph_cutout"]
    glyph = f'''
    <path d="M101 110h229l43 28h42v33h-70l-27-16h-25v58l29 28h-28v145
             a16 16 0 0 1-16 16h-44a16 16 0 0 1-16-16V180H101
             a16 16 0 0 1-16-16v-38a16 16 0 0 1 16-16z" fill="url(#glyphVertTile)"/>
    <path d="M339 189h76v23l-23 23h-64l-16-16z" fill="url(#glyphVertTile)"/>
    <path d="M243 218h27m-27 21h27m-27 21h27"
          stroke="{cutout}" stroke-width="9" stroke-linecap="round"/>
    '''
    return wrap_svg(palette, theme, glyph)


def find_rsvg_convert() -> str:
    found = shutil.which("rsvg-convert")
    if found:
        return found
    fallback = "/opt/homebrew/bin/rsvg-convert"
    if os.path.exists(fallback):
        return fallback
    raise RuntimeError("rsvg-convert not found on PATH or at /opt/homebrew/bin/rsvg-convert")


def collect_referenced_icon_names() -> set[str]:
    names: set[str] = {"pipelines", "recent-outputs"}
    pattern = re.compile(r'"icons/([a-z0-9-]+)\.png"')
    for path in (ICONS_TS_PATH, TYPES_TS_PATH):
        text = path.read_text(encoding="utf-8")
        names.update(pattern.findall(text))
    return names


def check_parity() -> int:
    referenced = collect_referenced_icon_names()
    defined = set(ICONS.keys())
    missing = sorted(referenced - defined)
    extra = sorted(defined - referenced)
    if missing or extra:
        if missing:
            print(f"Missing icon definitions ({len(missing)}): {', '.join(missing)}", file=sys.stderr)
        if extra:
            print(f"Extra icon definitions ({len(extra)}): {', '.join(extra)}", file=sys.stderr)
        return 1
    print(f"OK: {len(defined)} icon definitions match repository references 1:1.")
    return 0


def render_one(rsvg_bin: str, tmp_dir: Path, name: str, theme: str) -> str:
    suffix = "@dark.png" if theme == "dark" else ".png"
    svg_path = tmp_dir / f"{name}-{theme}.svg"
    png_path = (ROOT / "assets" / f"icon{suffix}" if name == EXTENSION_NAME
                else ASSETS_ICONS_DIR / f"{name}{suffix}")
    svg_path.write_text(render_extension_svg(theme) if name == EXTENSION_NAME else render_svg(name, theme), encoding="utf-8")
    subprocess.run(
        [rsvg_bin, "-w", "512", "-h", "512", str(svg_path), "-o", str(png_path)],
        check=True,
    )
    return f"{name}{suffix}"


def build_contact_sheet(out_path: Path, theme: str, cols: int = 9, cell: int = 128) -> None:
    from PIL import Image, ImageDraw

    suffix = "@dark.png" if theme == "dark" else ".png"
    bg_color = (28, 28, 32, 255) if theme == "dark" else (236, 238, 242, 255)
    label_color = (235, 235, 240, 255) if theme == "dark" else (32, 36, 44, 255)

    names = [EXTENSION_NAME, *sorted(ICONS.keys())]
    pad, lh = 12, 22
    rows = (len(names) + cols - 1) // cols
    width = cols * (cell + pad) + pad
    height = rows * (cell + lh + pad) + pad

    canvas = Image.new("RGBA", (width, height), bg_color)
    draw = ImageDraw.Draw(canvas)
    for idx, name in enumerate(names):
        r, c = divmod(idx, cols)
        x = pad + c * (cell + pad)
        y = pad + r * (cell + lh + pad)
        img_path = (ROOT / "assets" / f"icon{suffix}" if name == EXTENSION_NAME
                    else ASSETS_ICONS_DIR / f"{name}{suffix}")
        if not img_path.exists():
            continue
        im = Image.open(img_path).convert("RGBA").resize((cell, cell), Image.Resampling.LANCZOS)
        canvas.alpha_composite(im, (x, y))
        draw.text((x + 2, y + cell + 3), name, fill=label_color)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path)
    print(f"Saved contact sheet: {out_path} ({len(names)} icons, {width}x{height})")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--only", nargs="+", metavar="NAME", help="Regenerate only the specified icon names")
    parser.add_argument(
        "--theme",
        choices=("light", "dark", "both"),
        default="both",
        help="Which theme variant(s) to render (default: both)",
    )
    parser.add_argument("--sheet", metavar="DIR", default=str(ROOT / "icon-sheets"), help="Directory for contact sheets (default: icon-sheets)")
    parser.add_argument("--check", action="store_true", help="Verify icon definitions match repo references 1:1")
    return parser.parse_args()


def main() -> int:
    args = parse_args()

    if args.check:
        return check_parity()

    if args.only:
        unknown = [n for n in args.only if n not in ICONS and n != EXTENSION_NAME]
        if unknown:
            print(f"Unknown icon name(s): {', '.join(unknown)}", file=sys.stderr)
            return 1
        target_names = args.only
    else:
        target_names = [EXTENSION_NAME, *sorted(ICONS.keys())]

    themes = ("light", "dark") if args.theme == "both" else (args.theme,)
    rsvg_bin = find_rsvg_convert()
    ASSETS_ICONS_DIR.mkdir(parents=True, exist_ok=True)

    jobs = [(name, theme) for name in target_names for theme in themes]
    with tempfile.TemporaryDirectory(prefix="tpt-icons-") as tmp:
        tmp_dir = Path(tmp)
        max_workers = min(8, os.cpu_count() or 4)
        with concurrent.futures.ThreadPoolExecutor(max_workers=max_workers) as pool:
            futures = [pool.submit(render_one, rsvg_bin, tmp_dir, name, theme) for name, theme in jobs]
            for fut in concurrent.futures.as_completed(futures):
                fut.result()

    print(f"Generated {len(jobs)} PNG icon file(s) ({len(target_names)} icons x {len(themes)} theme(s)).")

    sheet_dir = Path(args.sheet)
    for theme in themes:
        build_contact_sheet(sheet_dir / f"icons-{theme}.png", theme)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
