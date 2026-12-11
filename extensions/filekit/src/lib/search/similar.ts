import { basename } from "node:path";
import { splitName } from "../filesystem/names";
import { runJxa } from "../native/jxa";
import { mapLimit } from "../scan/limit";

/**
 * A name reduced to what people mean by "the same file": lower case, no extension, no copy markers
 * ("copy", "(1)", " 2", "-final", "_v3"), punctuation folded to spaces.
 */
export function normalizeName(name: string): string {
  return splitName(name)
    .base.normalize("NFC")
    .toLowerCase()
    .replace(/\s*\((\d+|copy)\)$/g, "")
    .replace(/[\s_-]+(copy|kopie|copie)(\s*\d+)?$/g, "")
    .replace(/[\s_-]+(final|v\d+|\d{1,2})$/g, "")
    .replace(/[\s_.-]+/g, " ")
    .trim();
}

export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const temp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = temp;
    }
  }
  return prev[b.length];
}

/** 1 for identical, 0 for nothing in common. */
export function similarity(a: string, b: string): number {
  const longest = Math.max(a.length, b.length);
  return longest === 0 ? 1 : 1 - editDistance(a, b) / longest;
}

/**
 * Groups paths whose names look like versions of the same file: same normalized name, or normalized
 * names at least `threshold` similar (and at least 4 characters long). Groups of one are dropped.
 */
export function similarNameGroups(paths: string[], threshold = 0.85): string[][] {
  const items = paths.map((p) => ({ p, key: normalizeName(basename(p)) })).filter((x) => x.key.length > 0);
  const parent = items.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const byKey = new Map<string, number>();
  items.forEach((x, i) => {
    const j = byKey.get(x.key);
    if (j !== undefined) parent[find(i)] = find(j);
    else byKey.set(x.key, i);
  });
  // Fuzzy pass over distinct keys only (sorted, so similar names are near each other is not assumed).
  const keys = [...byKey.entries()].filter(([k]) => k.length >= 4);
  if (keys.length <= 3000) {
    for (let a = 0; a < keys.length; a += 1) {
      for (let b = a + 1; b < keys.length; b += 1) {
        const [ka, ia] = keys[a];
        const [kb, ib] = keys[b];
        if (Math.abs(ka.length - kb.length) / Math.max(ka.length, kb.length) > 1 - threshold) continue;
        if (similarity(ka, kb) >= threshold) parent[find(ia)] = find(ib);
      }
    }
  }
  const groups = new Map<number, string[]>();
  items.forEach((x, i) => {
    const root = find(i);
    groups.set(root, [...(groups.get(root) ?? []), x.p]);
  });
  return [...groups.values()].filter((g) => g.length > 1).sort((a, b) => b.length - a.length);
}

const DHASH = `ObjC.import("AppKit");
function main(input) {
  return input.paths.map((path) => {
    const image = $.NSImage.alloc.initWithContentsOfFile(path);
    if (!image || image.isNil() || image.size.width === 0) return null;
    const rep = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(null, 9, 8, 8, 4, true, false, $.NSDeviceRGBColorSpace, 0, 0);
    const g = $.NSGraphicsContext.graphicsContextWithBitmapImageRep(rep);
    $.NSGraphicsContext.saveGraphicsState;
    $.NSGraphicsContext.setCurrentContext(g);
    g.imageInterpolation = $.NSImageInterpolationHigh;
    image.drawInRectFromRectOperationFraction($.NSMakeRect(0, 0, 9, 8), $.NSZeroRect, $.NSCompositingOperationCopy, 1);
    g.flushGraphics;
    $.NSGraphicsContext.restoreGraphicsState;
    let bits = "";
    for (let y = 0; y < 8; y++) {
      const row = [];
      for (let x = 0; x < 9; x++) {
        const c = rep.colorAtXY(x, y);
        row.push(0.299 * Number(c.redComponent) + 0.587 * Number(c.greenComponent) + 0.114 * Number(c.blueComponent));
      }
      for (let x = 0; x < 8; x++) bits += row[x] > row[x + 1] ? "1" : "0";
    }
    return bits;
  });
}`;

/** 64-bit difference hashes ("1010…"), null for unreadable images. */
export async function imageHashes(paths: string[], signal?: AbortSignal): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const batches: string[][] = [];
  for (let i = 0; i < paths.length; i += 50) batches.push(paths.slice(i, i + 50));
  await mapLimit(batches, 2, async (batch) => {
    const hashes = await runJxa<(string | null)[]>(DHASH, { paths: batch }, { signal });
    batch.forEach((p, i) => {
      if (hashes[i]) out.set(p, hashes[i] as string);
    });
  });
  return out;
}

export function hamming(a: string, b: string): number {
  let d = 0;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) d += 1;
  return d;
}

/** Groups images whose hashes differ in at most `maxDistance` of 64 bits (resized, re-saved or lightly edited copies). */
export function similarImageGroups(hashes: Map<string, string>, maxDistance = 6): string[][] {
  const entries = [...hashes.entries()];
  const parent = entries.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let a = 0; a < entries.length; a += 1) {
    for (let b = a + 1; b < entries.length; b += 1) {
      if (hamming(entries[a][1], entries[b][1]) <= maxDistance) parent[find(a)] = find(b);
    }
  }
  const groups = new Map<number, string[]>();
  entries.forEach(([p], i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), p]));
  return [...groups.values()].filter((g) => g.length > 1).sort((a, b) => b.length - a.length);
}
