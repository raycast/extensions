// How a site's state reads, shared by the list and the info page.

import { Color, Icon } from "@raycast/api";
import type { PendingUpdates, Site, VulnerabilitySeverity } from "./api/types";

export const ENVIRONMENT_LABELS: Record<string, { value: string; color: Color }> = {
  production: { value: "Production", color: Color.Green },
  staging: { value: "Staging", color: Color.Yellow },
  development: { value: "Development", color: Color.Blue },
  local: { value: "Local", color: Color.Purple },
};

const relativeTime = new Intl.RelativeTimeFormat("en-US", { numeric: "auto" });
const dateTime = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

export function timeAgo(iso: string): string {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 60) return relativeTime.format(-minutes, "minute");
  const hours = Math.round(minutes / 60);
  return hours < 48 ? relativeTime.format(-hours, "hour") : relativeTime.format(-Math.round(hours / 24), "day");
}

export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso));
}

export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export interface SiteState {
  label: string;
  icon: Icon;
  color: Color;
  /** Longer sentence for a tooltip or the info page. */
  detail: string;
}

/** From `connection_state`: the word the dashboard uses. */
export function siteState(site: Site): SiteState {
  const seen = site.last_seen_at ? `, last heard from ${timeAgo(site.last_seen_at)}` : "";
  switch (site.connection_state) {
    case "online":
      return { label: "Online", icon: Icon.CheckCircle, color: Color.Green, detail: `Online${seen}` };
    case "offline":
      return { label: "Offline", icon: Icon.XMarkCircle, color: Color.Red, detail: `Offline${seen}` };
    case "disconnected":
      return {
        label: "Disconnected",
        icon: Icon.WifiDisabled,
        color: Color.Orange,
        detail: "Disconnected: the agent no longer talks to ConstellaWP",
      };
    case "unreachable":
      // A local copy whose computer sleeps: no outage.
      return {
        label: "Unreachable",
        icon: Icon.Moon,
        color: Color.SecondaryText,
        detail: `Not answering, as a local site does when its computer sleeps${seen}`,
      };
    case "revoked":
      return { label: "Revoked", icon: Icon.MinusCircle, color: Color.SecondaryText, detail: "Revoked" };
    default:
      return {
        label: site.connection_state,
        icon: Icon.QuestionMarkCircle,
        color: Color.SecondaryText,
        detail: site.connection_state,
      };
  }
}

/** The list icon: the state, or a clock while a job holds the site. */
export function statusIcon(site: Site): { value: { source: Icon; tintColor: Color }; tooltip: string } {
  const state = siteState(site);
  if (site.busy) {
    return {
      value: { source: Icon.Clock, tintColor: Color.Blue },
      tooltip: `${state.label}, busy: an update, a backup or a restore is running`,
    };
  }
  return { value: { source: state.icon, tintColor: state.color }, tooltip: state.detail };
}

/** "7 updates", or undefined when there is none. */
export function updatesLabel(updates: PendingUpdates | undefined): string | undefined {
  if (!updates || updates.total <= 0) return undefined;
  return plural(updates.total, "update", "updates");
}

/** "WordPress, 6 plugins, 1 theme", or undefined. */
export function updatesBreakdown(updates: PendingUpdates | undefined): string | undefined {
  if (!updates || updates.total <= 0) return undefined;
  const parts: string[] = [];
  if (updates.core > 0) parts.push("WordPress");
  if (updates.plugins > 0) parts.push(plural(updates.plugins, "plugin", "plugins"));
  if (updates.themes > 0) parts.push(plural(updates.themes, "theme", "themes"));
  if (updates.translations > 0) parts.push(plural(updates.translations, "translation", "translations"));
  return parts.join(", ");
}

/** "2 vulnerabilities", or undefined when there is none or they are not shown. */
export function vulnerabilitiesLabel(count: number | null): string | undefined {
  if (!count) return undefined;
  return plural(count, "vulnerability", "vulnerabilities");
}

export const SEVERITIES: { value: VulnerabilitySeverity | "unrated"; title: string; color: Color }[] = [
  { value: "critical", title: "Critical", color: Color.Red },
  { value: "high", title: "High", color: Color.Orange },
  { value: "medium", title: "Medium", color: Color.Yellow },
  { value: "low", title: "Low", color: Color.Blue },
  { value: "none", title: "None", color: Color.SecondaryText },
  { value: "unrated", title: "Unrated", color: Color.SecondaryText },
];

export function severityOf(severity: VulnerabilitySeverity | null) {
  return SEVERITIES.find((entry) => entry.value === (severity ?? "unrated")) ?? SEVERITIES[SEVERITIES.length - 1];
}

/** A backup younger than this makes "update without a backup" the first choice. */
export const FRESH_BACKUP_MS = 3_600_000;

export function isFreshBackup(iso: string | null): boolean {
  return iso !== null && Date.now() - new Date(iso).getTime() < FRESH_BACKUP_MS;
}

/** "3 days ago (Dec 5, 2026, 3:12 PM)" or "none yet". */
export function backupAge(iso: string | null): string {
  return iso ? `${timeAgo(iso)} (${formatDateTime(iso)})` : "none yet";
}
