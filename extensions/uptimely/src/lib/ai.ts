import {
  buildTargetIndex,
  classifyStatus,
  computeUptimePercent,
  isHistoryTruncated,
  matchMonitors,
  targetKey,
} from "./uptime";
import type { UptimelyClient } from "./uptimely-client";

/**
 * The logic behind the AI tools, kept free of `@raycast/api` so the Node live
 * test runs exactly what Raycast AI runs.
 */

export type MonitorStatusAnswer = {
  query: string | null;
  totalMonitors: number;
  matched: number;
  down: number;
  degraded: number;
  monitors: {
    name: string;
    type: string;
    target: string | null;
    status: string;
    state: "up" | "degraded" | "down" | "unknown";
    probingSwitchedOff: boolean;
    uptimeLast30DaysPercent: number | null;
    /** True when the 30-day history was cut off, so no 30-day figure can be given. */
    uptimeIsPartial: boolean;
    statusSince: string | null;
    dashboardUrl: string;
  }[];
  note?: string;
};

/** How many matched monitors get a status-history lookup (each one is an API request). */
const MAX_HISTORY_LOOKUPS = 10;
/** Most monitor rows returned to the model; counts always cover every match. */
const MAX_ROWS = 25;
/** Most monitor names listed when nothing matches. */
const MAX_NAMES_IN_NOTE = 30;
const HISTORY_LIMIT = 200;

export async function checkMonitorStatus(
  client: UptimelyClient,
  query: string | undefined,
  projectSlug?: string,
): Promise<MonitorStatusAnswer> {
  const [monitors, config] = await Promise.all([
    client.listAllMonitors(),
    client.exportMonitorConfig().catch(() => undefined),
  ]);
  const targets = buildTargetIndex(config?.monitors ?? []);
  const matched = matchMonitors(monitors, query ?? "", targets);
  // Down monitors first, so the answer leads with what matters.
  const order = { down: 0, degraded: 1, unknown: 2, up: 3 } as const;
  matched.sort((a, b) => order[classifyStatus(a.status)] - order[classifyStatus(b.status)]);

  const shown = matched.slice(0, MAX_ROWS);
  const withHistory = new Set(shown.slice(0, MAX_HISTORY_LOOKUPS).map((m) => m.id));
  const rows = await Promise.all(
    shown.map(async (monitor) => {
      let uptime: number | null = null;
      let partial = false;
      let since: string | null = null;
      if (withHistory.has(monitor.id)) {
        try {
          const history = await client.getStatusHistory(monitor.id, { days: 30, limit: HISTORY_LIMIT });
          partial = isHistoryTruncated(history.data, HISTORY_LIMIT, history.window_days);
          uptime = partial ? null : computeUptimePercent(history.data, history.window_days);
          since = history.data[0]?.starts_at ?? null;
        } catch {
          // Status still answers the question; uptime is a bonus.
        }
      }
      return {
        name: monitor.name,
        type: monitor.monitor_type,
        target: targets.get(targetKey(monitor.name, monitor.monitor_type)) ?? null,
        status: monitor.status.name,
        state: classifyStatus(monitor.status),
        probingSwitchedOff: monitor.active_monitoring_disabled,
        uptimeLast30DaysPercent:
          uptime === null ? null : uptime >= 100 ? 100 : Math.min(Math.round(uptime * 100) / 100, 99.99),
        uptimeIsPartial: partial,
        statusSince: since,
        dashboardUrl: client.dashboardUrl(projectSlug, { monitorId: monitor.id }),
      };
    }),
  );

  const answer: MonitorStatusAnswer = {
    query: query?.trim() || null,
    totalMonitors: monitors.length,
    matched: matched.length,
    down: matched.filter((m) => classifyStatus(m.status) === "down").length,
    degraded: matched.filter((m) => classifyStatus(m.status) === "degraded").length,
    monitors: rows,
  };
  if (query?.trim() && matched.length === 0) {
    const names = monitors.slice(0, MAX_NAMES_IN_NOTE).map((m) => m.name.slice(0, 80));
    const more = monitors.length > MAX_NAMES_IN_NOTE ? ` and ${monitors.length - MAX_NAMES_IN_NOTE} more` : "";
    answer.note = `No monitor name or target matches "${query.trim()}". The project's monitors include: ${names.join(", ")}${more}.`;
  } else {
    const notes: string[] = [];
    if (monitors.truncated) notes.push(`Only the first ${monitors.length} monitors (by name) were read.`);
    if (matched.length > MAX_ROWS)
      notes.push(`Showing ${MAX_ROWS} of ${matched.length} monitors, down and degraded first.`);
    if (shown.length > MAX_HISTORY_LOOKUPS)
      notes.push(`Uptime is included for the first ${MAX_HISTORY_LOOKUPS} monitors only.`);
    if (notes.length > 0) answer.note = notes.join(" ");
  }
  return answer;
}

export type IncidentsAnswer = {
  activeOnly: boolean;
  incidents: {
    number: number | null;
    title: string;
    state: string;
    resolved: boolean;
    severity: string | null;
    declaredAt: string;
    monitors: string[];
    dashboardUrl: string;
  }[];
  hasMore: boolean;
};

export async function listIncidents(
  client: UptimelyClient,
  options: { activeOnly?: boolean; limit?: number },
  projectSlug?: string,
): Promise<IncidentsAnswer> {
  const limit = Math.min(Math.max(options.limit ?? 10, 1), 25);
  const page = await client.listIncidents({ limit, activeOnly: options.activeOnly });
  const details = await Promise.all(
    page.data.map((incident) => client.getIncident(incident.id).catch(() => undefined)),
  );
  return {
    activeOnly: Boolean(options.activeOnly),
    hasMore: page.has_more,
    incidents: page.data.map((incident, i) => ({
      number: incident.number,
      title: incident.title,
      state: incident.state.name,
      resolved: incident.state.is_resolved,
      severity: incident.severity?.name ?? null,
      declaredAt: incident.created_at,
      monitors: details[i]?.monitors.map((m) => m.name) ?? [],
      dashboardUrl: client.dashboardUrl(projectSlug, { incidentId: incident.id }),
    })),
  };
}
