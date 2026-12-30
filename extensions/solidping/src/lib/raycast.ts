import { Color, getPreferenceValues, Icon, Image } from "@raycast/api";

import { SolidPingClient } from "./client";
import { displayStatus, statusLabel } from "./format";
import { Check, Incident } from "./types";

let client: SolidPingClient | undefined;

/** One client per command run, built from the extension preferences. */
export function getClient(): SolidPingClient {
  if (!client) {
    const prefs = getPreferenceValues<Preferences>();
    client = new SolidPingClient({
      serverUrl: prefs.serverUrl ?? "",
      token: prefs.apiToken,
      organization: prefs.organization,
    });
  }
  return client;
}

export const STATUS_COLORS: Record<string, Color> = {
  up: Color.Green,
  down: Color.Red,
  degraded: Color.Orange,
  warning: Color.Yellow,
  validating: Color.Blue,
  created: Color.SecondaryText,
  stale: Color.SecondaryText,
  paused: Color.SecondaryText,
};

export function statusColor(status: string): Color {
  return STATUS_COLORS[status.toLowerCase()] ?? Color.SecondaryText;
}

export function statusIcon(status: string): Image.ImageLike {
  const s = status.toLowerCase();
  const source =
    s === "up"
      ? Icon.CheckCircle
      : s === "down"
        ? Icon.XMarkCircle
        : s === "degraded" || s === "warning"
          ? Icon.Warning
          : s === "paused"
            ? Icon.Pause
            : s === "validating" || s === "created"
              ? Icon.Clock
              : Icon.QuestionMarkCircle;
  return { source, tintColor: statusColor(s) };
}

export function checkStatusIcon(check: Check): Image.ImageLike {
  return statusIcon(displayStatus(check));
}

export function checkStatusTag(check: Check): { value: string; color: Color } {
  const status = displayStatus(check);
  return { value: statusLabel(status), color: statusColor(status) };
}

export function incidentIcon(incident: Incident): Image.ImageLike {
  if (incident.state !== "active") return { source: Icon.CheckCircle, tintColor: Color.Green };
  if (incident.acknowledgedAt) return { source: Icon.Eye, tintColor: Color.Orange };
  return { source: Icon.ExclamationMark, tintColor: Color.Red };
}

export function incidentTitle(incident: Incident): string {
  return incident.checkName || incident.title || incident.checkSlug || `Incident #${incident.number ?? ""}`;
}
