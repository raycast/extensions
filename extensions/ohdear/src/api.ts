import { AccessError, authorize, disconnect, ohdearUrl } from "./oauth";

export interface Check {
  id: number;
  type: string;
  label: string;
  enabled: boolean;
  latest_run_result: "succeeded" | "warning" | "failed" | "pending" | "errored-or-timed-out" | null;
  summary: string;
  active_snooze: boolean;
}

export interface Monitor {
  id: number;
  team_id: number;
  label: string;
  sort_url: string;
  type: "http" | "ping" | "tcp" | "ai";
  tags: string[];
  performance_check_settings?: { threshold_in_ms: number } | null;
  checks: Check[];
}

export async function fetchOhDear<T>(path: string, signal: AbortSignal, token: string): Promise<T> {
  const response = await fetch(`${ohdearUrl}/private-api/raycast${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    signal,
  });
  if (response.status === 401 || response.status === 403) {
    await disconnect(token);
    throw new AccessError();
  }
  if (response.status === 429) throw new Error("Too many requests. Try again in a minute.");
  if (!response.ok) throw new Error(`Oh Dear returned HTTP ${response.status}.`);
  return response.json() as Promise<T>;
}

interface MonitorPage {
  data: Monitor[];
  links: { next: string | null };
  team: { id: number; name: string };
  connection_id: string;
}

export async function monitors(token: string, signal: AbortSignal) {
  const sites: Monitor[] = [];
  let connection: string | undefined;
  for (let page = 1; ; page++) {
    const { data, links, team, connection_id } = await fetchOhDear<MonitorPage>(
      `/monitors?page[number]=${page}`,
      signal,
      token,
    );
    connection ??= connection_id;
    if (!connection || connection !== connection_id) throw new Error("Connection changed. Try again.");
    sites.push(...data);
    if (links.next === null) return { sites, team, connection };
  }
}

export async function directory() {
  return monitors(await authorize(), AbortSignal.timeout(25000));
}

export function report(site: Monitor, type = "uptime") {
  const paths: Record<string, string> = {
    performance: "uptime/report",
    cron: "scheduled-tasks/list",
    application_health: "application-health/run",
    dns: "dns/latest",
    lighthouse: "lighthouse/latest",
  };
  return `${ohdearUrl}/monitors/${site.id}/check/${paths[type] ?? `${type.replaceAll("_", "-")}/report`}`;
}

export function priority(check: Check) {
  switch (check.latest_run_result) {
    case "failed":
      return check.type === "uptime" ? 0 : 1;
    case "errored-or-timed-out":
      return 1;
    case "warning":
      return 2;
    case "succeeded":
      return 4;
    default:
      return 3;
  }
}
