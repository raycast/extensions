import type { EmailMetricsTotals, Inbox, InboxThread, Resend } from "resend";

// Raycast draws at most 12 items per widget card: https://developers.raycast.com/api-reference/widget
export const WIDGET_ITEM_LIMIT = 12;

export type UnreadThread = InboxThread & { inbox: Inbox };

export type ThreadLaunchContext = { inboxId: string; thread: InboxThread };

export function threadLaunchContext({ inbox, ...thread }: UnreadThread): ThreadLaunchContext {
  return { inboxId: inbox.id, thread };
}

export type UnreadEmails =
  | { status: "signed-out" }
  | { status: "missing-inboxes"; missing: string[] }
  | { status: "ok"; threads: UnreadThread[]; inboxCount: number };

export function parseInboxFilter(value: string | undefined): string[] {
  return (value ?? "")
    .split(/[\s,]+/)
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

export function selectInboxes(inboxes: Inbox[], filter: string[]) {
  if (filter.length === 0) return { selected: inboxes, missing: [] };

  const matches = (inbox: Inbox, key: string) =>
    inbox.id.toLowerCase() === key || inbox.email_address.toLowerCase() === key;
  return {
    selected: inboxes.filter((inbox) => filter.some((key) => matches(inbox, key))),
    missing: filter.filter((key) => !inboxes.some((inbox) => matches(inbox, key))),
  };
}

export function newestFirst(threads: UnreadThread[]): UnreadThread[] {
  return [...threads].sort((a, b) => Date.parse(b.received_at) - Date.parse(a.received_at)).slice(0, WIDGET_ITEM_LIMIT);
}

async function listAllInboxes(resend: Resend): Promise<Inbox[]> {
  const inboxes: Inbox[] = [];
  let after: string | undefined;
  for (;;) {
    const response = await resend.inboxes.list({ limit: 100, ...(after ? { after } : {}) });
    if (response.error) throw new Error(response.error.message);
    inboxes.push(...response.data.data);
    if (!response.data.has_more || response.data.data.length === 0) return inboxes;
    after = response.data.data[response.data.data.length - 1].id;
  }
}

export async function loadUnreadEmails(resend: Resend | null, inboxFilter: string): Promise<UnreadEmails> {
  if (!resend) return { status: "signed-out" };

  const { selected, missing } = selectInboxes(await listAllInboxes(resend), parseInboxFilter(inboxFilter));
  if (missing.length > 0) return { status: "missing-inboxes", missing };

  // Sequential on purpose: Resend rate-limits per team, and inboxes without unread mail are skipped.
  const threads: UnreadThread[] = [];
  for (const inbox of selected.filter((inbox) => inbox.unread > 0)) {
    const response = await resend.inboxes.threads.list({
      inboxId: inbox.id,
      folders: ["inbox"],
      read: false,
      limit: WIDGET_ITEM_LIMIT,
    });
    if (response.error) throw new Error(response.error.message);
    threads.push(...response.data.data.map((thread) => ({ ...thread, inbox })));
  }

  return { status: "ok", threads: newestFirst(threads), inboxCount: selected.length };
}

export function shortAge(date: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(date)) / 60_000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

export const METRIC_RANGES = { "1d": 1, "7d": 7, "30d": 30 } as const;
export type MetricRange = keyof typeof METRIC_RANGES;

export function metricRangeDates(range: MetricRange, now = new Date()) {
  const start = new Date(now.getTime() - METRIC_RANGES[range] * 24 * 60 * 60 * 1000);
  return { startDate: start.toISOString(), endDate: now.toISOString() };
}

export function formatCount(value: number | undefined): string {
  if (value === undefined) return "—";
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

// The metrics API returns rates as percentages from 0 to 100.
export function rateStat(totals: EmailMetricsTotals, metric: keyof EmailMetricsTotals) {
  const rate = totals[metric];
  if (rate === undefined) return { value: "—" };
  return { value: `${Number(rate.toFixed(1))}%`, fraction: rate / 100 };
}
