// The history pane: one row per value over the last hour, day or week. Pure.
import { percent, rate, temperature } from "../core/format";
import { type LogKey, type LogRow, type Slot, summarize } from "../core/log";
import { CARD_W, type Card, PAD, card } from "./card";
import { roundTop } from "./scale";
import { glyphs, text } from "./svg";
import { type ChartTheme, type Metric, accentOf } from "./theme";

export type Range = "hour" | "day" | "week";
export const RANGES: Range[] = ["hour", "day", "week"];
const HOUR = 3600_000;
export const RANGE: Record<Range, { title: string; short: string; ms: number; slots: number }> = {
  // No more slots than minutes, or every second one would be empty.
  hour: { title: "Last hour", short: "1 hour", ms: HOUR, slots: 60 },
  day: { title: "Last 24 hours", short: "24 hours", ms: 24 * HOUR, slots: 96 },
  week: { title: "Last 7 days", short: "7 days", ms: 7 * 24 * HOUR, slots: 112 },
};

type Row = { key: LogKey; label: string; metric: Metric; show: (v: number) => string; max?: number; least?: number };

const CHART_X = 104;
const CHART_W = 216;
const ROW_H = 36;
const CHART_H = 26;
const HEAD_H = 50;

/** "14:05" within a day, "Tue 14:05" beyond it. */
export function when(at: number, now: number): string {
  const d = new Date(at);
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return now - at < 20 * HOUR ? time : `${d.toLocaleDateString("en-US", { weekday: "short" })} ${time}`;
}

/** The average as a line on a light fill, and the peaks as a fainter band above it. */
function sparkline(slots: Slot[], color: string, max: number, y: number): string {
  const step = CHART_W / slots.length;
  const tenth = (v: number) => Math.round(v * 10) / 10;
  const X = (i: number) => tenth(CHART_X + (i + 0.5) * step);
  const Y = (v: number) => tenth(y + CHART_H - (Math.max(0, Math.min(max, v)) / max) * CHART_H);
  let out = "";
  let run: { i: number; mean: number; max: number }[] = [];
  const flush = () => {
    if (run.length === 1) out += `<circle cx="${X(run[0].i)}" cy="${Y(run[0].mean)}" r="1.2" fill="${color}"/>`;
    if (run.length > 1) {
      const means = run.map((p) => `${X(p.i)} ${Y(p.mean)}`);
      const peaks = run.map((p) => `${X(p.i)} ${Y(p.max)}`);
      out += `<path d="M${peaks.join("L")}L${[...means].reverse().join("L")}Z" fill="${color}" fill-opacity="0.28"/>`;
      out += `<path d="M${means.join("L")}L${X(run[run.length - 1].i)} ${y + CHART_H}L${X(run[0].i)} ${y + CHART_H}Z" fill="${color}" fill-opacity="0.12"/>`;
      out += `<path d="M${means.join("L")}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>`;
    }
    run = [];
  };
  // A hole means nobody was watching, so the line breaks there.
  slots.forEach((s, i) => (s ? run.push({ i, ...s }) : flush()));
  flush();
  return out;
}

export function historyCard(
  t: ChartTheme,
  o: { rows: LogRow[]; range: Range; now: number; unit: "c" | "f" },
): Card | undefined {
  const { title, ms, slots } = RANGE[o.range];
  const from = o.now - ms;
  const kinds: Row[] = [
    { key: "cpu", label: "CPU", metric: "cpu", show: percent, max: 100 },
    { key: "gpu", label: "GPU", metric: "gpu", show: percent, max: 100 },
    { key: "memory", label: "Memory", metric: "memory", show: percent, max: 100 },
    { key: "disk", label: "Disk", metric: "disk", show: percent, max: 100 },
    { key: "rx", label: "Download", metric: "network", show: rate, least: 1e5 },
    { key: "temperature", label: "Temperature", metric: "power", show: (v) => temperature(v, o.unit), max: 110 },
  ];
  const found = kinds.flatMap((k) => {
    const s = summarize(o.rows, k.key, from, o.now, slots);
    return s ? [{ ...k, s }] : [];
  });
  if (!found.length) return undefined;
  const spoken: string[] = [];
  const body = found
    .map(({ label, metric, show, s, ...k }, i) => {
      const y = HEAD_H + i * ROW_H;
      const mid = y + ROW_H / 2;
      const max = k.max ?? roundTop(s.max, k.least ?? 1);
      spoken.push(`${label} ${show(s.mean)} on average, ${show(s.max)} at most, at ${when(s.maxAt, o.now)}.`);
      return `<line x1="${PAD}" y1="${y}" x2="${CARD_W - PAD}" y2="${y}" stroke="${t.hairline}"/>${text(PAD, mid + 4.5, label, { size: 13, fill: t.fg })}${sparkline(s.slots, accentOf(metric, t.appearance), max, y + 5)}${glyphs(show(s.mean), CARD_W - PAD, mid - 1, 13, t.fg, { weight: "medium", anchor: "end" })}${text(CARD_W - PAD, mid + 12, `max ${show(s.max)}`, { size: 11, fill: t.muted, anchor: "end" })}`;
    })
    .join("");
  const bottom = HEAD_H + found.length * ROW_H;
  const first = o.rows.find((r) => r.at >= from)?.at ?? o.now;
  // A log that began within the range says so, or the empty part would look like a fault.
  const note = first - from > ms * 0.04 ? `Recorded since ${when(first, o.now)}` : "Average and highest";
  return card(
    t,
    bottom + 24,
    `${glyphs(title, PAD, 33, 20, t.fg, { weight: "medium" })}${text(CARD_W - PAD, 32, note, { size: 12, fill: t.muted, anchor: "end" })}${body}<line x1="${PAD}" y1="${bottom}" x2="${CARD_W - PAD}" y2="${bottom}" stroke="${t.hairline}"/>${text(CHART_X, bottom + 15, when(from, o.now), { size: 11, fill: t.muted })}${text(CHART_X + CHART_W, bottom + 15, "Now", { size: 11, fill: t.muted, anchor: "end" })}`,
    `${title}. ${spoken.join(" ")}`,
  );
}
