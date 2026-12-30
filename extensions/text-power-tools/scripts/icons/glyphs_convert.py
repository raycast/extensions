"""Glyphs for Convert (emerald, 13)."""

from .template import FONT_MONO, FONT_SANS


def convert_color(p: dict[str, str], theme: str) -> str:
    if theme == "light":
        c_coral, c_amber, c_blue, c_purple = "#e6495c", "#e09f1f", "#2d8ae6", "#8f56e8"
    else:
        c_coral, c_amber, c_blue, c_purple = "#ff7280", "#ffd166", "#6ec6ff", "#c39bff"
    return f'''
    <!-- Classic artist palette silhouette -->
    <path d="M 256 98
             C 162 98, 92 164, 92 252
             C 92 342, 162 406, 250 406
             C 276 406, 294 388, 294 366
             C 294 352, 286 340, 280 330
             C 274 320, 280 306, 296 306
             L 336 306
             C 388 306, 420 272, 420 226
             C 420 152, 348 98, 256 98 Z"
          fill="url(#glyphVertTile)"/>
    <!-- 4 ringed paint dots -->
    <circle cx="172" cy="212" r="28" fill="{p['glyph_cutout']}"/>
    <circle cx="172" cy="212" r="19" fill="{c_coral}"/>
    <circle cx="242" cy="164" r="28" fill="{p['glyph_cutout']}"/>
    <circle cx="242" cy="164" r="19" fill="{c_amber}"/>
    <circle cx="330" cy="186" r="28" fill="{p['glyph_cutout']}"/>
    <circle cx="330" cy="186" r="19" fill="{c_blue}"/>
    <circle cx="164" cy="300" r="28" fill="{p['glyph_cutout']}"/>
    <circle cx="164" cy="300" r="19" fill="{c_purple}"/>
    <!-- Thumbhole -->
    <circle cx="236" cy="356" r="20" fill="{p['glyph_cutout']}"/>
'''


def convert_date(p: dict[str, str], theme: str) -> str:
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
    <!-- Top-right curved conversion arrow -->
    <path d="M 358 134 C 392 134, 414 158, 414 194" fill="none" stroke="url(#glyphVertTile)" stroke-width="18" stroke-linecap="round"/>
    <polyline points="390,174 414,200 436,174" fill="none" stroke="url(#glyphVertTile)" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
    <!-- Overlapping clock badge -->
    <circle cx="342" cy="330" r="84" fill="{p['bg_mid']}"/>
    <circle cx="342" cy="330" r="68" fill="none" stroke="url(#glyphVertTile)" stroke-width="20"/>
    <polyline points="342,290 342,332 372,350" fill="none" stroke="url(#glyphVertTile)" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
'''


def convert_encoding(p: dict[str, str], theme: str) -> str:
    return f'''
    <rect x="86" y="86" width="340" height="340" rx="54" fill="{p['glyph_tint_fill']}" fill-opacity="{p['glyph_tint_opacity']}" stroke="url(#glyphVertTile)" stroke-width="22"/>
    <!-- Top-left: outlined 01 -->
    <rect x="122" y="122" width="120" height="120" rx="22" fill="none" stroke="url(#glyphVertTile)" stroke-width="16"/>
    <text x="182" y="203" text-anchor="middle" font-family="{FONT_MONO}" font-size="60" font-weight="800" fill="url(#glyphVertTile)">01</text>
    <!-- Top-right: filled FF -->
    <rect x="270" y="122" width="120" height="120" rx="22" fill="url(#glyphVertTile)"/>
    <text x="330" y="203" text-anchor="middle" font-family="{FONT_MONO}" font-size="60" font-weight="800" fill="{p['glyph_cutout']}">FF</text>
    <!-- Bottom-left: filled A4 -->
    <rect x="122" y="270" width="120" height="120" rx="22" fill="url(#glyphVertTile)"/>
    <text x="182" y="351" text-anchor="middle" font-family="{FONT_MONO}" font-size="60" font-weight="800" fill="{p['glyph_cutout']}">A4</text>
    <!-- Bottom-right: outlined 10 -->
    <rect x="270" y="270" width="120" height="120" rx="22" fill="none" stroke="url(#glyphVertTile)" stroke-width="16"/>
    <text x="330" y="351" text-anchor="middle" font-family="{FONT_MONO}" font-size="60" font-weight="800" fill="url(#glyphVertTile)">10</text>
'''


def convert_eol(p: dict[str, str], theme: str) -> str:
    return f'''
    <text x="156" y="202" text-anchor="middle" font-family="{FONT_SANS}" font-size="92" font-weight="800" fill="url(#glyphVertTile)">LF</text>
    <!-- Return arrow -->
    <path d="M 380 142 L 380 242 C 380 278, 354 300, 316 300 L 136 300"
          fill="none" stroke="url(#glyphVertTile)" stroke-width="28" stroke-linecap="round" stroke-linejoin="round"/>
    <polyline points="184,254 128,300 184,346"
              fill="none" stroke="url(#glyphVertTile)" stroke-width="28" stroke-linecap="round" stroke-linejoin="round"/>
    <!-- CRLF pill -->
    <rect x="234" y="346" width="192" height="72" rx="36" fill="url(#glyphVertTile)"/>
    <text x="330" y="399" text-anchor="middle" font-family="{FONT_SANS}" font-size="48" font-weight="800" fill="{p['glyph_cutout']}">CRLF</text>
'''


def convert_indent(p: dict[str, str], theme: str) -> str:
    return f'''
    <line x1="106" y1="126" x2="106" y2="386" stroke="url(#glyphVertTile)" stroke-width="24" stroke-linecap="round"/>
    <!-- Arrow -->
    <line x1="146" y1="256" x2="212" y2="256" stroke="url(#glyphVertTile)" stroke-width="24" stroke-linecap="round"/>
    <polyline points="182,222 218,256 182,290" fill="none" stroke="url(#glyphVertTile)" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>
    <!-- Bars -->
    <rect x="150" y="124" width="268" height="28" rx="14" fill="url(#glyphVertTile)"/>
    <rect x="252" y="204" width="166" height="28" rx="14" fill="url(#glyphVertTile)"/>
    <rect x="252" y="280" width="166" height="28" rx="14" fill="url(#glyphVertTile)"/>
    <rect x="150" y="360" width="268" height="28" rx="14" fill="url(#glyphVertTile)"/>
'''


def humanize(p: dict[str, str], theme: str) -> str:
    return f'''
    <text x="256" y="189" text-anchor="middle" font-family="{FONT_MONO}" font-size="89" font-weight="800" fill="url(#glyphVertTile)">3600s</text>
    <path d="M 256 216 V 283 M 222 253 L 256 286 L 290 253"
          fill="none" stroke="url(#glyphVertTile)" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="91" y="314" width="330" height="102" rx="30" fill="url(#glyphVertTile)"/>
    <text x="256" y="389" text-anchor="middle" font-family="{FONT_SANS}" font-size="78" font-weight="800" fill="{p['glyph_cutout']}">1 hour</text>
'''


def json_transform(p: dict[str, str], theme: str) -> str:
    # Exact user snippet geometry, theme-tokenized
    return f'''
    <!-- Left curly brace {{ (tips 122, spine 100, nub 78) -->
    <path d="M 122 158
             C 103 158, 100 170, 100 190
             L 100 228
             C 100 246, 92 256, 78 256
             C 92 256, 100 266, 100 284
             L 100 322
             C 100 342, 103 354, 122 354"
          fill="none" stroke="url(#glyphVertTile)" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
    <!-- Right curly brace }} (tips 158, spine 180, nub 202) -->
    <path d="M 158 158
             C 177 158, 180 170, 180 190
             L 180 228
             C 180 246, 188 256, 202 256
             C 188 256, 180 266, 180 284
             L 180 322
             C 180 342, 177 354, 158 354"
          fill="none" stroke="url(#glyphVertTile)" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
    <!-- Colon dots inside {{}} -->
    <circle cx="140" cy="230" r="9.5" fill="url(#glyphVertTile)"/>
    <circle cx="140" cy="282" r="9.5" fill="url(#glyphVertTile)"/>

    <!-- Center transform arrow -> -->
    <line x1="234" y1="256" x2="270" y2="256" stroke="url(#glyphVertTile)" stroke-width="15" stroke-linecap="round"/>
    <polyline points="256,234 276,256 256,278" fill="none" stroke="url(#glyphVertTile)" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>

    <!-- Right table / flat rows -->
    <rect x="308" y="162" width="124" height="188" rx="18" fill="none" stroke="url(#glyphVertTile)" stroke-width="15"/>
    <path d="M 308 180 C 308 170, 316 162, 326 162 L 414 162 C 424 162, 432 170, 432 180 L 432 214 L 308 214 Z"
          fill="url(#glyphVertTile)"/>
    <line x1="312" y1="260" x2="428" y2="260" stroke="url(#glyphVertTile)" stroke-width="12"/>
    <line x1="312" y1="304" x2="428" y2="304" stroke="url(#glyphVertTile)" stroke-width="12"/>
    <line x1="360" y1="214" x2="360" y2="346" stroke="url(#glyphVertTile)" stroke-width="12"/>
'''


def markdown_tools(p: dict[str, str], theme: str) -> str:
    # Exact user snippet geometry, theme-tokenized
    return f'''
    <g transform="translate(74, 144) scale(1.75)">
      <rect x="9" y="9" width="190" height="110" rx="16" fill="{p['glyph_tint_fill']}" fill-opacity="{p['glyph_tint_opacity']}" stroke="url(#glyphVertTile)" stroke-width="14"/>
      <path d="M 30 98 L 30 30 L 50 30 L 70 55 L 90 30 L 110 30 L 110 98 L 90 98 L 90 59 L 70 84 L 50 59 L 50 98 Z"
            fill="url(#glyphVertTile)" stroke="url(#glyphVertTile)" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M 155 98 L 125 65 L 145 65 L 145 30 L 165 30 L 165 65 L 185 65 Z"
            fill="url(#glyphVertTile)" stroke="url(#glyphVertTile)" stroke-width="1.5" stroke-linejoin="round"/>
    </g>
'''


def relative_time(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- Top cycle arc with right arrow -->
    <path d="M 134 218 A 128 128 0 0 1 368 188"
          fill="none" stroke="url(#glyphVertTile)" stroke-width="26" stroke-linecap="round"/>
    <polyline points="374,136 374,196 314,196"
              fill="none" stroke="url(#glyphVertTile)" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>
    <!-- Bottom cycle arc with left arrow -->
    <path d="M 378 294 A 128 128 0 0 1 144 324"
          fill="none" stroke="url(#glyphVertTile)" stroke-width="26" stroke-linecap="round"/>
    <polyline points="138,376 138,316 198,316"
              fill="none" stroke="url(#glyphVertTile)" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>
    <!-- Clock hands inside -->
    <polyline points="256,178 256,258 310,292"
              fill="none" stroke="url(#glyphVertTile)" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="256" cy="258" r="14" fill="url(#glyphVertTile)"/>
'''


def round_floats(p: dict[str, str], theme: str) -> str:
    return f'''
    <text x="256" y="206" text-anchor="middle" font-family="{FONT_SANS}" font-size="122" font-weight="800" fill="url(#glyphVertTile)">3.14</text>
    <!-- Curved arrow sweeping down-left -->
    <path d="M 366 238 C 366 312, 336 352, 276 352"
          fill="none" stroke="url(#glyphVertTile)" stroke-width="24" stroke-linecap="round"/>
    <polyline points="308,316 268,352 308,388"
              fill="none" stroke="url(#glyphVertTile)" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>
    <!-- Rounded badge ≈3 -->
    <rect x="92" y="294" width="152" height="114" rx="30" fill="url(#glyphVertTile)"/>
    <text x="168" y="378" text-anchor="middle" font-family="{FONT_SANS}" font-size="78" font-weight="800" fill="{p['glyph_cutout']}">≈3</text>
'''


def scientific(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- 3 orbital atom ellipses -->
    <ellipse cx="256" cy="256" rx="164" ry="62" transform="rotate(0 256 256)" fill="none" stroke="{p['glyph_soft']}" stroke-opacity="0.62" stroke-width="14"/>
    <ellipse cx="256" cy="256" rx="164" ry="62" transform="rotate(60 256 256)" fill="none" stroke="{p['glyph_soft']}" stroke-opacity="0.62" stroke-width="14"/>
    <ellipse cx="256" cy="256" rx="164" ry="62" transform="rotate(-60 256 256)" fill="none" stroke="{p['glyph_soft']}" stroke-opacity="0.62" stroke-width="14"/>
    <circle cx="174" cy="126" r="14" fill="url(#glyphVertTile)"/>
    <circle cx="338" cy="386" r="14" fill="url(#glyphVertTile)"/>
    <circle cx="412" cy="256" r="12" fill="url(#glyphVertTile)"/>
    <!-- Crisp halo behind text for legibility -->
    <text x="236" y="298" text-anchor="middle" font-family="{FONT_SANS}" font-size="136" font-weight="800" fill="{p['bg_mid']}" stroke="{p['bg_mid']}" stroke-width="18" stroke-linejoin="round">1e</text>
    <text x="348" y="232" text-anchor="middle" font-family="{FONT_SANS}" font-size="80" font-weight="800" fill="{p['bg_mid']}" stroke="{p['bg_mid']}" stroke-width="16" stroke-linejoin="round">3</text>
    <text x="236" y="298" text-anchor="middle" font-family="{FONT_SANS}" font-size="136" font-weight="800" fill="url(#glyphVertTile)">1e</text>
    <text x="348" y="232" text-anchor="middle" font-family="{FONT_SANS}" font-size="80" font-weight="800" fill="url(#glyphVertTile)">3</text>
'''


def hex_to_dec(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- Top-left hex badge: 0x -->
    <polygon points="168,94 236,133 236,211 168,250 100,211 100,133" fill="url(#glyphVertTile)"/>
    <text x="168" y="196" text-anchor="middle" font-family="{FONT_MONO}" font-size="70" font-weight="800" fill="{p['glyph_cutout']}">0x</text>
    <!-- Top-right elbow arrow -->
    <path d="M 272 156 L 328 156 Q 354 156 354 182 L 354 252" fill="none" stroke="url(#glyphVertTile)" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"/>
    <polyline points="328,228 354,258 380,228" fill="none" stroke="url(#glyphVertTile)" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"/>
    <!-- Bottom-left elbow arrow -->
    <path d="M 168 282 L 168 338 Q 168 364 194 364 L 226 364" fill="none" stroke="url(#glyphVertTile)" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"/>
    <polyline points="204,338 232,364 204,390" fill="none" stroke="url(#glyphVertTile)" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"/>
    <!-- Bottom-right decimal: 123 -->
    <text x="340" y="388" text-anchor="middle" font-family="{FONT_SANS}" font-size="100" font-weight="800" fill="url(#glyphVertTile)">123</text>
'''


def change_decimal(p: dict[str, str], theme: str) -> str:
    return f'''
    <rect x="96" y="107" width="320" height="144" rx="33"
          fill="{p['glyph_tint_fill']}" fill-opacity="{p['glyph_tint_opacity']}"
          stroke="url(#glyphVertTile)" stroke-width="19"/>
    <text x="256" y="218" text-anchor="middle" font-family="{FONT_MONO}" font-size="113" font-weight="800" fill="url(#glyphVertTile)">42</text>
    <rect x="96" y="283" width="145" height="119" rx="27" fill="url(#glyphVertTile)"/>
    <rect x="271" y="283" width="145" height="119" rx="27" fill="url(#glyphVertTile)"/>
    <path d="M 141 343 H 196 M 316 343 H 371 M 344 315 V 371"
          fill="none" stroke="{p['glyph_cutout']}" stroke-width="16" stroke-linecap="round"/>
'''


GLYPHS = {
    "convert-color": ("emerald", convert_color),
    "convert-date": ("emerald", convert_date),
    "convert-encoding": ("emerald", convert_encoding),
    "convert-eol": ("emerald", convert_eol),
    "convert-indent": ("emerald", convert_indent),
    "humanize": ("emerald", humanize),
    "json-transform": ("emerald", json_transform),
    "markdown-tools": ("emerald", markdown_tools),
    "relative-time": ("emerald", relative_time),
    "round-floats": ("emerald", round_floats),
    "scientific": ("emerald", scientific),
    "hex-to-dec": ("emerald", hex_to_dec),
    "change-decimal": ("emerald", change_decimal),
}
