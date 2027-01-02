"""Unified icon registry and SVG rendering entrypoint."""

from . import (
    glyphs_convert,
    glyphs_count_extract_filter,
    glyphs_encode,
    glyphs_format_sanitize,
    glyphs_generate_slots,
    glyphs_sort_case,
)
from .palettes import PALETTES
from .template import wrap_svg

_MODULES = [
    glyphs_sort_case,
    glyphs_convert,
    glyphs_count_extract_filter,
    glyphs_format_sanitize,
    glyphs_encode,
    glyphs_generate_slots,
]

ICONS: dict[str, tuple[str, object]] = {}
for _mod in _MODULES:
    for _name, _spec in _mod.GLYPHS.items():
        if _name in ICONS:
            raise ValueError(f"Duplicate icon definition: {_name}")
        ICONS[_name] = _spec

if len(ICONS) != 74:
    raise AssertionError(f"Expected 74 icons, got {len(ICONS)}")


def render_svg(name: str, theme: str) -> str:
    """Render the full 512x512 SVG for a given icon name and theme ('light' or 'dark')."""
    palette_name, glyph_fn = ICONS[name]
    p = PALETTES[theme][palette_name]
    return wrap_svg(palette_name, theme, glyph_fn(p, theme))


__all__ = ["ICONS", "PALETTES", "render_svg"]
