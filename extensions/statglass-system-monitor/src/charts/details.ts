// The list under a pane's main card: short groups of names and values on the same glass. Pure.
import type { Detail } from "../core/panes";
import { CARD_W, type Card, INNER_W, PAD, card } from "./card";
import { clip, f, glyphs, text } from "./svg";
import type { ChartTheme } from "./theme";

const ROW = 24;
const HEADING = 30;
const GAP = 14;
const BAR_W = 96;
/** Leaves room for the longest amount beside a bar. */
const BAR_X = CARD_W - PAD - 92 - BAR_W;
/** Average width of a 12 px character, for text that can only be estimated. */
const CHAR = 6.7;

export function detailsCard(t: ChartTheme, details: Detail[]): Card | undefined {
  if (!details.length) return undefined;
  let y = 12;
  const out: string[] = [];
  const spoken: string[] = [];
  details.forEach((d, i) => {
    if ("heading" in d) {
      if (i) {
        out.push(`<line x1="${PAD}" y1="${y + 7}" x2="${CARD_W - PAD}" y2="${y + 7}" stroke="${t.hairline}"/>`);
        y += GAP;
      }
      out.push(glyphs(d.heading, PAD, y + 19, 14, t.fg, { weight: "medium" }));
      spoken.push(`${d.heading}:`);
      y += HEADING;
      return;
    }
    const mid = y + ROW / 2;
    // SVG drops repeated spaces, which set two amounts apart.
    const value = clip(d.text.replace(/ {2,}/g, "\u2003"), INNER_W * 0.66, 12);
    const room = d.fill === undefined ? INNER_W - value.length * CHAR - 14 : BAR_X - PAD - 12;
    out.push(
      text(PAD, mid + 4, clip(d.title, room, 12), { size: 12, fill: t.fg }),
      text(CARD_W - PAD, mid + 4, value, { size: 12, fill: t.muted, anchor: "end" }),
    );
    if (d.fill !== undefined) {
      const w = Math.max(d.fill > 0 ? 4 : 0, BAR_W * Math.max(0, Math.min(1, d.fill)));
      const bar = (width: number, fill: string) =>
        `<rect x="${BAR_X}" y="${f(mid - 2)}" width="${f(width)}" height="4" rx="2" fill="${fill}"/>`;
      out.push(bar(BAR_W, t.track), w ? bar(w, t.accent) : "");
    }
    spoken.push(`${d.title} ${d.text.replace(/\s+/g, " ")}.`);
    y += ROW;
  });
  return card(t, y + 10, out.join(""), spoken.join(" "));
}
