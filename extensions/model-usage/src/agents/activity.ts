import { formatTokenCount } from "./limit-resets.ts";
import type { UsageCardRow } from "./usage-card.ts";

export const DAY = 86400000;
export function dayKey(at: number): string {
  return new Date(at).toISOString().slice(0, 10);
}
export interface Activity {
  date: string;
  model: string;
  input: number;
  output: number;
  cached?: number;
  cost?: number;
  requests?: number;
}

const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0);
function compare(label: string, current: number, previous: number): UsageCardRow {
  const diff = current - previous;
  const value =
    previous === 0
      ? current === 0
        ? "No activity"
        : "New activity"
      : (diff > 0 ? "+" : "") + Number(((diff / previous) * 100).toFixed(1)) + "%";
  return { group: "Token trends · UTC", label, value };
}

export function tokenRows(
  daily: Record<string, number>,
  end: number,
  options: { completed?: boolean; local?: boolean; existingTotals?: boolean } = {},
): UsageCardRow[] {
  const series = Array.from({ length: 30 }, (_, i) => daily[dayKey(end - (29 - i) * DAY)] ?? 0);
  const total = sum(series);
  const group = options.local
    ? "Local tokens · UTC"
    : options.completed
      ? "Tokens · completed UTC days"
      : "Tokens · UTC";
  const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const range = date.format(end - 29 * DAY) + " – " + date.format(end);
  const rows: UsageCardRow[] = [{ group, label: "30-day activity", value: range, series }];
  if (!options.existingTotals) {
    if (!options.completed) rows.push({ group, label: "Today", value: formatTokenCount(series[29]) });
    rows.push({ group, label: "Yesterday", value: formatTokenCount(series[options.completed ? 29 : 28]) });
  }
  rows.push({ group, label: "Last 7 Days", value: formatTokenCount(sum(series.slice(-7))) });
  if (!options.existingTotals) rows.push({ group, label: "Last 30 Days", value: formatTokenCount(total) });
  const complete = options.completed ? series : series.slice(0, -1);
  rows.push({
    group,
    label: "Daily average · 7 full days",
    value: formatTokenCount(Math.round(sum(complete.slice(-7)) / 7)),
  });
  rows.push(
    compare("Yesterday vs day before", complete.at(-1)!, complete.at(-2)!),
    compare("7 full days vs prior 7", sum(complete.slice(-7)), sum(complete.slice(-14, -7))),
  );
  return rows;
}

export function activityRows(
  input: Activity[],
  now: number,
  options: { local?: boolean; completed?: boolean; skipTrend?: boolean } = {},
): UsageCardRow[] {
  const end = now - (options.completed ? DAY : 0);
  const first = dayKey(end - 29 * DAY),
    last = dayKey(end);
  const events = input.filter((e) => e.date >= first && e.date <= last);
  if (!events.length) return [];
  const daily: Record<string, number> = {};
  const models = new Map<string, number>();
  let total = 0,
    inputs = 0,
    cached = 0,
    cost = 0,
    priced = 0,
    requests = 0;
  for (const e of events) {
    const n = e.input + e.output;
    total += n;
    inputs += e.input;
    cached += e.cached ?? 0;
    requests += e.requests ?? 0;
    if (e.cost != null) {
      cost += e.cost;
      priced += n;
    }
    daily[e.date] = (daily[e.date] ?? 0) + n;
    models.set(e.model, (models.get(e.model) ?? 0) + n);
  }
  const rows = options.skipTrend ? [] : tokenRows(daily, end, options);
  if (!total) return rows;
  const scope = options.local ? "Local " : "";
  const sorted = [...models].sort((a, b) => b[1] - a[1]);
  const top = sorted.slice(0, 5);
  if (sorted.length > 5) top.push(["Other models", sum(sorted.slice(5).map(([, n]) => n))]);
  for (const [name, n] of top) {
    if (!n) continue;
    const share = n / total;
    rows.push({
      group: scope + "model mix · 30 days",
      label: name.replace(
        /^claude-(opus|sonnet|haiku|fable|mythos)-(\d+)-(\d+)$/i,
        (_, family, major, minor) => family[0].toUpperCase() + family.slice(1) + " " + major + "." + minor,
      ),
      value: formatTokenCount(n) + " · " + Math.round(share * 100) + "%",
      share,
    });
  }
  const group = scope + "efficiency · 30 days";
  rows.push({
    group,
    label: "Input / output",
    value: formatTokenCount(inputs).replace(" tokens", "") + " / " + formatTokenCount(total - inputs),
  });
  if (requests) rows.push({ group, label: "Requests", value: requests.toLocaleString("en-US") });
  if (inputs && events.every((e) => e.cached != null || !e.input))
    rows.push({
      group,
      label: "Cached input",
      value: formatTokenCount(cached) + " · " + Math.round((cached / inputs) * 100) + "%",
    });
  if (priced) {
    const partial = priced < total ? " · partial" : "";
    rows.push({
      group,
      label: (options.local ? "Est. API equivalent" : "Reported cost") + partial,
      value:
        cost > 0 && cost < 0.01
          ? "< $0.01"
          : "$" + cost.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    });
  }
  return rows;
}
