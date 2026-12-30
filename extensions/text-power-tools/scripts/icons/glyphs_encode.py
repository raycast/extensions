"""Glyphs for Encode, Decode & Hash (magenta, 10)."""

from .template import FONT_MONO, FONT_SANS


def escape_quotes(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- Bold backslash -->
    <line x1="118" y1="124" x2="212" y2="394" stroke="url(#glyphVertTile)" stroke-width="40" stroke-linecap="round"/>
    <!-- Bold closing double quotes -->
    <text x="328" y="324" text-anchor="middle" font-family="Georgia, serif" font-size="274" font-weight="700" fill="url(#glyphVertTile)">&#8221;</text>
    <!-- Baseline bar -->
    <rect x="242" y="356" width="174" height="28" rx="14" fill="url(#glyphVertTile)" fill-opacity="0.82"/>
'''


def hash_text(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- Shield outline -->
    <path d="M 256 88 L 396 142 L 396 250 C 396 334, 336 394, 256 426 C 176 394, 116 334, 116 250 L 116 142 Z"
          fill="{p['glyph_tint_fill']}" fill-opacity="{p['glyph_tint_opacity']}" stroke="url(#glyphVertTile)" stroke-width="26" stroke-linejoin="round"/>
    <!-- Bold # symbol -->
    <line x1="226" y1="168" x2="206" y2="334" stroke="url(#glyphVertTile)" stroke-width="24" stroke-linecap="round"/>
    <line x1="306" y1="168" x2="286" y2="334" stroke="url(#glyphVertTile)" stroke-width="24" stroke-linecap="round"/>
    <line x1="166" y1="220" x2="346" y2="220" stroke="url(#glyphVertTile)" stroke-width="24" stroke-linecap="round"/>
    <line x1="158" y1="286" x2="338" y2="286" stroke="url(#glyphVertTile)" stroke-width="24" stroke-linecap="round"/>
'''


def json_yaml(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- Left curly brace {{ -->
    <path d="M 156 126 C 128 126, 122 146, 122 178 L 122 220 C 122 242, 110 256, 86 256 C 110 256, 122 270, 122 292 L 122 334 C 122 366, 128 386, 156 386"
          fill="none" stroke="url(#glyphVertTile)" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>
    <!-- Center arrow -->
    <line x1="176" y1="256" x2="262" y2="256" stroke="url(#glyphVertTile)" stroke-width="24" stroke-linecap="round"/>
    <polyline points="230,220 268,256 230,292" fill="none" stroke="url(#glyphVertTile)" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>
    <!-- Right YAML tree -->
    <line x1="316" y1="128" x2="316" y2="386" stroke="url(#glyphVertTile)" stroke-width="24" stroke-linecap="round"/>
    <rect x="316" y="128" width="108" height="24" rx="12" fill="url(#glyphVertTile)"/>
    <rect x="316" y="206" width="84" height="24" rx="12" fill="url(#glyphVertTile)"/>
    <rect x="316" y="284" width="108" height="24" rx="12" fill="url(#glyphVertTile)"/>
    <rect x="316" y="362" width="72" height="24" rx="12" fill="url(#glyphVertTile)"/>
'''


def jwt(p: dict[str, str], theme: str) -> str:
    return f'''
    <!-- Horizontal key -->
    <circle cx="176" cy="194" r="68" fill="none" stroke="url(#glyphVertTile)" stroke-width="28"/>
    <circle cx="176" cy="194" r="18" fill="url(#glyphVertTile)"/>
    <line x1="244" y1="194" x2="408" y2="194" stroke="url(#glyphVertTile)" stroke-width="28" stroke-linecap="round"/>
    <line x1="336" y1="194" x2="336" y2="258" stroke="url(#glyphVertTile)" stroke-width="28" stroke-linecap="round"/>
    <line x1="392" y1="194" x2="392" y2="242" stroke="url(#glyphVertTile)" stroke-width="28" stroke-linecap="round"/>
    <!-- 3-part JWT token: header.payload.signature -->
    <rect x="92" y="328" width="88" height="32" rx="16" fill="url(#glyphVertTile)"/>
    <circle cx="204" cy="344" r="13" fill="url(#glyphVertTile)"/>
    <rect x="228" y="328" width="82" height="32" rx="16" fill="{p['glyph_soft']}"/>
    <circle cx="334" cy="344" r="13" fill="url(#glyphVertTile)"/>
    <rect x="358" y="328" width="66" height="32" rx="16" fill="url(#glyphVertTile)"/>
'''


def parse_url(p: dict[str, str], theme: str) -> str:
    # Exact user snippet geometry, upgraded onto unified double-bezel + magenta palette
    return f'''
    <g fill="none" stroke="url(#glyphVertTile)" stroke-linecap="round" stroke-linejoin="round">
      <rect x="78" y="102" width="356" height="96" rx="28" fill="{p['glyph_tint_fill']}" fill-opacity="{p['glyph_tint_opacity']}" stroke-width="22"/>
      <text x="256" y="172" text-anchor="middle" font-family="{FONT_MONO}" font-size="68" font-weight="800" fill="url(#glyphVertTile)" stroke="none">?a=1&amp;</text>
      <path d="M 256 198 L 256 262 M 148 262 L 364 262 M 148 262 L 148 308 M 364 262 L 364 308" stroke-width="22"/>
      <rect x="82" y="310" width="132" height="86" rx="22" fill="url(#glyphVertTile)" stroke="none"/>
      <rect x="298" y="310" width="132" height="86" rx="22" fill="url(#glyphVertTile)" stroke="none" opacity="0.88"/>
      <rect x="114" y="343" width="68" height="20" rx="10" fill="{p['glyph_cutout']}" stroke="none"/>
      <rect x="330" y="343" width="68" height="20" rx="10" fill="{p['glyph_cutout']}" stroke="none"/>
    </g>
'''


def base64(p: dict[str, str], theme: str) -> str:
    # Clean isometric cube with crisp "64" (fixes garbled AI letters) + encode/decode arrows + padlock
    return f'''
    <!-- Isometric cube top-left -->
    <polygon points="178,94 252,134 178,174 104,134" fill="{p['glyph_top']}"/>
    <polygon points="104,134 178,174 178,258 104,218" fill="{p['glyph_mid']}"/>
    <polygon points="178,174 252,134 252,218 178,258" fill="{p['glyph_bot']}"/>
    <text x="142" y="214" text-anchor="middle" font-family="{FONT_SANS}" font-size="48" font-weight="800" fill="{p['glyph_cutout']}">B</text>
    <text x="215" y="214" text-anchor="middle" font-family="{FONT_SANS}" font-size="44" font-weight="800" fill="{p['glyph_cutout']}">64</text>
    <!-- Top-right encode arrow -->
    <path d="M 284 146 L 340 146 Q 362 146 362 168 L 362 214" fill="none" stroke="url(#glyphVertTile)" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
    <polyline points="338,192 362,218 386,192" fill="none" stroke="url(#glyphVertTile)" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
    <!-- Padlock bottom-right -->
    <path d="M 320 294 L 320 272 A 34 34 0 0 1 388 272 L 388 294" fill="none" stroke="url(#glyphVertTile)" stroke-width="20" stroke-linecap="round"/>
    <rect x="292" y="294" width="124" height="106" rx="22" fill="url(#glyphVertTile)"/>
    <circle cx="354" cy="338" r="14" fill="{p['glyph_cutout']}"/>
    <rect x="347" y="344" width="14" height="32" rx="7" fill="{p['glyph_cutout']}"/>
    <!-- Bottom-left decode return arrow -->
    <path d="M 262 364 L 182 364 Q 160 364 160 342 L 160 288" fill="none" stroke="url(#glyphVertTile)" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
    <polyline points="136,310 160,284 184,310" fill="none" stroke="url(#glyphVertTile)" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
'''


def url_encode(p: dict[str, str], theme: str) -> str:
    return f'''
    <g transform="translate(226, 224) rotate(-45)">
      <rect x="-132" y="-50" width="154" height="100" rx="50"
            fill="none" stroke="url(#glyphVertTile)" stroke-width="30"/>
      <rect x="-22" y="-50" width="154" height="100" rx="50"
            fill="none" stroke="{p['bg_mid']}" stroke-width="50" stroke-dasharray="122 320" stroke-dashoffset="-10"/>
      <rect x="-22" y="-50" width="154" height="100" rx="50"
            fill="none" stroke="url(#glyphVertTile)" stroke-width="30"/>
    </g>
    <!-- %20 pill badge bottom-right -->
    <rect x="218" y="302" width="212" height="106" rx="30" fill="{p['bg_mid']}"/>
    <rect x="228" y="312" width="192" height="86" rx="24" fill="url(#glyphVertTile)"/>
    <text x="324" y="378" text-anchor="middle" font-family="{FONT_MONO}" font-size="68" font-weight="800" fill="{p['glyph_cutout']}">%20</text>
'''


def html_entities(p: dict[str, str], theme: str) -> str:
    return f'''
    <path d="M 147 187 L 88 256 L 147 325 M 365 187 L 424 256 L 365 325"
          fill="none" stroke="url(#glyphVertTile)" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>
    <text x="251" y="300" text-anchor="middle" font-family="{FONT_MONO}" font-size="140" font-weight="800" fill="url(#glyphVertTile)">;&amp;</text>
'''


def json_escape(p: dict[str, str], theme: str) -> str:
    return f'''
    <path d="M 152 136 C 122 136, 118 156, 118 184 L 118 220 C 118 242, 106 256, 84 256 C 106 256, 118 270, 118 292 L 118 328 C 118 356, 122 376, 152 376"
          fill="none" stroke="url(#glyphVertTile)" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M 360 136 C 390 136, 394 156, 394 184 L 394 220 C 394 242, 406 256, 428 256 C 406 256, 394 270, 394 292 L 394 328 C 394 356, 390 376, 360 376"
          fill="none" stroke="url(#glyphVertTile)" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M 180 154 L 254 358 M 258 154 L 332 358"
          fill="none" stroke="url(#glyphVertTile)" stroke-width="30" stroke-linecap="round"/>
'''


def unicode_escape(p: dict[str, str], theme: str) -> str:
    # Crisp \u0000 (fixes AI typo \w0000)
    return f'''
    <text x="256" y="288" text-anchor="middle" font-family="{FONT_MONO}" font-size="96" font-weight="800" fill="url(#glyphVertTile)" letter-spacing="-2">\\u0000</text>
    <rect x="96" y="328" width="106" height="16" rx="8" fill="{p['glyph_soft']}" fill-opacity="0.78"/>
    <rect x="220" y="328" width="196" height="16" rx="8" fill="{p['glyph_soft']}" fill-opacity="0.48"/>
'''


GLYPHS = {
    "escape-quotes": ("magenta", escape_quotes),
    "hash-text": ("magenta", hash_text),
    "json-yaml": ("magenta", json_yaml),
    "jwt": ("magenta", jwt),
    "parse-url": ("magenta", parse_url),
    "base64": ("magenta", base64),
    "url-encode": ("magenta", url_encode),
    "html-entities": ("magenta", html_entities),
    "json-escape": ("magenta", json_escape),
    "unicode-escape": ("magenta", unicode_escape),
}
