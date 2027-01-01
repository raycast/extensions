import { Color, Icon, Image, getPreferenceValues, openExtensionPreferences } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { createHash } from "node:crypto";

import { classifyStatus, type StatusKind } from "./uptime";
import { UptimelyApiError, UptimelyClient, describeError, type StatusRef } from "./uptimely-client";

export function getPreferences(): Preferences {
  return getPreferenceValues<Preferences>();
}

/** A non-secret id for the project behind the current key, so cached data never leaks across keys. */
export function accountKey(): string {
  return createHash("sha256").update(getPreferences().apiKey.trim()).digest("hex").slice(0, 16);
}

export function getClient(): UptimelyClient {
  return new UptimelyClient({ apiKey: getPreferences().apiKey, userAgent: "uptimely-raycast/1.0" });
}

export function dashboardUrl(target?: { monitorId?: string; incidentId?: string }): string {
  return getClient().dashboardUrl(getPreferences().projectSlug, target);
}

const KIND_COLOR: Record<StatusKind, Color> = {
  up: Color.Green,
  degraded: Color.Yellow,
  down: Color.Red,
  unknown: Color.SecondaryText,
};

const KIND_ICON: Record<StatusKind, Icon> = {
  up: Icon.CheckCircle,
  degraded: Icon.Warning,
  down: Icon.XMarkCircle,
  unknown: Icon.QuestionMarkCircle,
};

/** Prefer the project's configured status color; fall back to a semantic one. */
export function statusColor(status: StatusRef | null | undefined): Color.ColorLike {
  if (status?.color && /^#[0-9a-f]{6}$/i.test(status.color)) return status.color;
  return KIND_COLOR[classifyStatus(status)];
}

export function statusIcon(status: StatusRef | null | undefined): Image.ImageLike {
  return { source: KIND_ICON[classifyStatus(status)], tintColor: statusColor(status) };
}

/** Error toast with a shortcut to fix the key when the key is the problem. */
export async function showApiErrorToast(error: unknown, title = "Uptimely request failed"): Promise<void> {
  const isKeyProblem = error instanceof UptimelyApiError && (error.isAuthError || error.code === "insufficient_scope");
  await showFailureToast(error, {
    title,
    message: describeError(error),
    primaryAction: isKeyProblem
      ? { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() }
      : undefined,
  });
}
