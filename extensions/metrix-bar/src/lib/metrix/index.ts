import type { z } from "zod";

import { isDashboardID } from "../deeplinks";
import { MetrixError } from "./errors";
import {
  type AppInfo,
  appInfoSchema,
  type ConnectionPreferences,
  type Dashboard,
  type DashboardDetail,
  dashboardDetailSchema,
  type DashboardPatch,
  dashboardSchema,
  dashboardsResponseSchema,
  type GroupSummary,
  groupsResponseSchema,
  type InboxDetail,
  inboxDetailSchema,
  inboxesResponseSchema,
  type InboxMessage,
  inboxMessagesResponseSchema,
  type InboxParsedMessage,
  inboxParsedMessageSchema,
  type InboxSummary,
  type PanelAction,
  type PanelState,
  panelStateSchema,
  registriesResponseSchema,
  type RegistrySummary,
  registrySummarySchema,
} from "./schemas";
import { NETWORK_TIMEOUT_MS, REGISTRY_REFRESH_TIMEOUT_MS, type RequestOptions, sendRequest } from "./transport";

export { type ConnectionErrorKind, MetrixError } from "./errors";
export type {
  AppInfo,
  ConnectionPreferences,
  Dashboard,
  DashboardDetail,
  DashboardPatch,
  GroupSummary,
  InboxAddress,
  InboxDetail,
  InboxMessage,
  InboxParsedMessage,
  InboxSummary,
  PanelAction,
  PanelState,
  RegistryEntry,
  RegistrySummary,
} from "./schemas";

function parseResponse<T>(body: string, schema: z.ZodType<T>, errorMessage: string): T {
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    // Response bodies may contain private data; show only a fixed diagnostic.
    throw new MetrixError("response", errorMessage);
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new MetrixError("response", errorMessage);
  }
  return parsed.data;
}

async function requestJSON<T>(
  preferences: ConnectionPreferences,
  options: RequestOptions,
  schema: z.ZodType<T>,
  errorMessage: string,
): Promise<T> {
  const { body } = await sendRequest(preferences, options);
  return parseResponse(body, schema, errorMessage);
}

function assertDashboardID(id: string): string {
  if (!isDashboardID(id)) {
    throw new MetrixError("configuration", "Invalid dashboard ID.");
  }
  return encodeURIComponent(id);
}

export function fetchAppInfo(preferences: ConnectionPreferences, signal?: AbortSignal): Promise<AppInfo> {
  return requestJSON(
    preferences,
    { path: "/v0/app", signal },
    appInfoSchema,
    "Metrix.Bar returned invalid app metadata. Update the app and try again.",
  );
}

export async function fetchDashboards(preferences: ConnectionPreferences, signal?: AbortSignal): Promise<Dashboard[]> {
  const result = await requestJSON(
    preferences,
    { path: "/v0/dashboards", signal },
    dashboardsResponseSchema,
    "Metrix.Bar returned an invalid dashboard list. Update the app and try again.",
  );
  return result.dashboards;
}

export function fetchDashboardDetail(
  preferences: ConnectionPreferences,
  id: string,
  signal?: AbortSignal,
): Promise<DashboardDetail> {
  return requestJSON(
    preferences,
    { path: `/v0/dashboards/${assertDashboardID(id)}`, signal },
    dashboardDetailSchema,
    "Metrix.Bar returned an invalid dashboard snapshot.",
  );
}

export function actDashboardPanel(
  preferences: ConnectionPreferences,
  id: string,
  action: PanelAction,
  signal?: AbortSignal,
): Promise<PanelState> {
  return requestJSON(
    preferences,
    {
      method: "POST",
      path: `/v0/dashboards/${assertDashboardID(id)}/panel`,
      body: { action },
      timeoutMs: NETWORK_TIMEOUT_MS,
      signal,
    },
    panelStateSchema,
    "Metrix.Bar returned an invalid panel state.",
  );
}

export async function refreshDashboard(
  preferences: ConnectionPreferences,
  id: string,
  signal?: AbortSignal,
): Promise<void> {
  await sendRequest(preferences, {
    method: "POST",
    path: `/v0/dashboards/${assertDashboardID(id)}/refresh`,
    expectedStatuses: [200, 202, 204],
    signal,
  });
}

export async function refreshAllEnabledDashboards(
  preferences: ConnectionPreferences,
  signal?: AbortSignal,
): Promise<{ refreshed: number; failed: number; total: number }> {
  const dashboards = await fetchDashboards(preferences, signal);
  const enabled = dashboards.filter((dashboard) => dashboard.enabled);
  if (enabled.length === 0) return { refreshed: 0, failed: 0, total: 0 };

  const results = await Promise.allSettled(
    enabled.map((dashboard) => refreshDashboard(preferences, dashboard.id, signal)),
  );
  const refreshed = results.filter((result) => result.status === "fulfilled").length;
  return { refreshed, failed: enabled.length - refreshed, total: enabled.length };
}

export function setDashboardEnabled(
  preferences: ConnectionPreferences,
  id: string,
  enabled: boolean,
  signal?: AbortSignal,
): Promise<Dashboard> {
  return requestJSON(
    preferences,
    {
      method: "PUT",
      path: `/v0/dashboards/${assertDashboardID(id)}/enabled`,
      body: { enabled },
      signal,
    },
    dashboardSchema,
    "Metrix.Bar returned an invalid dashboard summary.",
  );
}

export function patchDashboard(
  preferences: ConnectionPreferences,
  id: string,
  patch: DashboardPatch,
  signal?: AbortSignal,
): Promise<Dashboard> {
  return requestJSON(
    preferences,
    {
      method: "PATCH",
      path: `/v0/dashboards/${assertDashboardID(id)}`,
      body: patch,
      signal,
    },
    dashboardSchema,
    "Metrix.Bar returned an invalid dashboard summary.",
  );
}

export async function fetchGroups(preferences: ConnectionPreferences, signal?: AbortSignal): Promise<GroupSummary[]> {
  const result = await requestJSON(
    preferences,
    { path: "/v0/groups", signal },
    groupsResponseSchema,
    "Metrix.Bar returned an invalid group list.",
  );
  return result.groups;
}

export async function fetchRegistries(
  preferences: ConnectionPreferences,
  includeEntries = true,
  signal?: AbortSignal,
): Promise<RegistrySummary[]> {
  const result = await requestJSON(
    preferences,
    {
      path: "/v0/registries",
      query: includeEntries ? { include_entries: true } : undefined,
      timeoutMs: NETWORK_TIMEOUT_MS,
      signal,
    },
    registriesResponseSchema,
    "Metrix.Bar returned an invalid registry list.",
  );
  return result.registries;
}

export function refreshRegistry(
  preferences: ConnectionPreferences,
  registryId: string,
  signal?: AbortSignal,
): Promise<RegistrySummary> {
  return requestJSON(
    preferences,
    {
      method: "POST",
      path: `/v0/registries/${encodeURIComponent(registryId)}/refresh`,
      timeoutMs: REGISTRY_REFRESH_TIMEOUT_MS,
      signal,
    },
    registrySummarySchema,
    "Metrix.Bar returned an invalid registry summary.",
  );
}

export async function fetchInboxes(preferences: ConnectionPreferences, signal?: AbortSignal): Promise<InboxSummary[]> {
  const result = await requestJSON(
    preferences,
    { path: "/v0/inboxes", timeoutMs: NETWORK_TIMEOUT_MS, signal },
    inboxesResponseSchema,
    "Metrix.Bar returned an invalid inbox list.",
  );
  return result.inboxes;
}

export function fetchInboxDetail(
  preferences: ConnectionPreferences,
  inboxId: string,
  signal?: AbortSignal,
): Promise<InboxDetail> {
  return requestJSON(
    preferences,
    { path: `/v0/inboxes/${encodeURIComponent(inboxId)}`, timeoutMs: NETWORK_TIMEOUT_MS, signal },
    inboxDetailSchema,
    "Metrix.Bar returned invalid inbox details.",
  );
}

export function updateInboxPaused(
  preferences: ConnectionPreferences,
  inboxId: string,
  paused: boolean,
  signal?: AbortSignal,
): Promise<InboxDetail> {
  return requestJSON(
    preferences,
    {
      method: "PATCH",
      path: `/v0/inboxes/${encodeURIComponent(inboxId)}`,
      body: { paused },
      timeoutMs: NETWORK_TIMEOUT_MS,
      signal,
    },
    inboxDetailSchema,
    "Metrix.Bar returned invalid inbox details.",
  );
}

export async function fetchInboxMessages(
  preferences: ConnectionPreferences,
  inboxId: string,
  limit = 50,
  signal?: AbortSignal,
): Promise<InboxMessage[]> {
  const result = await requestJSON(
    preferences,
    {
      path: `/v0/inboxes/${encodeURIComponent(inboxId)}/messages`,
      query: { limit },
      timeoutMs: NETWORK_TIMEOUT_MS,
      signal,
    },
    inboxMessagesResponseSchema,
    "Metrix.Bar returned an invalid inbox message list.",
  );
  return result.messages;
}

export function fetchInboxMessageDetail(
  preferences: ConnectionPreferences,
  inboxId: string,
  seq: number,
  signal?: AbortSignal,
): Promise<InboxParsedMessage> {
  return requestJSON(
    preferences,
    {
      path: `/v0/inboxes/${encodeURIComponent(inboxId)}/messages/${seq}`,
      query: { format: "parsed" },
      timeoutMs: NETWORK_TIMEOUT_MS,
      signal,
    },
    inboxParsedMessageSchema,
    "Metrix.Bar returned an invalid inbox message.",
  );
}
