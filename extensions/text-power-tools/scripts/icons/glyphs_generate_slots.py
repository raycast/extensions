"""Glyphs for Generate, Fake Data & Text Slots (terracotta, 13)."""

from .template import FONT_MONO, FONT_SANS, sparkle_path


def fake_datetime(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- Calendar body -->
    <rect x="92" y="136" width="248" height="222" rx="34" fill="none" stroke="url(#glyphVertTile)" stroke-width="22"/>
    <line x1="92" y1="204" x2="340" y2="204" stroke="url(#glyphVertTile)" stroke-width="22"/>
    <line x1="158" y1="100" x2="158" y2="156" stroke="url(#glyphVertTile)" stroke-width="24" stroke-linecap="round"/>
    <line x1="274" y1="100" x2="274" y2="156" stroke="url(#glyphVertTile)" stroke-width="24" stroke-linecap="round"/>
    <!-- Day grid dots -->
    <circle cx="152" cy="252" r="15" fill="url(#glyphVertTile)"/>
    <circle cx="216" cy="252" r="15" fill="url(#glyphVertTile)"/>
    <circle cx="152" cy="308" r="15" fill="url(#glyphVertTile)"/>
    <circle cx="216" cy="308" r="15" fill="url(#glyphVertTile)"/>
    <!-- Overlapping clock badge -->
    <circle cx="344" cy="332" r="84" fill="{p['bg_mid']}"/>
    <circle cx="344" cy="332" r="68" fill="none" stroke="url(#glyphVertTile)" stroke-width="20"/>
    <polyline points="344,292 344,334 374,352" fill="none" stroke="url(#glyphVertTile)" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
'''


def fake_internet(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- Wireframe globe -->
    <circle cx="236" cy="236" r="126" fill="{p['glyph_tint_fill']}" fill-opacity="{p['glyph_tint_opacity']}" stroke="url(#glyphVertTile)" stroke-width="22"/>
    <ellipse cx="236" cy="236" rx="58" ry="126" fill="none" stroke="url(#glyphVertTile)" stroke-width="16"/>
    <line x1="112" y1="236" x2="360" y2="236" stroke="url(#glyphVertTile)" stroke-width="16"/>
    <path d="M 136 172 Q 236 204 336 172" fill="none" stroke="url(#glyphVertTile)" stroke-width="14"/>
    <path d="M 136 300 Q 236 268 336 300" fill="none" stroke="url(#glyphVertTile)" stroke-width="14"/>
    <!-- Overlapping @ badge -->
    <circle cx="346" cy="340" r="82" fill="{p['bg_mid']}"/>
    <circle cx="346" cy="340" r="68" fill="url(#glyphVertTile)"/>
    <text x="346" y="366" text-anchor="middle" font-family="{FONT_SANS}" font-size="88" font-weight="800" fill="{p['glyph_cutout']}">@</text>
'''


def fake_location(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- Perspective base grid ellipse -->
    <ellipse cx="256" cy="348" rx="138" ry="54" fill="{p['glyph_tint_fill']}" fill-opacity="{p['glyph_tint_opacity']}" stroke="url(#glyphVertTile)" stroke-width="18"/>
    <ellipse cx="256" cy="348" rx="64" ry="54" fill="none" stroke="url(#glyphVertTile)" stroke-width="12"/>
    <line x1="126" y1="348" x2="386" y2="348" stroke="url(#glyphVertTile)" stroke-width="12"/>
    <!-- Teardrop map pin -->
    <path d="M 256 322 C 256 322, 162 232, 162 178 A 94 94 0 0 1 350 178 C 350 232, 256 322, 256 322 Z"
          fill="url(#glyphVertTile)" stroke="{p['bg_mid']}" stroke-width="12" stroke-linejoin="round"/>
    <circle cx="256" cy="180" r="36" fill="{p['glyph_cutout']}"/>
'''


def fake_things(p: dict[str, str], theme: str) -> str:
    s1 = sparkle_path(132, 146, 36, 9)
    s2 = sparkle_path(384, 126, 26, 7)
    s3 = sparkle_path(404, 212, 16, 4)
    return f'''
    <!-- Sparkles -->
    <path d="{s1}" fill="url(#glyphVertTile)"/>
    <path d="{s2}" fill="url(#glyphVertTile)"/>
    <path d="{s3}" fill="{p['glyph_soft']}"/>
    <!-- Isometric 3-face cube with theme-aware luminance separation -->
    <polygon points="256,162 368,224 256,286 144,224" fill="{p['glyph_top']}"/>
    <polygon points="144,224 256,286 256,412 144,350" fill="{p['glyph_mid']}"/>
    <polygon points="256,286 368,224 368,350 256,412" fill="{p['glyph_bot']}"/>
    <polyline points="144,224 256,286 368,224" fill="none" stroke="{p['glyph_cutout']}" stroke-opacity="0.35" stroke-width="5"/>
    <line x1="256" y1="286" x2="256" y2="412" stroke="{p['glyph_cutout']}" stroke-opacity="0.35" stroke-width="5"/>
'''


def fake_names(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- ID card outline -->
    <rect x="86" y="138" width="320" height="224" rx="28" fill="{p['glyph_tint_fill']}" fill-opacity="{p['glyph_tint_opacity']}" stroke="url(#glyphVertTile)" stroke-width="20"/>
    <!-- Person avatar -->
    <circle cx="170" cy="222" r="32" fill="url(#glyphVertTile)"/>
    <path d="M 118 318 C 118 278, 140 264, 170 264 C 200 264, 222 278, 222 318 Z" fill="url(#glyphVertTile)"/>
    <!-- Name lines -->
    <rect x="242" y="198" width="124" height="20" rx="10" fill="url(#glyphVertTile)"/>
    <rect x="242" y="240" width="96" height="20" rx="10" fill="url(#glyphVertTile)" fill-opacity="0.82"/>
    <rect x="242" y="282" width="114" height="20" rx="10" fill="url(#glyphVertTile)" fill-opacity="0.65"/>
    <!-- Diagonal pencil editing corner -->
    <g transform="translate(362, 336) rotate(-45)">
      <rect x="-18" y="-68" width="36" height="106" rx="8" fill="{p['bg_mid']}" stroke="{p['bg_mid']}" stroke-width="18"/>
      <rect x="-16" y="-64" width="32" height="96" rx="6" fill="url(#glyphVertTile)"/>
      <polygon points="-16,32 16,32 0,62" fill="url(#glyphVertTile)"/>
    </g>
'''


def dec_sequence(p: dict[str, str], theme: str) -> str:
    return f'''
    <rect x="94" y="95" width="109" height="322" rx="28" fill="url(#glyphVertTile)"/>
    <g text-anchor="middle" font-family="{FONT_SANS}" font-size="71" font-weight="800" fill="{p['glyph_cutout']}">
      <text x="148" y="182">1</text>
      <text x="148" y="281">2</text>
      <text x="148" y="380">3</text>
    </g>
    <path d="M 245 156 H 410 M 245 255 H 361 M 245 354 H 391"
          fill="none" stroke="url(#glyphVertTile)" stroke-width="25" stroke-linecap="round"/>
'''


def hex_sequence(p: dict[str, str], theme: str) -> str:
    return f'''
    <g fill="none" stroke="url(#glyphVertTile)" stroke-width="13">
      <rect x="84" y="147" width="104" height="123" rx="23"/>
      <rect x="204" y="147" width="104" height="123" rx="23"/>
    </g>
    <rect x="324" y="140" width="117" height="137" rx="28" fill="url(#glyphVertTile)"/>
    <g text-anchor="middle" font-family="{FONT_MONO}" font-size="63" font-weight="800">
      <text x="136" y="230" fill="url(#glyphVertTile)">0E</text>
      <text x="256" y="230" fill="url(#glyphVertTile)">0F</text>
      <text x="382" y="230" fill="{p['glyph_cutout']}">10</text>
    </g>
    <path d="M 95 343 H 414 M 379 310 L 414 343 L 379 376"
          fill="none" stroke="url(#glyphVertTile)" stroke-width="21" stroke-linecap="round" stroke-linejoin="round"/>
'''


def roman_sequence(p: dict[str, str], theme: str) -> str:
    # Crisp 2x2 grid of Roman numerals I, II, III, IV (fixes AI garbled I H)
    return f'''
    <rect x="92" y="92" width="150" height="150" rx="28" fill="{p['glyph_tint_fill']}" fill-opacity="{p['glyph_tint_opacity']}" stroke="url(#glyphVertTile)" stroke-width="14"/>
    <text x="167" y="198" text-anchor="middle" font-family="Georgia, Times New Roman, serif" font-size="92" font-weight="700" fill="url(#glyphVertTile)">I</text>
    <rect x="270" y="92" width="150" height="150" rx="28" fill="url(#glyphVertTile)"/>
    <text x="345" y="198" text-anchor="middle" font-family="Georgia, Times New Roman, serif" font-size="88" font-weight="700" fill="{p['glyph_cutout']}">II</text>
    <rect x="92" y="270" width="150" height="150" rx="28" fill="url(#glyphVertTile)"/>
    <text x="167" y="374" text-anchor="middle" font-family="Georgia, Times New Roman, serif" font-size="76" font-weight="700" fill="{p['glyph_cutout']}">III</text>
    <rect x="270" y="270" width="150" height="150" rx="28" fill="{p['glyph_tint_fill']}" fill-opacity="{p['glyph_tint_opacity']}" stroke="url(#glyphVertTile)" stroke-width="14"/>
    <text x="345" y="374" text-anchor="middle" font-family="Georgia, Times New Roman, serif" font-size="78" font-weight="700" fill="url(#glyphVertTile)">IV</text>
'''


def uuid_guid(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- Lanyard clip top -->
    <rect x="220" y="88" width="72" height="84" rx="22" fill="url(#glyphVertTile)"/>
    <circle cx="256" cy="118" r="12" fill="{p['glyph_cutout']}"/>
    <!-- Badge card -->
    <rect x="86" y="150" width="340" height="238" rx="34" fill="url(#glyphVertTile)"/>
    <!-- Cutout key silhouette -->
    <circle cx="176" cy="284" r="34" fill="none" stroke="{p['glyph_cutout']}" stroke-width="18"/>
    <line x1="200" y1="260" x2="256" y2="204" stroke="{p['glyph_cutout']}" stroke-width="18" stroke-linecap="round"/>
    <line x1="234" y1="226" x2="256" y2="248" stroke="{p['glyph_cutout']}" stroke-width="16" stroke-linecap="round"/>
    <!-- Cutout ID lines -->
    <rect x="282" y="232" width="104" height="24" rx="12" fill="{p['glyph_cutout']}"/>
    <rect x="282" y="286" width="84" height="24" rx="12" fill="{p['glyph_cutout']}" fill-opacity="0.85"/>
'''


def change_hex(p: dict[str, str], theme: str) -> str:
    # Generate Random Number
    return f'''
    <rect x="88" y="112" width="336" height="200" rx="43" fill="url(#glyphVertTile)"/>
    <text x="256" y="263" text-anchor="middle" font-family="{FONT_MONO}" font-size="142" font-weight="800" fill="{p['glyph_cutout']}">0xA</text>
    <rect x="285" y="299" width="135" height="101" rx="28" fill="url(#glyphVertTile)"
          stroke="{p['bg_mid']}" stroke-width="15" paint-order="stroke fill"/>
    <text x="352" y="373" text-anchor="middle" font-family="{FONT_MONO}" font-size="66" font-weight="800" fill="{p['glyph_cutout']}">+1</text>
'''


def random_string(p: dict[str, str], theme: str) -> str:
    return f'''
    <polygon points="256,94 340,140 256,186 172,140" fill="{p['glyph_top']}"/>
    <polygon points="172,140 256,186 256,278 172,232" fill="{p['glyph_mid']}"/>
    <polygon points="256,186 340,140 340,232 256,278" fill="{p['glyph_bot']}"/>
    <g fill="{p['glyph_cutout']}">
      <circle cx="256" cy="140" r="11"/>
      <circle cx="197" cy="189" r="9"/>
      <circle cx="229" cy="230" r="9"/>
      <circle cx="279" cy="230" r="9"/>
      <circle cx="299" cy="207" r="9"/>
      <circle cx="318" cy="184" r="9"/>
    </g>
    <rect x="85" y="310" width="342" height="99" rx="28" fill="url(#glyphVertTile)"/>
    <text x="256" y="381" text-anchor="middle" font-family="{FONT_MONO}" font-size="66" font-weight="800" fill="{p['glyph_cutout']}">a9Xk4Q7</text>
'''


def text_slots(p: dict[str, str], theme: str) -> str:
    rows = []
    for idx, (y, slot_x) in enumerate(((98, 109), (182, 272), (266, 184), (350, 321)), start=1):
        baseline = y + 32
        text_runs = " ".join(
            f"M {start} {baseline} H {end}"
            for start, end in ((110, slot_x - 17), (slot_x + 92, 402))
            if end - start >= 18
        )
        rows.append(f'''
    <rect x="88" y="{y}" width="336" height="64" rx="22" fill="url(#glyphVertTile)"/>
    <path d="{text_runs}" stroke="{p['glyph_cutout']}" stroke-opacity="0.85" stroke-width="14" stroke-linecap="round"/>
    <rect x="{slot_x}" y="{y + 8}" width="75" height="48" rx="14" fill="{p['glyph_cutout']}"/>
    <text x="{slot_x + 37.5}" y="{y + 45}" text-anchor="middle" font-family="{FONT_MONO}" font-size="41" font-weight="800" fill="{p['glyph_bot']}">${idx}</text>
''')
    return "".join(rows)


def spread_paste(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- One clipboard holds the text to spread. -->
    <rect x="153" y="111" width="206" height="138" rx="26"
          fill="{p['glyph_tint_fill']}" fill-opacity="{p['glyph_tint_opacity']}" stroke="url(#glyphVertTile)" stroke-width="18"/>
    <rect x="207" y="88" width="98" height="47" rx="15" fill="url(#glyphVertTile)"/>
    <circle cx="256" cy="109" r="8" fill="{p['glyph_cutout']}"/>
    <path d="M 187 170 H 325 M 187 207 H 294"
          fill="none" stroke="url(#glyphVertTile)" stroke-width="15" stroke-linecap="round"/>
    <!-- Three separate paste targets below the clipboard. -->
    <path d="M 199 250 C 199 290 129 278 129 329 M 110 312 L 129 331 L 148 312
             M 256 250 V 331 M 237 312 L 256 331 L 275 312
             M 313 250 C 313 290 383 278 383 329 M 364 312 L 383 331 L 402 312"
          fill="none" stroke="url(#glyphVertTile)" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>
    <g fill="url(#glyphVertTile)">
      <rect x="82" y="352" width="94" height="68" rx="17"/>
      <rect x="209" y="352" width="94" height="68" rx="17"/>
      <rect x="336" y="352" width="94" height="68" rx="17"/>
    </g>
    <path d="M 106 386 H 152 M 233 386 H 271 M 360 386 H 407"
          fill="none" stroke="{p['glyph_cutout']}" stroke-width="12" stroke-linecap="round"/>
'''


GLYPHS = {
    "fake-datetime": ("terracotta", fake_datetime),
    "fake-internet": ("terracotta", fake_internet),
    "fake-location": ("terracotta", fake_location),
    "fake-things": ("terracotta", fake_things),
    "fake-names": ("terracotta", fake_names),
    "dec-sequence": ("terracotta", dec_sequence),
    "hex-sequence": ("terracotta", hex_sequence),
    "roman-sequence": ("terracotta", roman_sequence),
    "uuid-guid": ("terracotta", uuid_guid),
    "change-hex": ("terracotta", change_hex),
    "random-string": ("terracotta", random_string),
    "text-slots": ("terracotta", text_slots),
    "spread-paste": ("terracotta", spread_paste),
}
