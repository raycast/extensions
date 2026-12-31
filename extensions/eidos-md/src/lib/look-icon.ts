// A look drawn as a row's icon (Raycast Extension REQ1), as the Eidos MD Launcher draws its badge: a project on a rounded
// tile tinted with its color, its mark in that color; a workspace's mark bare, as the Launcher's workspace card has it.
// The mark is the image when there is one, else the Lucide icon, else the emoji, else a project's first letter on a tile
// whose hue comes from its name, and for a workspace the app's hub. Each is an SVG in a light and a dark version, with
// the app's own colors for each, or the image's file.
import iconNodes from "lucide-static/icon-nodes.json";
import { LUCIDE_PREFIX, type Look } from "./looks";

export type LookIcon = { kind: "file"; file: string } | { kind: "svg"; light: string; dark: string };

type Pair = readonly [light: string, dark: string];

// the app's tones (chrome.css .tone-*), its letter tiles' hues (--color-tile-*), and its accent, each light then dark
const TONE: Record<string, Pair> = {
  gray: ["#6b7280", "#9ca3af"],
  red: ["#c0392b", "#ef7b6d"],
  orange: ["#c9651a", "#f0a15f"],
  yellow: ["#a8860b", "#e0c34a"],
  green: ["#2f7d43", "#7ccb8f"],
  teal: ["#1f7a7a", "#6fcbcb"],
  blue: ["#2a5aa8", "#7fa7ea"],
  purple: ["#6b3fa0", "#b58be6"],
  pink: ["#b0347a", "#ec86bd"],
};
const TILES: readonly Pair[] = [
  ["#b23a2a", "#e2705f"],
  ["#b85a1c", "#e8955a"],
  ["#9a6a12", "#d8a437"],
  ["#2f6b3a", "#7bc48a"],
  ["#2a5aa8", "#7fa7ea"],
  ["#7a4aa8", "#b48fe0"],
];
const ACCENT: Pair = ["#a8492a", "#e08a63"];

// the app's workspace hub: a center and three nodes, drawn on a 16-unit grid
const HUB =
  "M6.4 8a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0M6.7 2.8a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0-2.6 0M2 11.6a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0-2.6 0M11.4 11.6a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0-2.6 0M8 6.4V4.1M6.6 8.8 4.4 10.8M9.4 8.8l2.2 2";

const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif";

export function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

// The hue a name's letter tile takes, as the app picks it: the same hash over the same name, so a project has one color
// in the app and here.
export function tileHue(name: string): number {
  let sum = 0;
  for (const letter of name) sum = (sum * 31 + letter.charCodeAt(0)) >>> 0;
  return sum % TILES.length;
}

// A color of the team's own mixed toward `toward`, by `share` of the way.
function mix(color: string, toward: number, share: number): string {
  const channels = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
  return `#${channels
    .map((value) =>
      Math.round(value + (toward - value) * share)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

function luminance(color: string): number {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

// A color of the team's own is the same in both appearances, as in the app, but one that would all but vanish on
// Raycast's background (a deep purple in dark, a pale yellow in light) is lifted or deepened enough to read.
export function lookColors(color: string | null, name: string | null): Pair {
  if (color && /^#[0-9a-f]{6}$/.test(color)) {
    const shade = luminance(color);
    return [shade > 0.75 ? mix(color, 0, 0.45) : color, shade < 0.2 ? mix(color, 255, 0.45) : color];
  }
  if (color && TONE[color]) return TONE[color];
  if (name !== null) return TILES[tileHue(name)] ?? ACCENT;
  return ACCENT;
}

// A project's letter: its name's first character, a whole one even past the Basic Multilingual Plane.
export function letterOf(name: string): string {
  return ([...name.trim()][0] ?? "·").toUpperCase();
}

// A Lucide icon's shapes as SVG, or null for a name Lucide does not have.
export function lucideShapes(icon: string | null): string | null {
  if (!icon?.startsWith(LUCIDE_PREFIX)) return null;
  const nodes: Record<string, unknown> = iconNodes;
  const children = nodes[icon.slice(LUCIDE_PREFIX.length)];
  if (!Array.isArray(children)) return null;
  const parts: string[] = [];
  for (const child of children) {
    if (!Array.isArray(child) || typeof child[0] !== "string" || !/^[a-z]+$/.test(child[0])) continue;
    const attributes = Object.entries(typeof child[1] === "object" && child[1] !== null ? child[1] : {})
      .filter(
        ([key, value]) => /^[a-z][a-z0-9-]*$/i.test(key) && (typeof value === "string" || typeof value === "number"),
      )
      .map(([key, value]) => ` ${key}="${escapeXml(String(value))}"`)
      .join("");
    parts.push(`<${child[0]}${attributes}/>`);
  }
  return parts.join("");
}

function dataUri(svg: string): string {
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

// The mark drawn in one color on a square of `size` units: an emoji or a letter as text, a Lucide icon as its strokes. A
// text's baseline is set by hand, since Raycast's renderer on macOS does not center text by its baseline.
function markSvg(mark: { lucide: string } | { text: string; scale: number }, color: string, size: number, box: number) {
  if ("lucide" in mark) {
    const at = (size - box) / 2;
    return `<g transform="translate(${at} ${at}) scale(${box / 24})" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${mark.lucide}</g>`;
  }
  const font = size * mark.scale;
  const baseline = size / 2 + font * 0.36;
  return `<text x="${size / 2}" y="${baseline}" font-family="${FONT}" font-size="${font}" font-weight="700" text-anchor="middle" fill="${color}">${escapeXml(mark.text)}</text>`;
}

function svg(size: number, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 ${size} ${size}">${body}</svg>`;
}

// A project's badge: its image, else its icon or its letter on a tile in its color, else in its name's hue.
export function projectIcon(look: Look): LookIcon {
  if (look.image) return { kind: "file", file: look.image };
  const lucide = lucideShapes(look.icon);
  const emoji = look.icon && !look.icon.startsWith(LUCIDE_PREFIX) ? look.icon : null;
  const draw = (color: string) => {
    const tile = `<rect width="36" height="36" rx="10" fill="${color}" fill-opacity="0.16"/>`;
    if (lucide) return svg(36, tile + markSvg({ lucide }, color, 36, 22));
    if (emoji) return svg(36, tile + markSvg({ text: emoji, scale: 0.58 }, color, 36, 0));
    return svg(36, tile + markSvg({ text: letterOf(look.name), scale: 0.58 }, color, 36, 0));
  };
  const [light, dark] = lookColors(look.color, look.name);
  return { kind: "svg", light: dataUri(draw(light)), dark: dataUri(draw(dark)) };
}

// A workspace's mark: its image, else its icon, else the hub, bare, in its color or the app's accent.
export function workspaceIcon(look: Look): LookIcon {
  if (look.image) return { kind: "file", file: look.image };
  const lucide = lucideShapes(look.icon);
  const emoji = look.icon && !look.icon.startsWith(LUCIDE_PREFIX) ? look.icon : null;
  const draw = (color: string) => {
    if (lucide) return svg(24, markSvg({ lucide }, color, 24, 22));
    if (emoji) return svg(24, markSvg({ text: emoji, scale: 0.8 }, color, 24, 0));
    return svg(
      24,
      `<g transform="scale(1.5)" fill="none" stroke="${color}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="${HUB}"/></g>`,
    );
  };
  const [light, dark] = lookColors(look.color, null);
  return { kind: "svg", light: dataUri(draw(light)), dark: dataUri(draw(dark)) };
}
