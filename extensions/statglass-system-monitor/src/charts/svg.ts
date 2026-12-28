// SVG building blocks: document wrapper with shared defs, glass panel, glyph text. Pure.
import { svgDataUri } from "../core/encoding";
import { GLYPH_FONTS, type GlyphWeight } from "./glyph-data";
import type { ChartTheme } from "./theme";

export const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const f = (n: number) => (Number.isFinite(n) ? Math.round(n * 100) / 100 : 0);

/** A see-through color goes in `stop-opacity`: Tinycast's SVG renderer draws an rgba() stop solid. It skips filters too. */
const fade = (id: string, color: string, from: number, to: number) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="${from}"/><stop offset="1" stop-color="${color}" stop-opacity="${to}"/></linearGradient>`;

/** System text is named once, on the whole picture. Tinycast knows the system font only by the first name. */
const FONT = "'.AppleSystemUIFont', -apple-system, system-ui, sans-serif";

/** The shared paints that `body` uses. `more` names ones that are added later. */
function defs(t: ChartTheme, body: string, more: string[]): string {
  const paints = {
    accentFade: fade("accentFade", t.accent, 0.16, 0),
    glass: fade("glass", "#fff", t.glassTop, t.glassBottom),
    spec: fade("spec", "#fff", t.specular, 0),
    soft: `<radialGradient id="soft"><stop offset="0" stop-color="#000" stop-opacity="1"/><stop offset="0.5" stop-color="#000" stop-opacity="0.45"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>`,
  };
  return Object.entries(paints)
    .filter(([id]) => more.includes(id) || body.includes(`url(#${id})`))
    .map(([, paint]) => paint)
    .join("");
}

/** Draws letters that appear more than once from one outline. This halves most cards; see `card()` for why size matters. */
function shareOutlines(body: string): { body: string; outlines: string } {
  const letter = /<path transform="translate\((-?[\d.]+)\)" d="([^"]+)"\/>/g;
  const count = new Map<string, number>();
  for (const [, , d] of body.matchAll(letter)) count.set(d, (count.get(d) ?? 0) + 1);
  const ids = new Map<string, string>();
  for (const [d, n] of count) if (n > 1) ids.set(d, `_${ids.size.toString(36)}`);
  return {
    body: body.replace(letter, (whole, x: string, d: string) =>
      ids.has(d) ? `<use href="#${ids.get(d)}" x="${x}"/>` : whole,
    ),
    outlines: [...ids].map(([d, id]) => `<path id="${id}" d="${d}"/>`).join(""),
  };
}

export function doc(t: ChartTheme, w: number, h: number, content: string, more: string[] = []): string {
  const { body, outlines } = shareOutlines(content);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="${FONT}"><defs>${defs(t, body, more)}${outlines}</defs>${body}</svg>`;
}

/** Glass card: translucent gradient fill, hairline stroke, specular sheen across the top. */
export function glassPanel(t: ChartTheme, x: number, y: number, w: number, h: number, r = 18): string {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="url(#glass)" stroke="${t.hairline}"/>
<path d="M${x + r} ${y + 1}H${x + w - r}Q${x + w - 1} ${y + 1} ${x + w - 1} ${y + r}V${y + h * 0.32}Q${x + w / 2} ${y + h * 0.42} ${x + 1} ${y + h * 0.32}V${y + r}Q${x + 1} ${y + 1} ${x + r} ${y + 1}Z" fill="url(#spec)" opacity="0.55"/>`;
}

export function text(
  x: number,
  y: number,
  s: string,
  opts: { size?: number; fill: string; anchor?: "start" | "middle" | "end"; mono?: boolean; opacity?: number },
): string {
  const family = opts.mono ? ` font-family="'SF Mono', Menlo, monospace"` : "";
  return `<text x="${f(x)}" y="${f(y)}"${family} font-size="${opts.size ?? 13}" fill="${opts.fill}"${opts.anchor && opts.anchor !== "start" ? ` text-anchor="${opts.anchor}"` : ""}${opts.opacity !== undefined ? ` opacity="${opts.opacity}"` : ""}>${esc(s)}</text>`;
}

/**
 * Shortens a system-font string to fit `maxPx` at `size`, ending in "…". SVG text can't wrap or clip by
 * itself, and a long email or plan name would otherwise run off the card. Widths are an estimate (SF Pro).
 */
export function clip(s: string, maxPx: number, size: number): string {
  const per = size * 0.56;
  const max = Math.max(1, Math.floor(maxPx / per));
  return [...s].length <= max
    ? s
    : `${[...s]
        .slice(0, max - 1)
        .join("")
        .trimEnd()}…`;
}

/** Extra space after "." in tracked runs: the font's period is tight against a following "1". */
const DOT_SPACE = 0.06;

/** Width of a glyph run in px. */
export function glyphWidth(s: string, size: number, weight: GlyphWeight = "bold", tracking = 0): number {
  const font = GLYPH_FONTS[weight];
  let w = 0;
  let prev = "";
  for (const ch of s) {
    w += (font.glyphs[ch]?.w ?? font.upm * 0.55) + (font.kern?.[prev + ch] ?? 0);
    prev = ch;
  }
  const dots = tracking > 0 ? [...s].filter((c) => c === ".").length : 0;
  return (w * size) / font.upm + tracking * Math.max(0, [...s].length - 1) + dots * size * DOT_SPACE;
}

/**
 * Text drawn as filled outlines (Space Grotesk). `y` is the baseline; `size` is the em size in px.
 * Characters without an outline fall back to SVG text so nothing silently disappears.
 */
export function glyphs(
  s: string,
  x: number,
  y: number,
  size: number,
  fill: string,
  opts: { weight?: GlyphWeight; anchor?: "start" | "middle" | "end"; tracking?: number } = {},
): string {
  const weight = opts.weight ?? "bold";
  const font = GLYPH_FONTS[weight];
  const tracking = opts.tracking ?? 0;
  const width = glyphWidth(s, size, weight, tracking);
  const left = opts.anchor === "middle" ? x - width / 2 : opts.anchor === "end" ? x - width : x;
  const scale = size / font.upm;
  // Letters are placed in font units, so that the same letter is the same text wherever it appears (`shareOutlines`).
  let at = 0;
  let outlines = "";
  let other = "";
  let prev = "";
  for (const ch of s) {
    at += font.kern?.[prev + ch] ?? 0;
    prev = ch;
    const g = font.glyphs[ch];
    if (g) {
      if (g.d) outlines += `<path transform="translate(${Math.round(at)})" d="${g.d}"/>`;
      at += g.w + (tracking + (tracking > 0 && ch === "." ? size * DOT_SPACE : 0)) / scale;
    } else {
      other += text(left + at * scale, y, ch, { size: size * 0.9, fill });
      at += font.upm * 0.55 + tracking / scale;
    }
  }
  return `<g fill="${fill}"><g transform="translate(${f(left)} ${f(y)}) scale(${scale.toFixed(5)})">${outlines}</g>${other}</g>`;
}

/** Shortens `s` with "…" until its outline run fits `maxPx`. Measured, unlike `clip`'s estimate. */
export function clipGlyphs(
  s: string,
  maxPx: number,
  size: number,
  weight: GlyphWeight = "regular",
  tracking = 0,
): string {
  if (glyphWidth(s, size, weight, tracking) <= maxPx) return s;
  const chars = [...s];
  while (chars.length > 1 && glyphWidth(`${chars.join("").trimEnd()}…`, size, weight, tracking) > maxPx) chars.pop();
  return `${chars.join("").trimEnd()}…`;
}

/** Markdown image with an explicit display width (Raycast honours it; Tinycast tolerates it). */
export function mdImage(svg: string, alt: string, width?: number): string {
  const safeAlt = alt.replace(/[[\]\n]/g, " ");
  return `![${safeAlt}](${svgDataUri(svg)}${width ? `?raycast-width=${width}` : ""})`;
}

export const arcPath = (cx: number, cy: number, r: number, from: number, to: number) => {
  const p = (a: number) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  const [x0, y0] = p(from);
  const [x1, y1] = p(to);
  return `M${f(x0)} ${f(y0)}A${r} ${r} 0 ${to - from > Math.PI ? 1 : 0} 1 ${f(x1)} ${f(y1)}`;
};

export const easeOutCubic = (x: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
