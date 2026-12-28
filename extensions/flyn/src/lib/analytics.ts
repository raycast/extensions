/**
 * Turns one page of raw click events (GET /api/links/{id}/clicks, newest
 * first) into the numbers the Link Analytics view shows. Pure and unit tested.
 *
 * Honesty rules: when the API says more clicks exist than were fetched, every
 * window that reaches past the oldest fetched click is reported as a lower
 * bound ("at least"), and breakdowns are labelled as covering the fetched
 * clicks only. On Free the API returns null detail fields, so breakdowns are
 * empty and the view says why instead of showing "Unknown" for everything.
 */

import type { Click } from "./flyn-api";

export interface WindowCount {
  label: string;
  count: number;
  /** True when the real number may be higher (older clicks were not fetched). */
  atLeast: boolean;
}

export interface Breakdown {
  label: string;
  rows: { value: string; count: number }[];
}

export interface ClickSummary {
  fetched: number;
  total: number;
  complete: boolean;
  windows: WindowCount[];
  breakdowns: Breakdown[];
  lastClickAt: string | null;
  detailAvailable: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function summarizeClicks(
  clicks: Click[],
  options: { total: number; hasMore: boolean; advancedAnalytics: boolean; now?: Date; topN?: number },
): ClickSummary {
  const now = (options.now ?? new Date()).getTime();
  const topN = options.topN ?? 5;
  const times = clicks.map((c) => Date.parse(c.timestamp)).filter((t) => Number.isFinite(t));
  const oldest = times.length ? Math.min(...times) : null;

  const windows: WindowCount[] = [
    { label: "Last 24 hours", days: 1 },
    { label: "Last 7 days", days: 7 },
    { label: "Last 30 days", days: 30 },
  ].map(({ label, days }) => {
    const since = now - days * DAY_MS;
    const count = times.filter((t) => t >= since).length;
    // Older clicks were not fetched and the oldest fetched click is still
    // inside this window, so unfetched clicks may belong here too.
    const atLeast = options.hasMore && oldest !== null && oldest >= since;
    return { label, count, atLeast };
  });

  const fields: { key: keyof Click; label: string }[] = [
    { key: "country", label: "Countries" },
    { key: "device", label: "Devices" },
    { key: "browser", label: "Browsers" },
    { key: "os", label: "Operating systems" },
    { key: "referrer", label: "Referrers" },
  ];

  const breakdowns: Breakdown[] = options.advancedAnalytics
    ? fields.map(({ key, label }) => ({ label, rows: topValues(clicks, key, topN) })).filter((b) => b.rows.length > 0)
    : [];

  const newest = times.length ? Math.max(...times) : null;
  return {
    fetched: clicks.length,
    total: options.total,
    complete: !options.hasMore,
    windows,
    breakdowns,
    lastClickAt: newest === null ? null : new Date(newest).toISOString(),
    detailAvailable: options.advancedAnalytics,
  };
}

function topValues(clicks: Click[], key: keyof Click, topN: number): { value: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const click of clicks) {
    const raw = click[key];
    if (raw === null || raw === undefined || raw === "") continue;
    const value = key === "referrer" ? referrerHost(String(raw)) : String(raw);
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, topN)
    .map(([value, count]) => ({ value, count }));
}

/** "https://news.ycombinator.com/item?id=1" -> "news.ycombinator.com"; "Direct" stays. */
export function referrerHost(referrer: string): string {
  try {
    const u = new URL(referrer);
    return u.hostname.replace(/^www\./, "") || referrer;
  } catch {
    return referrer;
  }
}

export function formatCount(n: number): string {
  return new Intl.NumberFormat("en-US").format(n);
}

/**
 * Markdown for the click breakdown detail view. `retentionDays` comes from the
 * clicks response (30 on Free, null when there is no window) and `linkClicks`
 * is the link's all-time human click count, so an empty window on Free is not
 * reported as a link that was never clicked.
 */
export function summaryMarkdown(
  title: string,
  shortUrl: string,
  s: ClickSummary,
  context: { retentionDays?: number | null; linkClicks?: number } = {},
): string {
  const lines: string[] = [`# ${escapeMd(title)}`, "", `\`${shortUrl}\``, ""];

  if (s.total === 0) {
    const { retentionDays, linkClicks } = context;
    if (linkClicks !== undefined && linkClicks > 0 && retentionDays) {
      lines.push(
        `No clicks in the last ${retentionDays} days (Free shows the last ${retentionDays} days of click detail).`,
      );
    } else if (linkClicks !== undefined && linkClicks > 0) {
      lines.push("No click detail is available for this link right now.");
    } else {
      lines.push("No human clicks recorded yet.");
    }
    return lines.join("\n");
  }

  lines.push("## Recent clicks", "");
  lines.push("| Window | Human clicks |", "| --- | --- |");
  for (const w of s.windows) {
    lines.push(`| ${w.label} | ${w.atLeast ? "at least " : ""}${formatCount(w.count)} |`);
  }
  lines.push("");

  if (!s.complete) {
    lines.push(
      `_Based on the latest ${formatCount(s.fetched)} of ${formatCount(s.total)} clicks returned by the API._`,
      "",
    );
  }

  if (!s.detailAvailable) {
    lines.push(
      "Country, device, browser, operating system and referrer detail is part of Flyn Pro. On the Free plan the API returns clicks from the last 30 days without that detail.",
    );
    return lines.join("\n");
  }

  for (const b of s.breakdowns) {
    lines.push(`## ${b.label}`, "", "| | Clicks |", "| --- | --- |");
    for (const row of b.rows) lines.push(`| ${escapeMd(row.value)} | ${formatCount(row.count)} |`);
    lines.push("");
  }
  return lines.join("\n");
}

function escapeMd(s: string): string {
  return s.replace(/([\\`*_{}[\]<>|#])/g, "\\$1");
}
