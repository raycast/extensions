"""Glyphs for Format, Join/Split & Trim/Sanitize (sky, 16)."""

from .template import FONT_MONO, FONT_SANS


def find_replace(p: dict[str, str], theme: str) -> str:
    return f'''
    <circle cx="206" cy="174" r="80" fill="{p['glyph_tint_fill']}" fill-opacity="{p['glyph_tint_opacity']}" stroke="url(#glyphVertTile)" stroke-width="26"/>
    <path d="M 158 159 A 50 50 0 0 1 206 124" fill="none" stroke="{p['lens_highlight']}" stroke-opacity="{p['lens_highlight_opacity']}" stroke-width="11" stroke-linecap="round"/>
    <path d="M 263 231 L 307 275" stroke="url(#glyphVertTile)" stroke-width="30" stroke-linecap="round"/>
    <text x="206" y="406" text-anchor="middle" font-family="{FONT_SANS}" font-size="132" font-weight="800" fill="url(#glyphVertTile)">R</text>
    <path d="M 351 244 C 416 259 417 344 321 356 M 344 329 L 317 356 L 348 375"
          fill="none" stroke="url(#glyphVertTile)" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"/>
'''


def lines_to_list(p: dict[str, str], theme: str) -> str:
    # Exact user snippet geometry, upgraded onto unified double-bezel + sky palette
    return f'''
    <g fill="none" stroke="url(#glyphVertTile)" stroke-linecap="round" stroke-linejoin="round">
      <path d="M 96 130 L 210 130 M 96 196 L 182 196 M 96 262 L 210 262" stroke-width="26"/>
      <path d="M 244 196 L 318 196 M 286 164 L 322 196 L 286 228" stroke-width="24"/>
      <path d="M 384 120 L 358 120 L 358 272 L 384 272" stroke-width="22"/>
      <path d="M 412 120 L 436 120 L 436 272 L 412 272" stroke-width="22" opacity="0.72"/>
      <text x="256" y="388" text-anchor="middle" font-family="{FONT_MONO}" font-size="68" font-weight="800" fill="url(#glyphVertTile)" stroke="none">('a','b')</text>
    </g>
'''


def redact_obfuscate(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- Eye outline -->
    <path d="M 88 228 C 134 138, 378 138, 424 228 C 378 318, 134 318, 88 228 Z"
          fill="{p['glyph_tint_fill']}" fill-opacity="{p['glyph_tint_opacity']}" stroke="url(#glyphVertTile)" stroke-width="24" stroke-linejoin="round"/>
    <!-- Pupil -->
    <circle cx="256" cy="228" r="46" fill="url(#glyphVertTile)"/>
    <circle cx="256" cy="228" r="18" fill="{p['glyph_cutout']}"/>
    <!-- Diagonal strike with background clearance -->
    <line x1="126" y1="336" x2="386" y2="120" stroke="{p['bg_mid']}" stroke-width="48" stroke-linecap="round"/>
    <line x1="126" y1="336" x2="386" y2="120" stroke="url(#glyphVertTile)" stroke-width="24" stroke-linecap="round"/>
    <!-- 4-segment redaction bar -->
    <rect x="92" y="366" width="76" height="24" rx="12" fill="url(#glyphVertTile)"/>
    <rect x="180" y="366" width="66" height="24" rx="12" fill="url(#glyphVertTile)" fill-opacity="0.62"/>
    <rect x="258" y="366" width="78" height="24" rx="12" fill="url(#glyphVertTile)"/>
    <rect x="348" y="366" width="72" height="24" rx="12" fill="url(#glyphVertTile)" fill-opacity="0.62"/>
'''


def toggle_quotes(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- Top-left single quote badge -->
    <rect x="88" y="96" width="142" height="142" rx="34" fill="url(#glyphVertTile)"/>
    <text x="159" y="259" text-anchor="middle" font-family="Georgia, serif" font-size="188" font-weight="700" fill="{p['glyph_cutout']}">&#8217;</text>
    <!-- Bottom-right double quote badge -->
    <rect x="282" y="274" width="142" height="142" rx="34" fill="url(#glyphVertTile)"/>
    <text x="353" y="432" text-anchor="middle" font-family="Georgia, serif" font-size="172" font-weight="700" fill="{p['glyph_cutout']}">&#8221;</text>
    <!-- Top-right curved arrow -->
    <path d="M 262 126 C 324 126, 366 160, 366 220" fill="none" stroke="url(#glyphVertTile)" stroke-width="22" stroke-linecap="round"/>
    <polyline points="334,192 366,228 398,192" fill="none" stroke="url(#glyphVertTile)" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>
    <!-- Bottom-left curved arrow -->
    <path d="M 250 386 C 188 386, 146 352, 146 292" fill="none" stroke="url(#glyphVertTile)" stroke-width="22" stroke-linecap="round"/>
    <polyline points="114,320 146,284 178,320" fill="none" stroke="url(#glyphVertTile)" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>
'''


def truncate_lines(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- Row 1: full line -->
    <rect x="86" y="148" width="268" height="32" rx="16" fill="url(#glyphVertTile)"/>
    <!-- Row 2: truncated + ellipsis -->
    <rect x="86" y="240" width="152" height="32" rx="16" fill="url(#glyphVertTile)"/>
    <circle cx="268" cy="256" r="14" fill="url(#glyphVertTile)"/>
    <circle cx="308" cy="256" r="14" fill="url(#glyphVertTile)"/>
    <circle cx="348" cy="256" r="14" fill="url(#glyphVertTile)"/>
    <!-- Row 3: truncated + ellipsis -->
    <rect x="86" y="332" width="112" height="32" rx="16" fill="url(#glyphVertTile)"/>
    <circle cx="228" cy="348" r="14" fill="url(#glyphVertTile)"/>
    <circle cx="268" cy="348" r="14" fill="url(#glyphVertTile)"/>
    <circle cx="308" cy="348" r="14" fill="url(#glyphVertTile)"/>
    <!-- Vertical dashed cut line -->
    <line x1="406" y1="108" x2="406" y2="404" stroke="{p['glyph_soft']}" stroke-width="18" stroke-linecap="round" stroke-dasharray="30 30"/>
'''


def commaize(p: dict[str, str], theme: str) -> str:
    return f'''
    <text x="256" y="294" text-anchor="middle" font-family="{FONT_SANS}" font-size="136" font-weight="800" fill="url(#glyphVertTile)" letter-spacing="-2">1,000</text>
    <!-- Subtle underline bars emphasizing grouped digits -->
    <rect x="96" y="340" width="52" height="16" rx="8" fill="{p['glyph_soft']}" fill-opacity="0.65"/>
    <rect x="206" y="340" width="212" height="16" rx="8" fill="{p['glyph_soft']}" fill-opacity="0.65"/>
'''


def format_table(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- Outer table frame -->
    <rect x="86" y="128" width="340" height="256" rx="28" fill="{p['glyph_tint_fill']}" fill-opacity="{p['glyph_tint_opacity']}" stroke="url(#glyphVertTile)" stroke-width="20"/>
    <!-- Solid header row -->
    <path d="M 86 156 C 86 140, 99 128, 114 128 L 398 128 C 413 128, 426 140, 426 156 L 426 196 L 86 196 Z"
          fill="url(#glyphVertTile)"/>
    <!-- Header dots -->
    <rect x="114" y="152" width="54" height="20" rx="10" fill="{p['glyph_cutout']}"/>
    <rect x="218" y="152" width="76" height="20" rx="10" fill="{p['glyph_cutout']}"/>
    <rect x="336" y="152" width="60" height="20" rx="10" fill="{p['glyph_cutout']}"/>
    <!-- Row dividers -->
    <line x1="90" y1="260" x2="422" y2="260" stroke="url(#glyphVertTile)" stroke-width="14"/>
    <line x1="90" y1="322" x2="422" y2="322" stroke="url(#glyphVertTile)" stroke-width="14"/>
    <!-- Column dividers -->
    <line x1="196" y1="196" x2="196" y2="380" stroke="url(#glyphVertTile)" stroke-width="14"/>
    <line x1="316" y1="196" x2="316" y2="380" stroke="url(#glyphVertTile)" stroke-width="14"/>
'''


def pad_lines(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- Top & bottom alignment guides -->
    <rect x="148" y="128" width="216" height="22" rx="11" fill="url(#glyphVertTile)" fill-opacity="0.72"/>
    <rect x="180" y="180" width="152" height="22" rx="11" fill="url(#glyphVertTile)" fill-opacity="0.90"/>
    <!-- Middle focal pill with inward padding arrows -->
    <line x1="88" y1="256" x2="160" y2="256" stroke="url(#glyphVertTile)" stroke-width="20" stroke-linecap="round"/>
    <polyline points="134,228 166,256 134,284" fill="none" stroke="url(#glyphVertTile)" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="196" y="226" width="120" height="60" rx="16" fill="url(#glyphVertTile)"/>
    <line x1="424" y1="256" x2="352" y2="256" stroke="url(#glyphVertTile)" stroke-width="20" stroke-linecap="round"/>
    <polyline points="378,228 346,256 378,284" fill="none" stroke="url(#glyphVertTile)" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"/>
    <!-- Bottom reference bars -->
    <rect x="180" y="310" width="152" height="22" rx="11" fill="url(#glyphVertTile)" fill-opacity="0.90"/>
    <rect x="148" y="362" width="216" height="22" rx="11" fill="url(#glyphVertTile)" fill-opacity="0.72"/>
'''


def affix_lines(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- Left prefix brace {{ wrapping upper 2 bars -->
    <path d="M 146 112 C 122 112, 118 126, 118 148 L 118 172 C 118 188, 108 198, 90 198 C 108 198, 118 208, 118 224 L 118 248 C 118 270, 122 284, 146 284"
          fill="none" stroke="url(#glyphVertTile)" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="172" y="150" width="168" height="26" rx="13" fill="url(#glyphVertTile)"/>
    <rect x="172" y="218" width="118" height="26" rx="13" fill="url(#glyphVertTile)"/>
    <!-- Right suffix brace }} wrapping lower 2 bars -->
    <path d="M 366 228 C 390 228, 394 242, 394 264 L 394 288 C 394 304, 404 314, 422 314 C 404 314, 394 324, 394 340 L 394 364 C 394 386, 390 400, 366 400"
          fill="none" stroke="url(#glyphVertTile)" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="200" y="278" width="142" height="26" rx="13" fill="url(#glyphVertTile)"/>
    <rect x="148" y="346" width="194" height="26" rx="13" fill="url(#glyphVertTile)"/>
'''


def align_columns(p: dict[str, str], theme: str) -> str:
    left_bars = []
    right_bars = []
    for i, y in enumerate([132, 190, 248, 306, 364]):
        lw = [82, 58, 92, 70, 62][i]
        rw = [64, 90, 60, 86, 74][i]
        left_bars.append(f'<rect x="{182 - lw}" y="{y}" width="{lw}" height="22" rx="11" fill="url(#glyphVertTile)"/>')
        right_bars.append(f'<rect x="330" y="{y}" width="{rw}" height="22" rx="11" fill="url(#glyphVertTile)"/>')
    return f'''
    {"".join(left_bars)}
    <!-- Vertical alignment guides -->
    <line x1="204" y1="108" x2="204" y2="404" stroke="{p['glyph_soft']}" stroke-width="14" stroke-linecap="round"/>
    <line x1="308" y1="108" x2="308" y2="404" stroke="{p['glyph_soft']}" stroke-width="14" stroke-linecap="round"/>
    <!-- Central aligned separator pill -->
    <rect x="228" y="128" width="56" height="256" rx="16" fill="url(#glyphVertTile)"/>
    {"".join(right_bars)}
'''


def split_lines(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- Left source bar -->
    <rect x="86" y="226" width="104" height="60" rx="16" fill="url(#glyphVertTile)"/>
    <!-- Branching curves -->
    <path d="M 190 256 C 248 256, 236 142, 304 142" fill="none" stroke="url(#glyphVertTile)" stroke-width="20" stroke-linecap="round"/>
    <path d="M 190 256 L 304 256" fill="none" stroke="url(#glyphVertTile)" stroke-width="20" stroke-linecap="round"/>
    <path d="M 190 256 C 248 256, 236 370, 304 370" fill="none" stroke="url(#glyphVertTile)" stroke-width="20" stroke-linecap="round"/>
    <!-- Arrowheads -->
    <polyline points="282,118 308,142 282,166" fill="none" stroke="url(#glyphVertTile)" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
    <polyline points="282,232 308,256 282,280" fill="none" stroke="url(#glyphVertTile)" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
    <polyline points="282,346 308,370 282,394" fill="none" stroke="url(#glyphVertTile)" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
    <!-- Right 3 target bars -->
    <rect x="330" y="114" width="96" height="56" rx="16" fill="url(#glyphVertTile)"/>
    <rect x="330" y="228" width="96" height="56" rx="16" fill="url(#glyphVertTile)"/>
    <rect x="330" y="342" width="96" height="56" rx="16" fill="url(#glyphVertTile)"/>
'''


def join_lines(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- Left 3 source bars -->
    <rect x="86" y="114" width="96" height="56" rx="16" fill="url(#glyphVertTile)"/>
    <rect x="86" y="228" width="96" height="56" rx="16" fill="url(#glyphVertTile)"/>
    <rect x="86" y="342" width="96" height="56" rx="16" fill="url(#glyphVertTile)"/>
    <!-- Merging curves -->
    <path d="M 182 142 C 254 142, 238 256, 304 256" fill="none" stroke="url(#glyphVertTile)" stroke-width="20" stroke-linecap="round"/>
    <path d="M 182 256 L 304 256" fill="none" stroke="url(#glyphVertTile)" stroke-width="20" stroke-linecap="round"/>
    <path d="M 182 370 C 254 370, 238 256, 304 256" fill="none" stroke="url(#glyphVertTile)" stroke-width="20" stroke-linecap="round"/>
    <!-- Right target bar -->
    <rect x="322" y="226" width="104" height="60" rx="16" fill="url(#glyphVertTile)"/>
'''


def trim_lines(p: dict[str, str], theme: str) -> str:
    rows = []
    for y, scissors_x, kept, trimmed in (
        (151, 332, (94, 289), (377, 420)),
        (260, 153, (195, 412), (83, 110)),
        (369, 261, (94, 220), (303, 336)),
    ):
        rows.append(f'''
    <path d="M {kept[0]} {y} H {kept[1]}" stroke="url(#glyphVertTile)" stroke-width="25" stroke-linecap="round"/>
    <path d="M {trimmed[0]} {y} H {trimmed[1]}" stroke="{p['glyph_soft']}" stroke-opacity="0.65" stroke-width="18" stroke-linecap="round"/>
    <g transform="translate({scissors_x} {y})" fill="none" stroke="url(#glyphVertTile)" stroke-width="12" stroke-linecap="round" opacity="0.62">
      <circle cx="-19" cy="-32" r="13"/>
      <circle cx="19" cy="-32" r="13"/>
      <path d="M -14 -20 L 14 33 M 14 -20 L -14 33"/>
    </g>
''')
    return "".join(rows)


def grep_cut(p: dict[str, str], theme: str) -> str:
    return f'''
    <rect x="86" y="159" width="158" height="194" rx="31" fill="url(#glyphVertTile)"/>
    <rect x="268" y="159" width="158" height="194" rx="31" fill="url(#glyphVertTile)"/>
    <!-- ␣ and ↵ drawn as paths so they render consistently without font fallback. -->
    <path d="M 115 251 V 290 H 215 V 251
             M 393 215 V 273 H 304 M 332 245 L 304 273 L 332 301"
          fill="none" stroke="{p['glyph_cutout']}" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"/>
'''


def strip_ansi(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- Terminal window -->
    <rect x="86" y="105" width="312" height="263" rx="33" fill="{p['glyph_tint_fill']}" fill-opacity="{p['glyph_tint_opacity']}" stroke="url(#glyphVertTile)" stroke-width="21"/>
    <path d="M 86 166 H 398" stroke="url(#glyphVertTile)" stroke-width="18"/>
    <circle cx="126" cy="137" r="9" fill="{p['glyph_soft']}"/>
    <circle cx="160" cy="137" r="9" fill="{p['glyph_soft']}"/>
    <path d="M 132 218 L 176 252 L 132 286 M 202 286 H 250"
          fill="none" stroke="url(#glyphVertTile)" stroke-width="21" stroke-linecap="round" stroke-linejoin="round"/>
    <!-- Two-tone eraser with clearance around the terminal frame. -->
    <g transform="translate(355 341) rotate(-43)">
      <rect x="-78" y="-40" width="156" height="80" rx="20" fill="url(#glyphVertTile)"
            stroke="{p['bg_mid']}" stroke-width="18" paint-order="stroke fill"/>
      <path d="M -15 -40 H -58 Q -78 -40 -78 -20 V 20 Q -78 40 -58 40 H -15 Z" fill="{p['glyph_soft']}"/>
      <path d="M -15 -32 V 32" stroke="{p['glyph_cutout']}" stroke-width="8" stroke-linecap="round"/>
    </g>
'''


def unicode_normalize(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- Balance scale center pillar & base -->
    <line x1="256" y1="112" x2="256" y2="386" stroke="url(#glyphVertTile)" stroke-width="22" stroke-linecap="round"/>
    <line x1="168" y1="388" x2="344" y2="388" stroke="url(#glyphVertTile)" stroke-width="24" stroke-linecap="round"/>
    <!-- Crossbeam -->
    <line x1="112" y1="160" x2="400" y2="160" stroke="url(#glyphVertTile)" stroke-width="20" stroke-linecap="round"/>
    <circle cx="256" cy="126" r="18" fill="url(#glyphVertTile)"/>
    <!-- Left pan chains + bowl: NFC -->
    <line x1="142" y1="162" x2="94" y2="278" stroke="url(#glyphVertTile)" stroke-width="10" stroke-linecap="round"/>
    <line x1="142" y1="162" x2="190" y2="278" stroke="url(#glyphVertTile)" stroke-width="10" stroke-linecap="round"/>
    <path d="M 78 278 L 206 278 A 64 46 0 0 1 78 278 Z" fill="url(#glyphVertTile)"/>
    <text x="142" y="254" text-anchor="middle" font-family="{FONT_SANS}" font-size="42" font-weight="800" fill="{p['bg_mid']}" stroke="{p['bg_mid']}" stroke-width="12" stroke-linejoin="round">NFC</text>
    <text x="142" y="254" text-anchor="middle" font-family="{FONT_SANS}" font-size="42" font-weight="800" fill="url(#glyphVertTile)">NFC</text>
    <!-- Right pan chains + bowl: NFD -->
    <line x1="370" y1="162" x2="322" y2="278" stroke="url(#glyphVertTile)" stroke-width="10" stroke-linecap="round"/>
    <line x1="370" y1="162" x2="418" y2="278" stroke="url(#glyphVertTile)" stroke-width="10" stroke-linecap="round"/>
    <path d="M 306 278 L 434 278 A 64 46 0 0 1 306 278 Z" fill="url(#glyphVertTile)"/>
    <text x="370" y="254" text-anchor="middle" font-family="{FONT_SANS}" font-size="42" font-weight="800" fill="{p['bg_mid']}" stroke="{p['bg_mid']}" stroke-width="12" stroke-linejoin="round">NFD</text>
    <text x="370" y="254" text-anchor="middle" font-family="{FONT_SANS}" font-size="42" font-weight="800" fill="url(#glyphVertTile)">NFD</text>
'''


GLYPHS = {
    "find-replace": ("sky", find_replace),
    "lines-to-list": ("sky", lines_to_list),
    "redact-obfuscate": ("sky", redact_obfuscate),
    "toggle-quotes": ("sky", toggle_quotes),
    "truncate-lines": ("sky", truncate_lines),
    "commaize": ("sky", commaize),
    "format-table": ("sky", format_table),
    "pad-lines": ("sky", pad_lines),
    "affix-lines": ("sky", affix_lines),
    "align-columns": ("sky", align_columns),
    "split-lines": ("sky", split_lines),
    "join-lines": ("sky", join_lines),
    "trim-lines": ("sky", trim_lines),
    "grep-cut": ("sky", grep_cut),
    "strip-ansi": ("sky", strip_ansi),
    "unicode-normalize": ("sky", unicode_normalize),
}
