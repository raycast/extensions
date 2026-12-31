// What every card shares: the frame, the headline at the top, legends and meter rows. Pure.
import { base64Encode, utf8Bytes } from "../core/encoding";
import { doc, f, glassPanel, glyphWidth, glyphs, mdImage, clip, text } from "./svg";
import { type ChartTheme, type Level, LEVEL_WORD, levelColor } from "./theme";
import { vessel } from "./vessel";

/** Matches the detail pane's width, so text shows at the size it was drawn. */
export const CARD_W = 440;
export const PAD = 20;
export const INNER_W = CARD_W - PAD * 2;

export type Fact = { label: string; value: string };

export type Card = {
  /** The same facts in words, for VoiceOver. */
  alt: string;
  svg: (now: number) => string;
  /** A Markdown image for a detail pane. */
  image: (now: number, mode?: ImageMode) => string;
  /** False while more than the position of the line is changing, so it has to be drawn again. */
  settled: (now: number) => boolean;
  /** False when nothing on it moves, so it needs no frames at all. */
  moves: boolean;
};

/**
 * - `glides`: the line keeps moving by itself after `now`. Raycast shows pictures in a web page, which can do that.
 * - `unnamed`: leaves out the words, for Tinycast. It ignores them, and compares this text with the last one on every frame,
 *   so it starts with something that differs.
 */
export type ImageMode = "glides" | "unnamed";

/** Longer than any wait for the next reading. */
const GLIDE_MS = 60_000;

const SPLIT = "<!--live-->";
/** Base64 works in groups of three bytes, so parts of that length can be encoded on their own and joined. */
const encodePart = (s: string) => {
  const bytes = utf8Bytes(s);
  while (bytes.length % 3) bytes.push(32);
  return base64Encode(bytes);
};

/** The part of a card that glides. */
export type Glide = {
  /** Guide lines and labels. They stay put, but can change while a scale eases. */
  fixed: (now: number) => string;
  /** The lines as they are at `now`. */
  lines: (now: number) => string;
  /** Clip path for the lines. */
  clip: string;
  pxPerMs: number;
  /** False while more than the position is changing, such as a scale that is still easing. */
  settled: (now: number) => boolean;
};

/**
 * Builds a card. A gliding line only moves, so it is drawn and encoded once and then shifted.
 *
 * Keep the SVG small. For every frame, Tinycast goes through the whole Markdown letter by letter on the thread that also
 * scrolls: about 0.2 ms per 1000 characters (measured 2026-12-15).
 */
export function card(t: ChartTheme, height: number, still: string, alt: string, glide?: Glide): Card {
  const whole = doc(
    t,
    CARD_W,
    height,
    `${glassPanel(t, 0.5, 0.5, CARD_W - 1, height - 1, 16)}${still}${SPLIT}`,
    glide ? ["accentFade"] : [],
  );
  const [head, tail] = whole.split(SPLIT);
  const shift = (g: Glide, from: number, now: number, glides = false) => {
    const x = (from - now) * g.pxPerMs;
    const move = glides
      ? `<animateTransform attributeName="transform" type="translate" from="${x.toFixed(3)} 0" to="${(x - GLIDE_MS * g.pxPerMs).toFixed(3)} 0" dur="${GLIDE_MS}ms" fill="freeze"/>`
      : "";
    return `<g transform="translate(${f(x)} 0)">${move}`;
  };
  const draw = (g: Glide, at: number) => ({
    open: `${g.fixed(at)}<g clip-path="url(#${g.clip})">`,
    lines: `${g.lines(at)}</g></g>`,
  });
  let parts: { before: string; after: string } | undefined;
  let drawn: { at: number; open: string; lines: string } | undefined;
  return {
    alt,
    moves: !!glide,
    settled: (now) => !glide || glide.settled(now),
    svg: (now) => {
      if (!glide) return head + tail;
      const d = draw(glide, now);
      return head + d.open + shift(glide, now, now) + d.lines + tail;
    },
    image: (now, mode) => {
      if (!parts) {
        const [before, after] = mdImage("", mode === "unnamed" ? "" : alt, CARD_W).split("base64,");
        parts = { before: `${before}base64,${encodePart(head)}`, after: encodePart(tail) + after };
      }
      const before = mode === "unnamed" ? `![${Math.floor(now) % 1e5}${parts.before.slice(2)}` : parts.before;
      if (!glide) return parts.before + parts.after;
      if (!drawn || !glide.settled(drawn.at)) {
        const d = draw(glide, now);
        drawn = { at: now, open: encodePart(d.open), lines: encodePart(d.lines) };
      }
      return (
        before + drawn.open + encodePart(shift(glide, drawn.at, now, mode === "glides")) + drawn.lines + parts.after
      );
    },
  };
}

export const pillWidth = (word: string) => glyphWidth(word, 12, "medium") + 30;

export function statusPill(t: ChartTheme, x: number, y: number, word: string, color: string): string {
  const w = pillWidth(word);
  return `<rect x="${f(x)}" y="${y}" width="${f(w)}" height="22" rx="11" fill="${color}" fill-opacity="0.18"/><circle cx="${f(x + 13)}" cy="${y + 11}" r="4" fill="${color}"/>${glyphs(word, x + 22, y + 15.5, 12, t.fg, { weight: "medium" })}`;
}

/** Short readings stacked at the top right: value first, then what it is. */
function factList(t: ChartTheme, right: number, y: number, facts: Fact[]): string {
  return facts
    .slice(0, 2)
    .map(
      (fact, i) =>
        glyphs(fact.value, right, y + 12 + i * 34, 14, t.fg, { weight: "medium", anchor: "end" }) +
        text(right, y + 26 + i * 34, fact.label, { size: 11, fill: t.muted, anchor: "end" }),
    )
    .join("");
}

export type Headline = {
  value: string;
  unit: string;
  note: string;
  level: Level;
  /** Replaces "High", for things where low is bad. */
  word?: string;
  /** Up to two readings for the top right. */
  facts?: Fact[];
  /** Fill of the glass vessel, 0 to 1. Left out when the value has no natural full mark. */
  fill?: number;
  /** Where "High" starts, drawn on the vessel. Only where a limit means something. */
  limit?: number;
};

/** Takes up the first 88 px of a card. */
export function headline(t: ChartTheme, h: Headline): string {
  const x = h.fill === undefined ? PAD : PAD + 62;
  const valueW = glyphWidth(h.value, 46, "bold");
  const unitW = glyphWidth(h.unit, 23, "bold");
  const color = levelColor(t, h.level);
  return `${h.fill === undefined ? "" : vessel(t, PAD + 2, 18, 42, 62, { id: "v", level: h.fill, color, highLevel: h.limit })}
${glyphs(h.value, x, 52, 46, t.fg)}${glyphs(h.unit, x + valueW + 4, 52, 23, t.muted)}
${text(x, 76, clip(h.note, CARD_W - PAD - x - (h.facts?.length === 2 ? 90 : 0), 13), { size: 13, fill: t.muted })}
${h.level === "normal" ? "" : statusPill(t, x + valueW + unitW + 14, 26, h.word ?? LEVEL_WORD[h.level], color)}
${factList(t, CARD_W - PAD, 16, h.facts ?? [])}`;
}

/** Names for the lines in a chart, in a row. A single line needs none. */
export function legend(t: ChartTheme, x: number, y: number, items: { color: string; label: string }[]): string {
  let cx = x;
  return items
    .map((i) => {
      const out = `<rect x="${f(cx)}" y="${y - 6}" width="14" height="3" rx="1.5" fill="${i.color}"/>${text(cx + 20, y, i.label, { size: 12, fill: t.muted })}`;
      cx += 20 + i.label.length * 6.6 + 20;
      return out;
    })
    .join("");
}

export type MeterRow = { label: string; value: string; fill: number; color: string };
export const ROW_H = 28;

/** A name and a value over a thin bar. */
export function meterRow(t: ChartTheme, y: number, r: MeterRow): string {
  const w = Math.max(r.fill > 0 ? 4 : 0, INNER_W * Math.max(0, Math.min(1, r.fill)));
  return `${text(PAD, y + 11, clip(r.label, INNER_W - r.value.length * 7.4 - 12, 12), { size: 12, fill: t.fg })}${text(CARD_W - PAD, y + 11, r.value, { size: 12, fill: t.muted, anchor: "end" })}
<rect x="${PAD}" y="${y + 16}" width="${INNER_W}" height="5" rx="2.5" fill="${t.track}"/>${w ? `<rect x="${PAD}" y="${y + 16}" width="${f(w)}" height="5" rx="2.5" fill="${r.color}"/>` : ""}`;
}

export const meterRows = (t: ChartTheme, y: number, rows: MeterRow[]) =>
  rows.map((r, i) => meterRow(t, y + i * ROW_H, r)).join("");
