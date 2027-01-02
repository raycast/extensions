// A connection's icon: its engine's two-letter mark (PG, MY, MA, SL, D1, RD) on a plate of the
// connection's color, as in the app's connection list. Colors are the app's design tokens
// (design/tokens.css: --c-<color>-solid and -on-solid; no color falls back to Ink).

import type { Image } from "@raycast/api";
import { ENGINES, type Connection, type ConnectionColor } from "./connections";

type Pair = { solid: string; onSolid: string };

const LIGHT: Record<ConnectionColor | "ink", Pair> = {
  red: { solid: "#ce2930", onSolid: "#ffffff" },
  orange: { solid: "#f27700", onSolid: "#161a1f" },
  yellow: { solid: "#ebbf0d", onSolid: "#161a1f" },
  green: { solid: "#02853c", onSolid: "#ffffff" },
  teal: { solid: "#048484", onSolid: "#ffffff" },
  blue: { solid: "#0169cd", onSolid: "#ffffff" },
  violet: { solid: "#7d40c8", onSolid: "#ffffff" },
  pink: { solid: "#c12c83", onSolid: "#ffffff" },
  ink: { solid: "#1c2a43", onSolid: "#ffffff" },
};

const DARK: Record<ConnectionColor | "ink", Pair> = {
  red: { solid: "#f97770", onSolid: "#161a1f" },
  orange: { solid: "#fb8d41", onSolid: "#161a1f" },
  yellow: { solid: "#eac33f", onSolid: "#161a1f" },
  green: { solid: "#4ac06c", onSolid: "#161a1f" },
  teal: { solid: "#08bcbc", onSolid: "#161a1f" },
  blue: { solid: "#60a7ff", onSolid: "#161a1f" },
  violet: { solid: "#b58bf9", onSolid: "#161a1f" },
  pink: { solid: "#ed76b3", onSolid: "#161a1f" },
  ink: { solid: "#d6deed", onSolid: "#161a1f" },
};

function svg(mark: string, { solid, onSolid }: Pair): string {
  const body =
    `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">` +
    `<rect x="2" y="12" width="60" height="40" rx="7" fill="${solid}"/>` +
    `<text x="32" y="40.5" text-anchor="middle" font-family="SF Mono, Menlo, monospace" font-size="23" font-weight="700" fill="${onSolid}">${mark}</text>` +
    `</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(body)}`;
}

export function plate(c: Pick<Connection, "engine" | "color">): Image.ImageLike {
  const mark = ENGINES[c.engine].mark;
  const key = c.color ?? "ink";
  return { source: { light: svg(mark, LIGHT[key]), dark: svg(mark, DARK[key]) } };
}
