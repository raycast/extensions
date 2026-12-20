import type { Channel } from "./catalog";
import { BirdError } from "./client";
import { display } from "./forms";
import type { Values } from "./types";

const DASHBOARD_ROOT = "https://bird.com/dashboard";
const RECEIPT_PROJECTION_DELAYS_MS = [0, 400, 800, 1500] as const;

function cleanId(value: unknown): string | undefined {
  const text = display(value).trim();
  return text ? text : undefined;
}

function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (!signal) return new Promise((resolve) => setTimeout(resolve, ms));
  if (signal.aborted) {
    return Promise.reject(signal.reason ?? new DOMException("The operation was aborted.", "AbortError"));
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason ?? new DOMException("The operation was aborted.", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export function dashboardChannelSlug(channel: Channel): string {
  return channel === "amb" ? "apple-messages" : channel;
}

export function dashboardWorkspaceUrl(workspaceId?: unknown): string {
  const id = cleanId(workspaceId);
  return id ? `${DASHBOARD_ROOT}/w/${encodeURIComponent(id)}` : DASHBOARD_ROOT;
}

export function dashboardMessagesUrl(channel: Channel, workspaceId?: unknown, record?: Values): string {
  const ws = cleanId(workspaceId) ?? cleanId(record?.workspace_id);
  if (!ws) return DASHBOARD_ROOT;
  const base = `${dashboardWorkspaceUrl(ws)}/${dashboardChannelSlug(channel)}/${channel === "email" ? "emails" : "messages"}`;
  const id = cleanId(record?.id);
  if (!id) return base;
  const param = channel === "email" ? "email" : "message";
  return `${base}?${param}=${encodeURIComponent(id)}`;
}

export function dashboardTemplatesUrl(channel: Channel, workspaceId?: unknown, record?: Values): string {
  const ws = cleanId(workspaceId) ?? cleanId(record?.workspace_id);
  if (!ws) return DASHBOARD_ROOT;
  const base = `${dashboardWorkspaceUrl(ws)}/${dashboardChannelSlug(channel)}/templates`;
  if (!record) return base;
  // Draft WhatsApp templates can be renamed in Bird before submission, while getWhatsAppTemplate
  // accepts either wat_<id> or slug. Prefer id for drafts so rename does not break cached rows.
  const useId = channel === "email" || channel === "amb" || (channel === "whatsapp" && record.status === "draft");
  const paramValue = useId ? cleanId(record.id) : (cleanId(record.slug) ?? cleanId(record.id));
  return paramValue ? `${base}?template=${encodeURIComponent(paramValue)}` : base;
}

export function dashboardConversationUrl(workspaceId?: unknown, conversationId?: unknown): string {
  const ws = cleanId(workspaceId);
  if (!ws) return DASHBOARD_ROOT;
  const base = `${dashboardWorkspaceUrl(ws)}/apple-messages/conversations`;
  const id = cleanId(conversationId);
  return id ? `${base}/${encodeURIComponent(id)}` : base;
}

// Dashboard SMS, WhatsApp, and AMB message detail sheets perform a single read on open.
// Poll read-only GET briefly after 202 acceptance before opening ?message=<id>, falling back
// to the workspace's channel messages list if projection is still pending or unreadable.
export async function resolveReceiptDashboardUrl({
  channel,
  workspaceId,
  result,
  capacityTest = false,
  signal,
  fetchMessage,
  sleep = abortableSleep,
}: {
  channel: Channel;
  workspaceId?: string;
  result: Values;
  capacityTest?: boolean;
  signal?: AbortSignal;
  fetchMessage: (channel: Channel, id: string, workspaceId?: string) => Promise<unknown>;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}): Promise<string> {
  const resolvedWorkspaceId = cleanId(workspaceId) ?? cleanId(result.workspace_id);
  const listUrl = dashboardMessagesUrl(channel, resolvedWorkspaceId);
  const id = cleanId(result.id);
  if (capacityTest || !id) return listUrl;
  const detailUrl = dashboardMessagesUrl(channel, resolvedWorkspaceId, result);
  if (channel === "email" || !resolvedWorkspaceId) {
    return detailUrl;
  }
  for (const delayMs of RECEIPT_PROJECTION_DELAYS_MS) {
    signal?.throwIfAborted();
    if (delayMs > 0) await sleep(delayMs, signal);
    signal?.throwIfAborted();
    try {
      await fetchMessage(channel, id, resolvedWorkspaceId);
      return detailUrl;
    } catch (error) {
      if (signal?.aborted) throw error;
      if (error instanceof BirdError && error.status === 404) continue;
      return listUrl;
    }
  }
  return listUrl;
}
