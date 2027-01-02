/**
 * The name tile: a Truchet pattern seeded by the component's id, in its
 * library's dye. Motif.app and the gallery draw the same tile from the same
 * numbers, so the constants here are a contract. Do not change them alone.
 */

export interface Dye {
  name: string;
  light: string;
  dark: string;
}

/** The order matters: a library without an assigned dye is hashed into it. */
export const DYES: readonly Dye[] = [
  { name: "indigo", light: "#3D4FA0", dark: "#8E9DF0" },
  { name: "madder", light: "#A63A50", dark: "#EE8A9C" },
  { name: "weld", light: "#A67C00", dark: "#E3BE4B" },
  { name: "verdigris", light: "#1F7A6C", dark: "#66C7B5" },
  { name: "orchil", light: "#86449A", dark: "#CE94E0" },
  { name: "walnut", light: "#7A5640", dark: "#C9A48A" },
  { name: "woad", light: "#2F78A8", dark: "#7DBDE8" },
  { name: "lichen", light: "#5E7C2C", dark: "#A9C76B" },
];

const COLUMNS = 8;
const ROWS = 5;
const STROKE_WIDTH = 0.18;
const STROKE_OPACITY = 0.38;
const GROUND_OPACITY = 0.08;

/** FNV-1a, 32 bit, over the text's UTF-8 bytes. */
export function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) hash = Math.imul(hash ^ byte, 0x01000193);
  return hash >>> 0;
}

/** The library's assigned dye, or one picked by hash when it has none, as with an engine that predates dyes. */
export function dyeFor(sourceId: string, assigned?: string | null): Dye {
  return DYES.find((dye) => dye.name === assigned) ?? DYES[fnv1a(sourceId) % DYES.length];
}

/** Which way each cell turns, row by row. */
export function flips(componentId: string): boolean[] {
  let x = fnv1a(componentId) || 1;
  return Array.from({ length: COLUMNS * ROWS }, () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return ((x >>> 16) & 1) === 1;
  });
}

/** Two quarter circles around opposite corners of the cell at (x, y), which is one unit wide. */
function arcs(x: number, y: number, flip: boolean): string {
  return flip
    ? `M${x + 0.5} ${y}a.5 .5 0 0 0 .5 .5M${x} ${y + 0.5}a.5 .5 0 0 1 .5 .5`
    : `M${x + 0.5} ${y}a.5 .5 0 0 1 -.5 .5M${x + 1} ${y + 0.5}a.5 .5 0 0 0 -.5 .5`;
}

/**
 * The tile as SVG. The pattern is 8 by 5 cells, a little taller than
 * Raycast's 16:9 tiles, so the view box trims the top and bottom evenly. The
 * ground is translucent and lets Raycast's own tile colour through.
 */
export function patternSvg(componentId: string, colour: string): string {
  const height = (COLUMNS * 9) / 16;
  const path = flips(componentId)
    .map((flip, i) => arcs(i % COLUMNS, Math.floor(i / COLUMNS), flip))
    .join("");
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 ${(ROWS - height) / 2} ${COLUMNS} ${height}">`,
    `<rect width="${COLUMNS}" height="${ROWS}" fill="${colour}" fill-opacity="${GROUND_OPACITY}"/>`,
    `<path d="${path}" fill="none" stroke="${colour}" stroke-opacity="${STROKE_OPACITY}" stroke-width="${STROKE_WIDTH}"/>`,
    "</svg>",
  ].join("");
}

const images = new Map<string, { light: string; dark: string }>();

/** The tile for Raycast's light and dark appearance, as image data URIs. Views draw every tile again on each change. */
export function patternImage(componentId: string, dye: Dye): { light: string; dark: string } {
  const key = `${dye.name} ${componentId}`;
  const known = images.get(key);
  if (known) return known;
  const uri = (colour: string) =>
    `data:image/svg+xml;base64,${Buffer.from(patternSvg(componentId, colour)).toString("base64")}`;
  const image = { light: uri(dye.light), dark: uri(dye.dark) };
  images.set(key, image);
  return image;
}
