import { z } from "zod";

import { isDashboardID } from "../deeplinks";

export interface ConnectionPreferences {
  apiUrl: string;
  apiToken: string;
}

export type PanelAction = "open" | "close" | "toggle" | "window" | "fullscreen" | "app";
export type DashboardPatch = { name: string } | { pinned: boolean } | { group: string };

const dashboardIdSchema = z.string().refine(isDashboardID);

export const dashboardSchema = z.object({
  id: dashboardIdSchema,
  dashboard_id: z.string(),
  name: z.string(),
  title: z.string().optional(),
  icon: z.string().optional(),
  description: z.string().optional(),
  category: z.string().optional(),
  group: z.string().optional(),
  pinned: z.boolean(),
  enabled: z.boolean(),
  disabled_reason: z.string().optional(),
  status: z.string(),
  protocol_version: z.string(),
  version: z.string().optional(),
  docs: z.string().optional(),
  etag: z.string().optional(),
  homepage: z.string().optional(),
  license: z.string().optional(),
  min_app_version: z.string().optional(),
  revision: z.number().optional(),
  update_available: z.boolean().optional(),
  update_incompatible: z.boolean().optional(),
});

export const dashboardsResponseSchema = z.object({
  dashboards: z.array(dashboardSchema),
});

export const dashboardDetailSchema = z.object({
  id: dashboardIdSchema,
  status: z.string(),
  updated_at: z.string(),
  revision: z.number(),
  error: z.string().optional(),
  widget_error: z.string().optional(),
  docs: z.string().optional(),
});

export const panelStateSchema = z.object({
  id: z.string(),
  open: z.boolean(),
  mode: z.string().nullable(),
  source: z.string().nullable(),
  full_screen: z.boolean(),
  always_on_top: z.boolean(),
  always_on_top_supported: z.boolean(),
  always_on_top_effective: z.boolean().nullable(),
});

export const appInfoSchema = z.object({
  platform: z.string(),
  arch: z.string(),
  build_kind: z.string(),
  plus: z.boolean(),
  free_dashboard_limit: z.number(),
  protocol_version: z.string(),
  version: z.string().optional(),
});

export const groupSummarySchema = z.object({
  name: z.string(),
  dashboard_ids: z.array(z.string()),
});

export const groupsResponseSchema = z.object({
  groups: z.array(groupSummarySchema),
});

const registryInstallationSchema = z.object({
  id: dashboardIdSchema,
  name: z.string(),
  status: z.string(),
  update_available: z.boolean(),
  version: z.string(),
});

export const registryEntrySchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.string(),
  version: z.string(),
  installed: z.array(registryInstallationSchema),
  incompatible: z.boolean().optional(),
  category: z.string().optional(),
  description: z.string().optional(),
  homepage: z.string().optional(),
  icon: z.string().optional(),
  license: z.string().optional(),
  min_app_version: z.string().optional(),
});

export const registrySummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string(),
  enabled: z.boolean(),
  builtin: z.boolean(),
  cached: z.boolean(),
  refreshing: z.boolean(),
  last_check: z.string().nullable(),
  error: z.string(),
  entry_count: z.number(),
  entries: z.array(registryEntrySchema).optional(),
});

export const registriesResponseSchema = z.object({
  registries: z.array(registrySummarySchema),
});

const inboxAuthSchema = z.object({
  mode: z.string(),
  header: z.string().optional(),
});

export const inboxSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  address: z.string(),
  paused: z.boolean(),
  auth: inboxAuthSchema,
  message_count: z.number(),
  last_received_at: z.number().nullable(),
  secret_fingerprint: z.string(),
  secret_available: z.boolean(),
  webhook_url: z.string().nullable(),
  used_by: z.array(z.string()),
});

export const inboxesResponseSchema = z.object({
  inboxes: z.array(inboxSummarySchema),
});

export const inboxDetailSchema = inboxSummarySchema.extend({
  secret: z.string().nullable(),
});

export const inboxMessageSchema = z.object({
  seq: z.number(),
  inbox_id: z.string(),
  source: z.string(),
  received_at: z.number(),
  size: z.number(),
  subject: z.string(),
  sender: z.string(),
});

export const inboxMessagesResponseSchema = z.object({
  messages: z.array(inboxMessageSchema),
});

const inboxAddressSchema = z.object({
  address: z.string(),
  name: z.string().optional(),
});

const inboxAttachmentSchema = z.object({
  name: z.string().optional(),
  size: z.number(),
  type: z.string(),
});

const inboxParsedSchema = z.object({
  subject: z.string(),
  from: z.array(inboxAddressSchema),
  to: z.array(inboxAddressSchema),
  cc: z.array(inboxAddressSchema),
  text: z.string(),
  attachments: z.array(inboxAttachmentSchema),
  date: z.number().optional(),
  truncated: z.boolean().optional(),
});

export const inboxParsedMessageSchema = inboxMessageSchema.extend({
  parsed: inboxParsedSchema,
});

export type Dashboard = z.infer<typeof dashboardSchema>;
export type DashboardDetail = z.infer<typeof dashboardDetailSchema>;
export type PanelState = z.infer<typeof panelStateSchema>;
export type AppInfo = z.infer<typeof appInfoSchema>;
export type GroupSummary = z.infer<typeof groupSummarySchema>;
export type RegistryEntry = z.infer<typeof registryEntrySchema>;
export type RegistrySummary = z.infer<typeof registrySummarySchema>;
export type InboxSummary = z.infer<typeof inboxSummarySchema>;
export type InboxDetail = z.infer<typeof inboxDetailSchema>;
export type InboxMessage = z.infer<typeof inboxMessageSchema>;
export type InboxAddress = z.infer<typeof inboxAddressSchema>;
export type InboxParsedMessage = z.infer<typeof inboxParsedMessageSchema>;
