import { groupBy, partition, uniq } from "es-toolkit";
import prettyBytes from "pretty-bytes";

import { dashboardDisplayName } from "./deeplinks";
import type { Dashboard, DashboardDetail, InboxAddress, InboxMessage, InboxParsedMessage } from "./metrix";
import { type DetailLoadState, safeErrorMessage } from "./view-state";

export type DashboardFilter = "all" | "enabled" | "disabled" | "updates" | `group:${string}`;

export interface DashboardSection {
  id: string;
  title?: string;
  isPinnedSection: boolean;
  items: Dashboard[];
}

export function uniqueKeywords(values: readonly (string | undefined)[]): string[] {
  return uniq(values.map((value) => value?.trim()).filter((value): value is string => Boolean(value)));
}

export function dashboardSubtitle(
  dashboard: Pick<Dashboard, "id" | "name" | "title" | "dashboard_id">,
): string | undefined {
  const primary = dashboardDisplayName(dashboard);
  const title = dashboard.title?.trim();
  if (title && title !== primary) return title;
  if (dashboard.dashboard_id && dashboard.dashboard_id !== primary) return dashboard.dashboard_id;
  if (dashboard.id !== primary && !dashboard.id.startsWith("instance-")) return dashboard.id;
  return undefined;
}

export function dashboardKeywords(dashboard: Dashboard): string[] {
  return uniqueKeywords([dashboard.id, dashboard.dashboard_id, dashboard.title, dashboard.group, dashboard.category]);
}

export function filterAndGroupDashboards(
  dashboards: readonly Dashboard[],
  filter: DashboardFilter,
): DashboardSection[] {
  const filtered = dashboards.filter((dashboard) => {
    if (filter === "enabled") return dashboard.enabled;
    if (filter === "disabled") return !dashboard.enabled;
    if (filter === "updates") return Boolean(dashboard.update_available);
    if (filter.startsWith("group:")) return dashboard.group?.trim() === filter.slice("group:".length);
    return true;
  });
  if (filtered.length === 0) return [];

  if (filter.startsWith("group:")) {
    return [{ id: filter, title: filter.slice("group:".length), isPinnedSection: false, items: filtered }];
  }

  const [pinned, rest] = partition(filtered, (dashboard) => dashboard.pinned);
  const hasGroups = rest.some((dashboard) => Boolean(dashboard.group?.trim()));
  if (pinned.length === 0 && !hasGroups) {
    return [{ id: "all", isPinnedSection: false, items: filtered }];
  }

  const sections: DashboardSection[] = [];
  if (pinned.length > 0) {
    sections.push({ id: "pinned", title: "Pinned", isPinnedSection: true, items: pinned });
  }

  if (!hasGroups) {
    if (rest.length > 0) {
      sections.push({ id: "dashboards", title: "Dashboards", isPinnedSection: false, items: rest });
    }
    return sections;
  }

  const grouped = groupBy(rest, (dashboard) => dashboard.group?.trim() || "");
  for (const [groupName, items] of Object.entries(grouped)) {
    if (groupName) {
      sections.push({ id: `group:${groupName}`, title: groupName, isPinnedSection: false, items });
    }
  }
  const ungrouped = grouped[""] ?? [];
  if (ungrouped.length > 0) {
    sections.push({ id: "other", title: "Other Dashboards", isPinnedSection: false, items: ungrouped });
  }
  return sections;
}

export function formatDashboardDetailMarkdown(
  dashboard: Dashboard,
  detailState: DetailLoadState<DashboardDetail>,
): string {
  const detail = detailState.status === "ready" || detailState.status === "loading" ? detailState.data : undefined;
  const parts: string[] = [`# ${dashboardDisplayName(dashboard)}`];
  if (dashboard.description?.trim()) {
    parts.push(dashboard.description.trim());
  }
  if (detail?.error?.trim()) {
    parts.push(`## Error\n\n\`\`\`\n${detail.error.trim()}\n\`\`\``);
  }
  if (detail?.widget_error?.trim()) {
    parts.push(`## Widget Error\n\n\`\`\`\n${detail.widget_error.trim()}\n\`\`\``);
  }
  if (detailState.status === "error") {
    const message = safeErrorMessage(detailState.error, "Refresh and try again.");
    parts.push(`> Could not load live snapshot: ${message}`);
  }
  const docs = detail?.docs?.trim() || dashboard.docs?.trim();
  if (docs) {
    parts.push(`## Documentation\n\n${docs}`);
  }
  return parts.join("\n\n");
}

export function formatAddresses(addresses: readonly InboxAddress[]): string {
  return addresses
    .map((entry) => (entry.name?.trim() ? `${entry.name.trim()} <${entry.address}>` : entry.address))
    .join(", ");
}

export function formatTimestamp(value: string | number | null | undefined): string | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toLocaleString();
}

export function formatBytes(bytes: number): string {
  return Number.isFinite(bytes) && bytes >= 0 ? prettyBytes(bytes) : "0 B";
}

export function messageSubject(message: Pick<InboxMessage, "subject">, parsed?: InboxParsedMessage): string {
  return parsed?.parsed.subject.trim() || message.subject.trim() || "(No Subject)";
}

export function messageSender(message: Pick<InboxMessage, "sender">, parsed?: InboxParsedMessage): string {
  return parsed?.parsed.from.length ? formatAddresses(parsed.parsed.from) : message.sender || "Unknown";
}

function escapeMarkdown(value: string): string {
  return value.replaceAll(/[\\`*_[\]<>#!~|]/gu, "\\$&");
}

function escapeMarkdownInline(value: string): string {
  return escapeMarkdown(value.replaceAll(/[\r\n]+/gu, " "));
}

export function formatInboxMessageMarkdown(message: InboxParsedMessage): string {
  const subject = escapeMarkdownInline(messageSubject(message, message));
  const rawBody = message.parsed.text.trim();
  const body = rawBody ? escapeMarkdown(rawBody) : "_Empty message body._";
  const parts = [`# ${subject}`, body];
  if (message.parsed.truncated) {
    parts.push("> Message body was truncated by Metrix.Bar.");
  }
  if (message.parsed.attachments.length > 0) {
    const lines = message.parsed.attachments.map(
      (attachment) =>
        `- ${escapeMarkdownInline(attachment.name || "Attachment")} (${escapeMarkdownInline(attachment.type)}, ${formatBytes(attachment.size)})`,
    );
    parts.push(`## Attachments\n\n${lines.join("\n")}`);
  }
  return parts.join("\n\n");
}

export function formatInboxMessageDetailMarkdown(
  message: InboxMessage,
  detailState: DetailLoadState<InboxParsedMessage>,
  options?: { includeHeaderOnError?: boolean; showLoadingPlaceholder?: boolean },
): string {
  const parsed = detailState.status === "ready" || detailState.status === "loading" ? detailState.data : undefined;
  if (parsed) return formatInboxMessageMarkdown(parsed);

  const subject = escapeMarkdownInline(messageSubject(message));
  if (detailState.status === "error") {
    const errorLine = `> Could not load message content: ${safeErrorMessage(detailState.error, "Refresh and try again.")}`;
    return options?.includeHeaderOnError ? `# ${subject}\n\n${errorLine}` : errorLine;
  }
  return options?.showLoadingPlaceholder ? `# ${subject}\n\nLoading message…` : `# ${subject}`;
}
