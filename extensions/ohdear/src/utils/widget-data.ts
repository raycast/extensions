import { LocalStorage } from "@raycast/api";
import { fetchOhDear, Monitor, priority, report } from "../api";

export const widgets = { "response-times": "Response Times", "open-issues": "Open Issues" };
export type WidgetName = keyof typeof widgets;
export type Settings = {
  sites: string[];
  tags: string[];
  checks: string[];
  warnings: boolean;
  snoozed: boolean;
  healthy?: boolean;
  hours: string;
  compact?: boolean;
};

export function settingsKey(name: WidgetName, connection: string) {
  return `oauth:${connection}:${name}`;
}

export async function settingsFor(name: WidgetName, connection: string): Promise<Settings> {
  const value = await LocalStorage.getItem<string>(settingsKey(name, connection));
  return value ? JSON.parse(value) : { sites: [], tags: [], checks: [], warnings: true, snoozed: false, hours: "1" };
}

function uptimeCheck(site: Monitor) {
  return site.checks.find((check) => check.enabled && check.type === "uptime");
}

export function canChart(site: Monitor) {
  return site.type !== "ai" && Boolean(uptimeCheck(site));
}

export function selectSites(all: Monitor[], settings: Settings) {
  if (!settings.sites.length && !settings.tags.length) return all;
  const byId = new Map(all.map((site) => [String(site.id), site]));
  const pinned = settings.sites.map((id) => byId.get(id)).filter((site) => site !== undefined);
  const tagged = all.filter(
    (site) => !settings.sites.includes(String(site.id)) && site.tags.some((tag) => settings.tags.includes(tag)),
  );
  return [...pinned, ...tagged];
}

export function issueList(sites: Monitor[], settings: Settings) {
  let checked = 0;
  let pending = 0;
  let hidden = 0;
  const healthy: { id: string; title: string; label: string }[] = [];
  const issues = sites
    .flatMap((site) => {
      const checks = site.checks.filter(
        (check) => check.enabled && (!settings.checks.length || settings.checks.includes(check.type)),
      );
      if (!checks.length) return [];
      checked += checks.length;
      const title = site.label || site.sort_url;
      if (settings.healthy && checks.every((check) => check.latest_run_result === "succeeded")) {
        healthy.push({
          id: String(site.id),
          title,
          label: `${checks.length} ${checks.length === 1 ? "check" : "checks"} passed`,
        });
        return [];
      }
      return checks.flatMap((check) => {
        const result = check.latest_run_result;
        if (result === "succeeded") return [];
        if (!result || result === "pending") {
          pending++;
          return [];
        }
        const warning = result === "warning";
        if ((warning && !settings.warnings) || (check.active_snooze && !settings.snoozed)) {
          hidden++;
          return [];
        }
        const down = check.type === "uptime" && result === "failed";
        const broken = check.type === "broken_links" && check.summary.match(/^(\d+) found$/);
        const label = broken
          ? `${broken[1]} broken ${broken[1] === "1" ? "link" : "links"}`
          : check.label || check.type;
        return [
          {
            id: String(check.id),
            title,
            url: report(site, check.type),
            label: down ? "Down" : label,
            summary: check.summary,
            snoozed: Boolean(check.active_snooze),
            priority: priority(check),
          },
        ];
      });
    })
    .sort((a, b) => a.priority - b.priority || a.title.localeCompare(b.title))
    .slice(0, 12);
  let title = settings.checks.length ? "Matching checks passed" : "All checks passed";
  if (!sites.length) title = "No matching monitors";
  else if (!checked) title = "No enabled checks match";
  else if (pending) title = "Waiting for results";
  else if (hidden) title = "No matching issues";
  return { title, count: sites.length, issues, healthy: healthy.slice(0, 12 - issues.length) };
}

interface Metric {
  date: string;
  total_time_in_seconds?: number | null;
  average_time_in_ms?: number | null;
  time_to_connect_in_ms?: number | null;
}

function timestamp(ms: number) {
  return new Date(ms).toISOString().slice(0, 19).replace(/\D/g, "");
}

export async function responseCharts(sites: Monitor[], hours: string, signal: AbortSignal, token: string) {
  const end = Date.now();
  const start = end - Number(hours) * 3600000;
  const group = hours === "24" ? "hour" : "minute";
  const query = `filter[start]=${timestamp(start)}&filter[end]=${timestamp(end)}&filter[group_by]=${group}`;
  const charts = await Promise.all(
    sites
      .filter(canChart)
      .slice(0, 12)
      .map(async (site) => {
        const { data } = await fetchOhDear<{ data: Metric[] }>(
          `/monitors/${site.id}/${site.type}-uptime-metrics?${query}`,
          signal,
          token,
        );
        const points = data
          .map((row) => {
            const time = Date.parse(row.date.replace(" ", "T") + "Z");
            const value =
              row.total_time_in_seconds != null
                ? row.total_time_in_seconds * 1000
                : (row.average_time_in_ms ?? row.time_to_connect_in_ms ?? null);
            // ClickHouse fills intervals without measurements with zeroes.
            if (value == null || value <= 0) return { time, value: null };
            return { time, value: value < 1 ? value : Math.round(value) };
          })
          .filter((point) => point.time >= start && point.time <= end)
          .sort((a, b) => a.time - b.time);
        const threshold = site.checks.some((c) => c.enabled && c.type === "performance")
          ? site.performance_check_settings?.threshold_in_ms
          : undefined;
        const uptime = uptimeCheck(site)?.latest_run_result;
        return {
          id: String(site.id),
          title: site.label || site.sort_url,
          url: report(site),
          points,
          threshold,
          uptime,
        };
      }),
  );
  return { charts, start, end, hours };
}
