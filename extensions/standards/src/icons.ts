import { Color, Image, environment } from "@raycast/api";
import { readFileSync } from "fs";
import { join } from "path";
import iconNames from "./icon-names.json";
import { StandardsObject } from "./objects";

export type Tones = { bg: string; icon: string };

/** The Standards palette: tile fill and glyph colour in each mode. Stone is the neutral, never derived. */
export const COLORS: Record<string, { light: Tones; dark: Tones }> = {
  stone: { light: { bg: "#EAE7E3", icon: "#706B64" }, dark: { bg: "#33302C", icon: "#A39E97" } },
  clay: { light: { bg: "#F6E4D6", icon: "#816651" }, dark: { bg: "#3D2C20", icon: "#B49883" } },
  brick: { light: { bg: "#FEE0DC", icon: "#A2504A" }, dark: { bg: "#4F1F1C", icon: "#D8847D" } },
  terra: { light: { bg: "#FFE1D3", icon: "#9B5734" }, dark: { bg: "#4C240D", icon: "#D18B69" } },
  ochre: { light: { bg: "#F9E5C0", icon: "#86661F" }, dark: { bg: "#402D00", icon: "#B99A5A" } },
  moss: { light: { bg: "#E4EDC9", icon: "#657337" }, dark: { bg: "#2D340F", icon: "#97A66C" } },
  sage: { light: { bg: "#D5F0D8", icon: "#4A7854" }, dark: { bg: "#1C3721", icon: "#7EAC86" } },
  lagoon: { light: { bg: "#CDF0EE", icon: "#377877" }, dark: { bg: "#0F3736", icon: "#6EABAA" } },
  ink: { light: { bg: "#D7EBFE", icon: "#41709B" }, dark: { bg: "#17324B", icon: "#76A3CE" } },
  iris: { light: { bg: "#E9E4FF", icon: "#6E619B" }, dark: { bg: "#322A4B", icon: "#A095CF" } },
  peony: { light: { bg: "#FFDEEA", icon: "#965372" }, dark: { bg: "#492133", icon: "#CB87A4" } },
};

const DERIVED = Object.keys(COLORS).filter((id) => id !== "stone");

/** The hue Standards derives from an object's name when it has none (FNV-1a, 32 bit). */
function colorFromName(name: string) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < name.length; i += 1) {
    hash ^= name.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return DERIVED[(hash >>> 0) % DERIVED.length];
}

const names = new Set<string>(iconNames);

/** The glyph of a Standards icon name (MynaUI, else Lucide); the plain box when there is none. */
const fileOf = (name: string) => (names.has(name) ? name : "box");

const assetOf = (name: string) => join(environment.assetsPath, "icons", `${fileOf(name)}.svg`);

const cache = new Map<string, string>();

/** The glyph drawn on a rounded tile, as the Standards sidebar draws an object. */
function drawTile(name: string, { bg, icon }: Tones) {
  const key = `${fileOf(name)} ${bg}`;
  let uri = cache.get(key);
  if (!uri) {
    const inner = readFileSync(assetOf(name), "utf8")
      .replace(/^[\s\S]*?<svg[^>]*>/, "")
      .replace(/<\/svg>\s*$/, "");
    const glyphSvg = `<svg x="4.9" y="4.9" width="14.2" height="14.2" viewBox="0 0 24 24" fill="none" stroke="${icon}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 24 24"><rect width="24" height="24" rx="6.5" fill="${bg}"/>${glyphSvg}</svg>`;
    uri = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
    cache.set(key, uri);
  }
  return uri;
}

/** A coloured tile of one glyph, in the palette's light and dark tones. */
export function tile(name: string, color: string): Image.ImageLike {
  const { light, dark } = COLORS[color] ?? COLORS.stone;
  return { source: { light: drawTile(name, light), dark: drawTile(name, dark) } };
}

/** A Standards glyph in the text colour, for actions. */
export function glyph(name: string): Image.ImageLike {
  return { source: `icons/${fileOf(name)}.svg`, tintColor: Color.PrimaryText };
}

/** An object's icon and colour as the Standards app draws them. */
export function objectIcon(name: string, object?: StandardsObject): Image.ImageLike {
  const color = object?.color && COLORS[object.color] ? object.color : colorFromName(name);
  return tile(object?.icon ?? "box", color);
}
