import {
  breakdownRows,
  displayName,
  panelContent,
  type PanelContent,
} from "./breakdown.ts";
import type { NotificationSource } from "./engine.ts";
import { identifierKey } from "./identifiers.ts";
import type { Rule } from "./rules.ts";
import {
  periodTotals,
  windowDays,
  totalCount,
  type LastClear,
  type Statistics,
} from "./statistics.ts";

/** Compact elapsed time for a live card. A future timestamp is treated as just delivered. */
export function timeAgo(timestamp: number, now = Date.now()): string {
  const minutes = Math.floor((now - timestamp) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return minutes + "m";
  if (minutes < 1440) return Math.floor(minutes / 60) + "h";
  return Math.floor(minutes / 1440) + "d";
}

/**
 * Summarize a read-only snapshot. Keep uncounted deliveries visible without assigning
 * them a fictional quantity.
 */
export function peekContent(
  sources: NotificationSource[],
  rules: Rule[],
  names: Map<string, string>,
  now = Date.now(),
): PanelContent {
  if (!sources.length)
    return {
      kind: "peek",
      title: "Nothing waiting",
      subtitle: "Notification Center is clear",
      rows: [],
    };
  const kept = new Set(rules.map((rule) => identifierKey(rule.identifier)));
  const total = totalCount(sources);
  const unknown = sources.some((app) => app.notifications === 0);
  const protectedCount = sources.reduce(
    (sum, app) =>
      sum + (kept.has(identifierKey(app.identifier)) ? app.notifications : 0),
    0,
  );
  const protectedArchives = sources.some(
    (app) => !app.notifications && kept.has(identifierKey(app.identifier)),
  );
  const rows = breakdownRows(sources, (id) => displayName(names, id)).map(
    (row, index) => {
      if (row.identifier === undefined) return row;
      const source = sources[index];
      return {
        ...row,
        kept: kept.has(identifierKey(source.identifier)),
        detail: source.latest ? timeAgo(source.latest, now) : undefined,
      };
    },
  );
  const title = total
    ? `${total.toLocaleString("en-US")}${unknown ? "+" : ""} notification${total === 1 && !unknown ? "" : "s"} waiting`
    : "Notifications waiting";
  const locked = protectedCount
    ? `${protectedCount}${protectedArchives ? "+" : ""} protected`
    : protectedArchives
      ? "Protected archives"
      : "";
  const subtitle = [
    `${sources.length} app${sources.length === 1 ? "" : "s"}`,
    locked,
  ]
    .filter(Boolean)
    .join(" · ");
  return { kind: "peek", title, subtitle, rows };
}

/**
 * Reconstruct the last nonempty result and label its timestamp so a replay cannot be
 * mistaken for a new clear.
 */
export function replayContent(
  last: LastClear,
  names: Map<string, string>,
): PanelContent {
  const result = panelContent(
    { apps: last.apps, kept: last.kept, title: "", outcome: "cleared" },
    names,
  );
  const stamp = new Date(last.at).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  return {
    ...result,
    kind: "replay",
    subtitle: `Last clear · ${stamp}${last.kept ? " · " + last.kept + " kept" : ""}`,
    warning: last.incomplete
      ? "This clear completed with a warning."
      : undefined,
  };
}

/**
 * Build a week or month of local calendar buckets and rank the apps in that exact
 * reporting period.
 */
export function activityContent(
  stats: Statistics,
  period: "week" | "month",
  names: Map<string, string>,
  now = new Date(),
): PanelContent {
  const length = period === "week" ? 7 : 30;
  const days = windowDays(stats, length, now);
  const totals = periodTotals(stats, period, now);
  const points = days.map((day) => totalCount(day.counts));
  const total = totalCount(totals.counts);
  if (!totals.runs)
    return {
      kind: "activity",
      title: "No clears recorded",
      subtitle: `Last ${length} days`,
      rows: [],
    };
  const peak = Math.max(...points);
  const first = new Date(days[0].day + "T12:00:00").toLocaleDateString(
    undefined,
    { month: "short", day: "numeric" },
  );
  return {
    kind: "activity",
    title: `${total.toLocaleString("en-US")} notification${total === 1 ? "" : "s"} cleared`,
    subtitle: `Last ${length} days · ${totals.runs} run${totals.runs === 1 ? "" : "s"}`,
    series: {
      points,
      first,
      last: "Today",
      peak: `Peak ${peak.toLocaleString("en-US")}`,
    },
    rows: breakdownRows(totals.counts, (id) => displayName(names, id), 5),
  };
}

/** Earlier versions kept totals without dates. A breakdown is still useful
 * even if none of those counts can be assigned to a particular day. */
export function breakdownContent(
  totals: Pick<Statistics, "runs" | "counts">,
  names: Map<string, string>,
  label: string,
  identifier?: string,
): PanelContent {
  const counts =
    identifier === undefined
      ? totals.counts
      : totals.counts.filter(
          (row) => identifierKey(row.identifier) === identifierKey(identifier),
        );
  const n = totalCount(counts);
  const labelDetail =
    identifier === undefined
      ? `${totals.runs} run${totals.runs === 1 ? "" : "s"}`
      : `${Math.round((100 * n) / Math.max(1, totalCount(totals.counts)))}% of total`;
  return {
    kind: "activity",
    title: `${n.toLocaleString("en-US")} notification${n === 1 ? "" : "s"} cleared`,
    subtitle: `${label} · ${labelDetail}`,
    rows: breakdownRows(counts, (id) => displayName(names, id)),
  };
}
