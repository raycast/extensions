import { cached, request } from "../project-insights/api";
import { ProjectSelection, timeWindow } from "../project-insights/types";
export type VisitCounts = { visitors: number; pageviews: number };
export type TrafficDay = VisitCounts & { timestamp: string };
export type AnalyticsData = {
  current: VisitCounts;
  previous: VisitCounts;
  days: TrafficDay[];
  since: string;
  until: string;
  updatedAt: number;
};
export function percentageChange(current: number, previous: number): string {
  if (previous === 0) return current === 0 ? "0%" : "New";
  const change = ((current - previous) / previous) * 100;
  return `${change > 0 ? "+" : ""}${change.toFixed(1)}%`;
}
function counts(value: VisitCounts) {
  if (
    !value ||
    !Number.isFinite(value.visitors) ||
    !Number.isFinite(value.pageviews) ||
    value.visitors < 0 ||
    value.pageviews < 0
  )
    throw new Error("Vercel returned invalid analytics counts");
  return value;
}
export function loadAnalytics(selection: ProjectSelection, force = false): Promise<AnalyticsData> {
  return cached(
    "web-analytics",
    selection,
    async () => {
      const window = timeWindow(selection.period);
      const url = (path: string, since: string, until: string) => {
        const url = new URL(`https://api.vercel.com/v1/query/web-analytics/visits/${path}`);
        url.searchParams.set("projectId", selection.projectId);
        if (selection.teamId) url.searchParams.set("teamId", selection.teamId);
        url.searchParams.set("since", since);
        url.searchParams.set("until", until);
        return url;
      };
      const previousEnd = new Date(Date.parse(window.since) - 1).toISOString();
      const previousStart = new Date(Date.parse(window.since) - window.duration).toISOString();
      const daily = url("aggregate", window.since, window.until);
      daily.searchParams.set("by", "day");
      daily.searchParams.set("limit", "100");
      const [current, previous, trend] = await Promise.all([
        request<{ data: VisitCounts }>(url("count", window.since, window.until)),
        request<{ data: VisitCounts }>(url("count", previousStart, previousEnd)),
        request<{ data: TrafficDay[] }>(daily),
      ]);
      if (!Array.isArray(trend.data)) throw new Error("Vercel returned an invalid daily traffic series");
      const days = trend.data
        .map((day) => {
          counts(day);
          if (!Number.isFinite(Date.parse(day.timestamp)))
            throw new Error("Vercel returned an invalid analytics timestamp");
          return day;
        })
        .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
      return {
        current: counts(current.data),
        previous: counts(previous.data),
        days,
        since: window.since,
        until: window.until,
        updatedAt: Date.now(),
      };
    },
    force,
  );
}
