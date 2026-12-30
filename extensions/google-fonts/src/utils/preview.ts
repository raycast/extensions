import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { environment } from "@raycast/api";
import opentype from "opentype.js";
import type { Family, StyleKey } from "../types/catalog";
import { css2Url, tileStyle } from "./css2";
import { errorText } from "./format";
import { getLogger } from "./logger";

const log = getLogger("Preview");

/**
 * Tile previews are the family name drawn as one black SVG path. Raycast tints it per theme
 * (`tintColor`), so a single file serves light and dark. Outlines, not an embedded @font-face:
 * Google ignores `text=` for color emoji and returns ~20 MB of font data.
 */

/** Bump when the drawing itself changes, so every cached preview regenerates. */
const GENERATOR = 1;
const MAX_FONT_BYTES = 2_000_000;
const TIMEOUT_MS = 20_000;

export const previewDir = () => join(environment.supportPath, "previews");

/**
 * Filename-safe and collision-free: every current family name is letters, digits, and spaces, which map
 * one-to-one onto `_`. Anything else gets a hash of the full name, so two names can never share a file.
 * (No `%` escapes: an image source path must not look URL-encoded.)
 */
function slug(family: Family): string {
  const name = family.family;
  if (/^[A-Za-z0-9 ]+$/.test(name)) return name.replace(/ /g, "_");
  const hash = createHash("sha1").update(name).digest("hex").slice(0, 10);
  return `${name.replace(/[^A-Za-z0-9]/g, "_")}-${hash}`;
}
const baseKey = (family: Family) => `${slug(family)}-${family.lastModified || "0"}-g${GENERATOR}`;
/** The tile style shares the family's base key, so the grid and the style picker reuse one file. */
const key = (family: Family, style: StyleKey = tileStyle(family)) =>
  style === tileStyle(family) ? baseKey(family) : `${baseKey(family)}-s${style}`;
export const previewPath = (family: Family, style?: StyleKey) => join(previewDir(), `${key(family, style)}.svg`);
const failurePath = (family: Family, style?: StyleKey) => join(previewDir(), `${key(family, style)}.fail`);

export type PreviewState = "ready" | "failed";

/** One family's styles already drawn or known to fail, keyed by style. */
export function scanStylePreviews(family: Family): Map<StyleKey, PreviewState> {
  let names: Set<string>;
  try {
    names = new Set(readdirSync(previewDir()));
  } catch {
    return new Map();
  }
  const states = new Map<StyleKey, PreviewState>();
  for (const style of family.styles) {
    if (names.has(`${key(family, style)}.svg`)) states.set(style, "ready");
    else if (names.has(`${key(family, style)}.fail`)) states.set(style, "failed");
  }
  return states;
}

/** One directory read at startup instead of a stat per tile. */
export function scanPreviews(families: Family[]): Map<string, PreviewState> {
  let names: Set<string>;
  try {
    names = new Set(readdirSync(previewDir()));
  } catch {
    return new Map();
  }
  const states = new Map<string, PreviewState>();
  for (const f of families) {
    if (names.has(`${key(f)}.svg`)) states.set(f.family, "ready");
    else if (names.has(`${key(f)}.fail`)) states.set(f.family, "failed");
  }
  return states;
}

/**
 * A failure that will happen again on every attempt: the font has no glyphs for its own name, Google
 * refuses the request (4xx), or the file is not a font. Only these are cached as `.fail` markers.
 * Timeouts, network errors, and 5xx/429 are transient: the family retries on the next launch.
 */
class UnsupportedFontError extends Error {}

const isPermanentStatus = (status: number) => status >= 400 && status < 500 && status !== 408 && status !== 429;

function writeAtomic(path: string, contents: string) {
  const temp = `${path}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  writeFileSync(temp, contents);
  renameSync(temp, path);
}

async function drawOutline(family: Family, style: StyleKey, signal: AbortSignal): Promise<string> {
  if (family.colorCapabilities.length > 0 && family.subsets.includes("emoji")) {
    throw new UnsupportedFontError("emoji fonts are skipped");
  }
  const url = `${css2Url([{ family, selection: { kind: "styles", styles: [style] } }])}&text=${encodeURIComponent(family.family)}`;
  // No User-Agent override: Node's default gets `format('truetype')`, which opentype.js parses.
  const cssRes = await fetch(url, { signal });
  if (!cssRes.ok) {
    const message = `css2 returned HTTP ${cssRes.status}`;
    throw isPermanentStatus(cssRes.status) ? new UnsupportedFontError(message) : new Error(message);
  }
  const fontUrl = (await cssRes.text()).match(/url\((https:[^)]+)\)/)?.[1];
  if (!fontUrl) throw new UnsupportedFontError("css2 returned no font URL");

  const res = await fetch(fontUrl, { signal });
  if (!res.ok) {
    const message = `font file returned HTTP ${res.status}`;
    throw isPermanentStatus(res.status) ? new UnsupportedFontError(message) : new Error(message);
  }
  const buffer = await res.arrayBuffer();
  if (buffer.byteLength > MAX_FONT_BYTES) throw new UnsupportedFontError(`font subset is ${buffer.byteLength} bytes`);

  let font: opentype.Font;
  try {
    font = opentype.parse(buffer);
  } catch (error) {
    throw new UnsupportedFontError(`not a readable font: ${errorText(error)}`);
  }
  const missing = [...family.family].filter((c) => c !== " " && font.charToGlyphIndex(c) === 0);
  if (missing.length > 0) throw new UnsupportedFontError(`no glyphs for ${missing.length} letters of the name`);

  const path = font.getPath(family.family, 0, 0, 72);
  const d = path.toPathData(1);
  if (!d) throw new UnsupportedFontError("empty outline");
  const box = path.getBoundingBox();
  const pad = 4;
  const viewBox = [
    Math.floor(box.x1 - pad),
    Math.floor(box.y1 - pad),
    Math.ceil(box.x2 - box.x1 + pad * 2),
    Math.ceil(box.y2 - box.y1 + pad * 2),
  ].join(" ");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"><path fill="#000" d="${d}"/></svg>`;
}

/**
 * Draw and cache one preview. Always resolves to a terminal state unless `signal` aborts, which throws.
 * Permanent failures are cached as a marker, so they are not refetched on every launch; they retry when
 * Google updates the family or the generator changes. Transient failures are not cached.
 */
export async function generatePreview(
  family: Family,
  signal: AbortSignal,
  style: StyleKey = tileStyle(family),
): Promise<PreviewState> {
  try {
    mkdirSync(previewDir(), { recursive: true });
    const svg = await drawOutline(family, style, AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]));
    // A refresh may have pruned this key while we were drawing; don't recreate it.
    if (signal.aborted) throw signal.reason;
    writeAtomic(previewPath(family, style), svg);
    return "ready";
  } catch (error) {
    if (signal.aborted) throw error;
    if (error instanceof UnsupportedFontError) {
      log.debug(`${family.family} ${style}: can't draw a preview`, error.message);
      try {
        writeAtomic(failurePath(family, style), error.message);
      } catch (writeError) {
        log.warn(`${family.family} ${style}: couldn't record the failure; it will retry next launch`, writeError);
      }
    } else {
      log.warn(`${family.family} ${style}: preview failed, will retry next launch`, error);
    }
    return "failed";
  }
}

/** Remove previews (every style) for families that were removed or updated since they were drawn. */
export function prunePreviews(families: Family[]): void {
  const keep = new Set(families.map(baseKey));
  let names: string[];
  try {
    names = readdirSync(previewDir());
  } catch {
    return;
  }
  for (const name of names) {
    if (name.endsWith(".tmp")) continue; // another process may be mid-write; never delete its temp file
    // `<base>.svg`, `<base>.fail`, or `<base>-s<style>.svg|.fail`; anything else goes.
    const base = name.match(/^(.+-g\d+)(?:-s\d+i?)?\.(?:svg|fail)$/)?.[1];
    if (!base || !keep.has(base)) rmSync(join(previewDir(), name), { force: true });
  }
}
