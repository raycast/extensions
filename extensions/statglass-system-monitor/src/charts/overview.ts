// The overview: what needs attention first, then every metric in one row each. Pure.
import type { Problem } from "../alerts/problems";
import type { Point } from "../core/history";
import { CARD_W, type Card, INNER_W, PAD, card, pillWidth, statusPill } from "./card";
import { place, smoothPath } from "./scroll";
import { clip, clipGlyphs, f, glyphs, text } from "./svg";
import { type ChartTheme, type Level, LEVEL_WORD, type Metric, accentOf, levelColor } from "./theme";

export type OverviewRow = {
  metric: Metric | "temperature";
  label: string;
  value: string;
  /** Why there is no value. Takes the place of the chart. */
  missing?: string;
  level: Level;
  /** A line over the last minute, up to `max`. */
  history?: Point[];
  max?: number;
  /** Or a bar, for things that hardly move. */
  fill?: number;
};

export type OverviewCard = { problems: Problem[]; rows: OverviewRow[]; lagMs: number };

const HEAD_H = 72;
const ROW_H = 30;
const CHART_X = 120;
const CHART_W = 180;
const CHART_H = 18;

export function overviewCard(t: ChartTheme, c: OverviewCard): Card {
  const [first, ...rest] = c.problems;
  const color = first ? levelColor(t, first.level) : t.ok;
  const title = first?.title ?? "All clear";
  const detail = first?.detail ?? "Nothing needs your attention";
  const more = rest.length ? `, and ${rest.length} more` : "";
  const accent = (m: OverviewRow["metric"]) => (m === "temperature" ? t.muted : accentOf(m, t.appearance));
  const head = `<circle cx="${PAD + 6}" cy="${PAD + 8}" r="6" fill="${color}"/>${glyphs(clipGlyphs(title, INNER_W - 130, 22, "medium"), PAD + 24, PAD + 16, 22, t.fg, { weight: "medium" })}${first ? statusPill(t, CARD_W - PAD - pillWidth(LEVEL_WORD[first.level]), PAD - 3, LEVEL_WORD[first.level], color) : ""}${text(PAD + 24, PAD + 37, clip(detail + more, INNER_W - 24, 13), { size: 13, fill: t.muted })}`;
  const rows = c.rows
    .map((r, i) => {
      const y = HEAD_H + i * ROW_H;
      const mid = y + ROW_H / 2;
      const bar =
        r.fill === undefined
          ? ""
          : `<rect x="${CHART_X}" y="${mid - 3}" width="${CHART_W}" height="6" rx="3" fill="${t.track}"/><rect x="${CHART_X}" y="${mid - 3}" width="${f(Math.max(4, CHART_W * Math.min(1, r.fill)))}" height="6" rx="3" fill="${r.level === "normal" ? accent(r.metric) : levelColor(t, r.level)}"/>`;
      const value = r.missing
        ? text(CARD_W - PAD, mid + 4, clip(r.missing, CARD_W - PAD - CHART_X, 12), {
            size: 12,
            fill: t.muted,
            anchor: "end",
          })
        : `${r.level === "normal" ? "" : `<circle cx="${CHART_X + CHART_W + 12}" cy="${mid}" r="4" fill="${levelColor(t, r.level)}"/>`}${glyphs(r.value, CARD_W - PAD, mid + 5.5, 15, t.fg, { weight: "medium", anchor: "end" })}`;
      return `<line x1="${PAD}" y1="${y}" x2="${CARD_W - PAD}" y2="${y}" stroke="${t.hairline}"/>${text(PAD, mid + 4.5, r.label, { size: 13, fill: t.fg })}${bar}${value}`;
    })
    .join("");
  const spoken = c.rows.map((r) => ` ${r.label} ${r.missing ?? r.value}.`).join("");
  return card(
    t,
    HEAD_H + c.rows.length * ROW_H + 4,
    `${head}${rows}<defs><clipPath id="sp"><rect x="${CHART_X}" y="${HEAD_H}" width="${CHART_W}" height="${c.rows.length * ROW_H}"/></clipPath></defs>`,
    `${title}. ${detail}.${rest.map((p) => ` ${p.title}. ${p.detail}.`).join("")}${spoken}`,
    {
      clip: "sp",
      pxPerMs: CHART_W / 60_000,
      settled: () => true,
      fixed: () => "",
      lines: (now) =>
        c.rows
          .map((r, i) => {
            if (r.missing || !r.history || r.history.length < 2) return "";
            const base = HEAD_H + i * ROW_H + (ROW_H + CHART_H) / 2;
            const xs = place(r.history, now, CHART_W, 60_000, c.lagMs);
            const max = r.max || 1;
            const d = smoothPath(
              r.history.map((p, k): [number, number] => [CHART_X + xs[k], base - Math.min(1, p.value / max) * CHART_H]),
            );
            return `<path d="${d}" fill="none" stroke="${accent(r.metric)}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>`;
          })
          .join(""),
    },
  );
}
