"""Glyphs for Count, Extract & Filter (cyan, 9)."""

from .template import FONT_MONO, FONT_SANS


def extract_patterns(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- # and pattern bars upper-right -->
    <text x="378" y="186" text-anchor="middle" font-family="{FONT_SANS}" font-size="96" font-weight="800" fill="url(#glyphVertTile)">#</text>
    <rect x="334" y="216" width="88" height="18" rx="9" fill="{p['glyph_soft']}" fill-opacity="0.72"/>
    <rect x="350" y="252" width="72" height="18" rx="9" fill="{p['glyph_soft']}" fill-opacity="0.52"/>
    <!-- Magnifying glass with @ inside -->
    <circle cx="222" cy="232" r="102" fill="{p['glyph_tint_fill']}" fill-opacity="{p['glyph_tint_opacity']}" stroke="url(#glyphVertTile)" stroke-width="26"/>
    <path d="M 164 214 A 64 64 0 0 1 222 170" fill="none" stroke="{p['lens_highlight']}" stroke-opacity="0.50" stroke-width="10" stroke-linecap="round"/>
    <line x1="296" y1="306" x2="386" y2="396" stroke="url(#glyphVertTile)" stroke-width="34" stroke-linecap="round"/>
    <text x="222" y="268" text-anchor="middle" font-family="{FONT_SANS}" font-size="112" font-weight="800" fill="url(#glyphVertTile)">@</text>
'''


def inspect_text(p: dict[str, str], theme: str) -> str:
    # Exact user snippet geometry, upgraded onto unified double-bezel + cyan palette
    dot_color = "#0e9c74" if theme == "light" else "#6de7c2"
    return f'''
    <g fill="none" stroke="url(#glyphVertTile)" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="222" cy="222" r="104" fill="{p['glyph_tint_fill']}" fill-opacity="{p['glyph_tint_opacity']}" stroke-width="26"/>
      <path d="M 298 298 L 396 396" stroke-width="34"/>
      <text x="222" y="255" text-anchor="middle" font-family="{FONT_SANS}" font-size="104" font-weight="800" fill="url(#glyphVertTile)" stroke="none">U+</text>
      <circle cx="384" cy="128" r="18" fill="{dot_color}" stroke="none"/>
      <circle cx="342" cy="100" r="10" fill="{dot_color}" stroke="none" opacity="0.82"/>
    </g>
'''


def regex_tester(p: dict[str, str], theme: str) -> str:
    # Exact user snippet geometry, upgraded onto unified double-bezel + cyan palette
    return f'''
    <g fill="none" stroke="url(#glyphVertTile)" stroke-linecap="round" stroke-linejoin="round">
      <path d="M 122 324 L 166 140" stroke-width="28"/>
      <path d="M 346 324 L 390 140" stroke-width="28"/>
      <circle cx="212" cy="268" r="22" fill="url(#glyphVertTile)" stroke="none"/>
      <path d="M 288 182 L 288 262 M 252 202 L 324 242 M 324 202 L 252 242" stroke-width="24"/>
      <rect x="132" y="358" width="248" height="54" rx="27" fill="{p['glyph_tint_fill']}" fill-opacity="0.22" stroke="none"/>
      <path d="M 206 385 L 238 408 L 308 362" stroke="url(#glyphVertTile)" stroke-width="22"/>
    </g>
'''


def count_occurrences(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- 5-bar tally mark -->
    <line x1="112" y1="128" x2="112" y2="254" stroke="url(#glyphVertTile)" stroke-width="22" stroke-linecap="round"/>
    <line x1="154" y1="128" x2="154" y2="254" stroke="url(#glyphVertTile)" stroke-width="22" stroke-linecap="round"/>
    <line x1="196" y1="128" x2="196" y2="254" stroke="url(#glyphVertTile)" stroke-width="22" stroke-linecap="round"/>
    <line x1="238" y1="128" x2="238" y2="254" stroke="url(#glyphVertTile)" stroke-width="22" stroke-linecap="round"/>
    <line x1="88" y1="224" x2="262" y2="154" stroke="{p['bg_mid']}" stroke-width="34" stroke-linecap="round"/>
    <line x1="92" y1="222" x2="258" y2="156" stroke="url(#glyphVertTile)" stroke-width="22" stroke-linecap="round"/>
    <!-- Big 1 -->
    <text x="360" y="236" text-anchor="middle" font-family="{FONT_SANS}" font-size="148" font-weight="800" fill="url(#glyphVertTile)">1</text>
    <!-- Bottom dashed lines -->
    <rect x="92" y="308" width="84" height="22" rx="11" fill="url(#glyphVertTile)"/>
    <rect x="196" y="308" width="64" height="22" rx="11" fill="url(#glyphVertTile)"/>
    <rect x="92" y="356" width="64" height="22" rx="11" fill="url(#glyphVertTile)"/>
    <rect x="176" y="356" width="84" height="22" rx="11" fill="url(#glyphVertTile)"/>
    <!-- Solid badge 2 -->
    <rect x="302" y="286" width="112" height="114" rx="24" fill="url(#glyphVertTile)"/>
    <text x="358" y="376" text-anchor="middle" font-family="{FONT_SANS}" font-size="92" font-weight="800" fill="{p['glyph_cutout']}">2</text>
'''


def match_grep(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- Terminal window -->
    <rect x="82" y="108" width="348" height="296" rx="34" fill="{p['glyph_tint_fill']}" fill-opacity="{p['glyph_tint_opacity']}" stroke="url(#glyphVertTile)" stroke-width="22"/>
    <!-- Solid title bar -->
    <path d="M 82 142 C 82 123, 97 108, 116 108 L 396 108 C 415 108, 430 123, 430 142 L 430 180 L 82 180 Z"
          fill="url(#glyphVertTile)"/>
    <!-- Title bar dots -->
    <circle cx="128" cy="144" r="12" fill="{p['glyph_cutout']}"/>
    <circle cx="170" cy="144" r="12" fill="{p['glyph_cutout']}"/>
    <circle cx="212" cy="144" r="12" fill="{p['glyph_cutout']}"/>
    <!-- Prompt >_ -->
    <polyline points="128,214 172,244 128,274" fill="none" stroke="url(#glyphVertTile)" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>
    <line x1="194" y1="274" x2="242" y2="274" stroke="url(#glyphVertTile)" stroke-width="22" stroke-linecap="round"/>
    <!-- grep label -->
    <text x="278" y="366" text-anchor="middle" font-family="{FONT_MONO}" font-size="78" font-weight="800" fill="url(#glyphVertTile)">grep</text>
'''


def extract_info(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- Document frame -->
    <rect x="94" y="104" width="212" height="304" rx="28" fill="{p['glyph_tint_fill']}" fill-opacity="{p['glyph_tint_opacity']}" stroke="url(#glyphVertTile)" stroke-width="22"/>
    <!-- Solid top header bar inside document -->
    <rect x="130" y="144" width="140" height="44" rx="12" fill="url(#glyphVertTile)"/>
    <rect x="130" y="216" width="140" height="20" rx="10" fill="url(#glyphVertTile)" fill-opacity="0.85"/>
    <rect x="130" y="260" width="108" height="20" rx="10" fill="url(#glyphVertTile)" fill-opacity="0.85"/>
    <rect x="130" y="304" width="140" height="20" rx="10" fill="url(#glyphVertTile)" fill-opacity="0.72"/>
    <rect x="130" y="348" width="90" height="20" rx="10" fill="url(#glyphVertTile)" fill-opacity="0.72"/>
    <!-- Curved extraction arrow breaking out right -->
    <path d="M 226 300 C 254 252, 300 226, 368 226" fill="none" stroke="{p['bg_mid']}" stroke-width="50" stroke-linecap="round"/>
    <path d="M 226 300 C 254 252, 300 226, 368 226" fill="none" stroke="url(#glyphVertTile)" stroke-width="28" stroke-linecap="round"/>
    <polygon points="342,172 428,226 342,280" fill="url(#glyphVertTile)" stroke="url(#glyphVertTile)" stroke-width="10" stroke-linejoin="round"/>
'''


def _funnel_body(p: dict[str, str]) -> str:
    return f'''
    <ellipse cx="222" cy="138" rx="128" ry="38" fill="{p['glyph_cutout']}" stroke="url(#glyphVertTile)" stroke-width="20"/>
    <path d="M 94 140 L 188 264 L 188 378 L 256 344 L 256 264 L 350 140 A 128 38 0 0 1 94 140 Z"
          fill="url(#glyphVertTile)" stroke="url(#glyphVertTile)" stroke-width="12" stroke-linejoin="round"/>
'''


def filter_include(p: dict[str, str], theme: str) -> str:
    return f'''
    {_funnel_body(p)}
    <!-- + badge -->
    <circle cx="348" cy="340" r="82" fill="{p['bg_mid']}"/>
    <circle cx="348" cy="340" r="68" fill="url(#glyphVertTile)"/>
    <line x1="348" y1="306" x2="348" y2="374" stroke="{p['glyph_cutout']}" stroke-width="22" stroke-linecap="round"/>
    <line x1="314" y1="340" x2="382" y2="340" stroke="{p['glyph_cutout']}" stroke-width="22" stroke-linecap="round"/>
'''


def filter_exclude(p: dict[str, str], theme: str) -> str:
    return f'''
    {_funnel_body(p)}
    <!-- - badge -->
    <circle cx="348" cy="340" r="82" fill="{p['bg_mid']}"/>
    <circle cx="348" cy="340" r="68" fill="url(#glyphVertTile)"/>
    <line x1="314" y1="340" x2="382" y2="340" stroke="{p['glyph_cutout']}" stroke-width="22" stroke-linecap="round"/>
'''


def clear_history(p: dict[str, str], theme: str) -> str:
    return f'''
    {_funnel_body(p)}
    <!-- Rewind clock history badge -->
    <circle cx="348" cy="336" r="82" fill="{p['bg_mid']}"/>
    <path d="M 304 294 A 60 60 0 1 1 290 352" fill="none" stroke="url(#glyphVertTile)" stroke-width="18" stroke-linecap="round"/>
    <polyline points="292,268 296,304 332,298" fill="none" stroke="url(#glyphVertTile)" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
    <polyline points="348,302 348,338 376,354" fill="none" stroke="url(#glyphVertTile)" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
'''


GLYPHS = {
    "extract-patterns": ("cyan", extract_patterns),
    "inspect-text": ("cyan", inspect_text),
    "regex-tester": ("cyan", regex_tester),
    "count-occurrences": ("cyan", count_occurrences),
    "match-grep": ("cyan", match_grep),
    "extract-info": ("cyan", extract_info),
    "filter-include": ("cyan", filter_include),
    "filter-exclude": ("cyan", filter_exclude),
    "clear-history": ("cyan", clear_history),
}
