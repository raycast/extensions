import type { ClearedApp, Summary } from "./engine.ts";
import { identifierKey } from "./identifiers.ts";

/**
 * An app or overflow row sent to the native panel. A zero count indicates unavailable
 * archive cardinality.
 */
export interface SummaryRow {
  name: string;
  identifier?: string;
  count: number;
  kept?: boolean;
  detail?: string;
}

/**
 * The complete JSON frame sent over stdin. The Swift Summary model validates this
 * contract before rendering.
 */
export interface PanelContent {
  kind?: "cleared" | "pending" | "replay" | "peek" | "activity" | "sample";
  placement?: "bottom" | "top" | "topRight" | "bottomRight";
  appearance?: "dark" | "light" | "system";
  duration?: "automatic" | "quick" | "extended";
  series?: { points: number[]; first: string; last: string; peak: string };
  title: string;
  subtitle?: string;
  rows: SummaryRow[];
  warning?: string;
}

/** Each app gets a row. If necessary, combine the tail so it fits on screen. */
export function breakdownRows(
  apps: ClearedApp[],
  nameOf: (identifier: string) => string,
  limit = 8,
): SummaryRow[] {
  const shown = apps.length > limit ? apps.slice(0, limit - 1) : apps;
  const rows: SummaryRow[] = shown.map(({ identifier, notifications }) => ({
    name: Array.from(
      nameOf(identifier).replace(/\s+/g, " ").trim() || "Unknown Source",
    )
      .slice(0, 120)
      .join(""),
    identifier: identifier.length <= 256 ? identifier : "",
    count: notifications,
  }));
  const rest = apps.slice(shown.length);
  if (rest.length)
    rows.push({
      name: `${rest.length} more apps`,
      count: rest.reduce((sum, app) => sum + app.notifications, 0),
    });
  return rows;
}

/**
 * Prefer an installed app name and otherwise use the last component for compact,
 * display-only text.
 */
export function displayName(names: Map<string, string>, id: string): string {
  const name = names.get(identifierKey(id));
  if (name) return name;
  const label = id.split(".").at(-1) || "Unknown Source";
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/**
 * Construct a count-aware result, including lower bounds and optional warnings. Never
 * infer a count from plist size.
 */
export function panelContent(
  summary: Summary & { apps: ClearedApp[]; kept?: number },
  names: Map<string, string>,
): PanelContent {
  const { apps, kept, message } = summary;
  const count = apps.reduce((sum, app) => sum + app.notifications, 0);
  const rows = breakdownRows(apps, (id) => displayName(names, id));
  const plus = apps.some((app) => !app.notifications) ? "+" : "";
  const title =
    summary.outcome === "empty"
      ? "Nothing to clear"
      : count
        ? `${count.toLocaleString("en-US")}${plus} notification${count === 1 && !plus ? "" : "s"} cleared`
        : "Notifications cleared";
  const detail = apps.length
    ? `${apps.length} app${apps.length === 1 ? "" : "s"}`
    : summary.title === "No unprotected apps to clear"
      ? "All selected apps are protected"
      : summary.title.startsWith("No eligible old")
        ? "No eligible old notifications"
        : undefined;
  const subtitle =
    [detail, kept ? `${kept} kept` : undefined].filter(Boolean).join(" · ") ||
    undefined;
  return { title, subtitle, rows, warning: message };
}
