"""Unified double-bezel rounded-square SVG template."""

from .palettes import PALETTES

FONT_SANS = "SF Pro Rounded, SF Pro Display, Helvetica Neue, Arial, sans-serif"
FONT_MONO = "SF Mono, Menlo, Monaco, monospace"


def wrap_svg(palette_name: str, theme: str, inner_glyph_svg: str, extra_defs: str = "") -> str:
    """Wrap inner glyph SVG markup in the double-bezel rounded-square tile."""
    if theme not in PALETTES:
        raise ValueError(f"Unknown theme: {theme!r}")
    if palette_name not in PALETTES[theme]:
        raise ValueError(f"Unknown palette {palette_name!r} for theme {theme!r}")

    p = PALETTES[theme][palette_name]
    return f'''<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="rimGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="{p['rim_top']}"/>
      <stop offset="48%" stop-color="{p['rim_mid']}"/>
      <stop offset="84%" stop-color="{p['rim_low']}"/>
      <stop offset="100%" stop-color="{p['rim_bot']}"/>
    </linearGradient>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="{p['bg_top']}"/>
      <stop offset="50%" stop-color="{p['bg_mid']}"/>
      <stop offset="100%" stop-color="{p['bg_bot']}"/>
    </linearGradient>
    <radialGradient id="bgSheen" cx="50%" cy="6%" r="58%">
      <stop offset="0%" stop-color="{p['sheen']}" stop-opacity="{p['sheen_opacity']}"/>
      <stop offset="100%" stop-color="{p['sheen']}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="glyphGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="{p['glyph_top']}"/>
      <stop offset="52%" stop-color="{p['glyph_mid']}"/>
      <stop offset="100%" stop-color="{p['glyph_bot']}"/>
    </linearGradient>
    <linearGradient id="glyphVertTile" x1="0" y1="88" x2="0" y2="424" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="{p['glyph_top']}"/>
      <stop offset="52%" stop-color="{p['glyph_mid']}"/>
      <stop offset="100%" stop-color="{p['glyph_bot']}"/>
    </linearGradient>
    <filter id="dropShadow" x="-18%" y="-18%" width="136%" height="142%">
      <feDropShadow dx="0" dy="{p['shadow_dy']}" stdDeviation="{p['shadow_std']}" flood-color="{p['shadow_color']}" flood-opacity="{p['shadow_opacity']}"/>
    </filter>
    {extra_defs}
  </defs>

  <!-- Outer bevel rim -->
  <rect x="6" y="6" width="500" height="500" rx="98" fill="url(#rimGrad)"/>
  <!-- Subtle ridge highlight -->
  <rect x="14" y="14" width="484" height="484" rx="90" fill="none" stroke="{p['ridge_color']}" stroke-opacity="{p['ridge_opacity']}" stroke-width="2"/>
  <!-- Outer dark step of recessed groove -->
  <rect x="22" y="22" width="468" height="468" rx="82" fill="#000000" fill-opacity="{p['groove_outer_opacity']}"/>
  <!-- Inner recessed groove shadow -->
  <rect x="24" y="24" width="464" height="464" rx="80" fill="#000000" fill-opacity="{p['groove_inner_opacity']}"/>
  <!-- Inner tile surface -->
  <rect x="28" y="28" width="456" height="456" rx="76" fill="url(#bgGrad)"/>
  <rect x="28" y="28" width="456" height="456" rx="76" fill="url(#bgSheen)"/>

  <!-- Foreground glyph -->
  <g filter="url(#dropShadow)">
    {inner_glyph_svg}
  </g>
</svg>
'''


def sparkle_path(cx: float, cy: float, r_outer: float, r_inner: float = 0.0) -> str:
    """Return SVG path for a crisp 4-point star sparkle."""
    if r_inner <= 0:
        r_inner = r_outer * 0.28
    return (
        f"M {cx:.1f} {cy - r_outer:.1f} "
        f"Q {cx + r_inner * 0.55:.1f} {cy - r_inner * 0.55:.1f} {cx + r_outer:.1f} {cy:.1f} "
        f"Q {cx + r_inner * 0.55:.1f} {cy + r_inner * 0.55:.1f} {cx:.1f} {cy + r_outer:.1f} "
        f"Q {cx - r_inner * 0.55:.1f} {cy + r_inner * 0.55:.1f} {cx - r_outer:.1f} {cy:.1f} "
        f"Q {cx - r_inner * 0.55:.1f} {cy - r_inner * 0.55:.1f} {cx:.1f} {cy - r_outer:.1f} Z"
    )
