import { dashboardUrl } from "./constants";

const units = [
  { seconds: 86400, name: "day" },
  { seconds: 3600, name: "hour" },
  { seconds: 60, name: "minute" },
  { seconds: 1, name: "second" },
];

// 45 → "45 seconds", 180 → "3 minutes", 5400 → "1 hour 30 minutes"
export function formatDuration(totalSeconds: number) {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return "0 seconds";

  const parts: string[] = [];
  let remaining = Math.round(totalSeconds);

  for (const { seconds, name } of units) {
    const count = Math.floor(remaining / seconds);
    if (count === 0) continue;

    parts.push(`${count} ${name}${count === 1 ? "" : "s"}`);
    remaining -= count * seconds;
  }

  return parts.slice(0, 2).join(" ");
}

export function isHttpUrl(value: string | null | undefined) {
  return /^https?:\/\//i.test(value ?? "");
}

// Used to tell whether two URLs point at the same page: ignores letter case in the host, the fragment and a trailing slash
export function normalizeUrl(value: string) {
  try {
    const url = new URL(value);
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return value.trim().replace(/\/$/, "");
  }
}

// Links to an item in the Better Stack dashboard. Team "0" stands for the team you're signed in to.
export function getDashboardUrl(resource: "monitors" | "heartbeats" | "incidents", id: string, teamId?: string | null) {
  return `${getDashboardListUrl(resource, teamId)}/${encodeURIComponent(id)}`;
}

// Links to a whole section of the dashboard, like all monitors or the on-call calendar
export function getDashboardListUrl(
  resource: "monitors" | "heartbeats" | "incidents" | "oncalls",
  teamId?: string | null,
) {
  return `${dashboardUrl}/team/${encodeURIComponent(teamId || "0")}/${resource}`;
}

// 90 → "1m", 5400 → "1h 30m", 200000 → "2d 7h". Short enough for a widget.
export function formatShortDuration(totalSeconds: number) {
  const minutes = Math.max(0, Math.floor(totalSeconds / 60));
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days > 0) return `${days}d ${hours % 24}h`;
  if (hours > 0) return `${hours}h ${minutes % 60}m`;
  return `${minutes}m`;
}
