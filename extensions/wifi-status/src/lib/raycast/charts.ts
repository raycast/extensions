import { environment } from "@raycast/api";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ChartWriter } from "../model";
import { setAppearance, svgSize } from "../visual";

// Images are drawn for Raycast's own light or dark appearance, not the system's (they are transparent).
setAppearance(environment.appearance === "light" ? "light" : "dark");

const DIR = join(environment.supportPath, "charts");
const KEEP_MS = 5 * 60 * 1000;
let lastPrune = 0;

/**
 * Writes an SVG chart to the support folder and returns its file URL for markdown. The name includes the
 * content hash: Raycast caches images by path, so a changed chart needs a new path.
 */
export const writeChart: ChartWriter = (name, svg) => {
  mkdirSync(DIR, { recursive: true });
  const hash = createHash("sha1").update(svg).digest("hex").slice(0, 12);
  const file = join(DIR, `${name.replace(/[^a-z0-9-]/gi, "")}-${hash}.svg`);
  // An unchanged chart keeps its file; touching it keeps the pruning below from deleting a file in use.
  if (existsSync(file)) utimesSync(file, new Date(), new Date());
  else writeFileSync(file, svg);
  prune();
  // Raycast is told the image's exact size, so it never guesses an aspect ratio and crops the lower part
  // (where a low latency line and the scale's bottom sit).
  const { width, height } = svgSize(svg);
  const size = width && height ? `?raycast-width=${Math.round(width)}&raycast-height=${Math.round(height)}` : "";
  return `${encodeURI(`file://${file}`)}${size}`;
};

function prune() {
  const now = Date.now();
  if (now - lastPrune < 30_000) return;
  lastPrune = now;
  try {
    for (const f of readdirSync(DIR)) {
      const p = join(DIR, f);
      if (now - statSync(p).mtimeMs > KEEP_MS) unlinkSync(p);
    }
  } catch {
    // Pruning is best effort.
  }
}
