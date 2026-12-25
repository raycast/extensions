import { isDeliveryStatus, type Delivery, type MessageReceipt, type SentMessage } from "./types";

export const SENT_MESSAGES_KEY = "sent-messages";

export const MAX_SENT_MESSAGES = 100;

export type HistoryStore = {
  getItem: (key: string) => Promise<string | undefined>;
  setItem: (key: string, value: string) => Promise<void>;
};

export function normalizeStatus(status: string): SentMessage["status"] {
  return isDeliveryStatus(status) ? status : "queued";
}

export function pickDelivery(
  agentId: string,
  deliveries: MessageReceipt["deliveries"]
): MessageReceipt["deliveries"][number] | undefined {
  return deliveries.find((delivery) => delivery.recipientAgentId === agentId) ?? deliveries[0];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function sanitizeSentMessage(value: unknown): SentMessage | null {
  const record = asRecord(value);
  if (!record) return null;
  if (typeof record.agentId !== "string" || !record.agentId) return null;
  if (typeof record.deliveryId !== "string" || !record.deliveryId) return null;
  if (typeof record.text !== "string") return null;
  if (typeof record.sentAt !== "string" || !record.sentAt) return null;
  if (typeof record.status !== "string" || !isDeliveryStatus(record.status)) return null;

  const agentName = typeof record.agentName === "string" && record.agentName ? record.agentName : record.agentId;
  const answer = record.answer === undefined || record.answer === null ? null : record.answer;
  const error = record.error === undefined || record.error === null ? null : record.error;
  if ((answer !== null && typeof answer !== "string") || (error !== null && typeof error !== "string")) return null;

  return {
    agentId: record.agentId,
    agentName,
    deliveryId: record.deliveryId,
    text: record.text,
    sentAt: record.sentAt,
    answer,
    error,
    status: record.status,
  };
}

export function parseSentMessages(raw: string | undefined): SentMessage[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item) => {
      const message = sanitizeSentMessage(item);
      return message ? [message] : [];
    });
  } catch {
    return [];
  }
}

function sortNewestFirst(messages: SentMessage[]): SentMessage[] {
  return [...messages].sort((left, right) => {
    if (left.sentAt === right.sentAt) return 0;
    return left.sentAt < right.sentAt ? 1 : -1;
  });
}

export async function loadSentMessages(store: HistoryStore): Promise<SentMessage[]> {
  const raw = await store.getItem(SENT_MESSAGES_KEY);
  return sortNewestFirst(parseSentMessages(raw)).slice(0, MAX_SENT_MESSAGES);
}

export async function saveSentMessages(store: HistoryStore, messages: SentMessage[]): Promise<void> {
  const stored = sortNewestFirst(messages)
    .slice(0, MAX_SENT_MESSAGES)
    .map((message) => sanitizeSentMessage(message))
    .filter((message): message is SentMessage => message !== null);
  await store.setItem(SENT_MESSAGES_KEY, JSON.stringify(stored));
}

export async function appendSentMessage(store: HistoryStore, message: SentMessage): Promise<SentMessage[]> {
  const existing = await loadSentMessages(store);
  const sanitized = sanitizeSentMessage(message);
  if (!sanitized) return existing;
  const next = [sanitized, ...existing.filter((item) => item.deliveryId !== sanitized.deliveryId)];
  await saveSentMessages(store, next);
  return loadSentMessages(store);
}

export async function trackReceipt(
  store: HistoryStore,
  input: { agentId: string; agentName: string; text: string; receipt: MessageReceipt; now: string }
): Promise<SentMessage | undefined> {
  const delivery = pickDelivery(input.agentId, input.receipt.deliveries);
  if (!delivery) return undefined;
  const message: SentMessage = {
    agentId: input.agentId,
    agentName: input.agentName,
    deliveryId: delivery.id,
    text: input.text,
    sentAt: input.now,
    answer: null,
    error: null,
    status: normalizeStatus(delivery.status),
  };
  await appendSentMessage(store, message);
  return message;
}

export async function updateSentMessage(
  store: HistoryStore,
  deliveryId: string,
  delivery: Pick<Delivery, "status" | "answer" | "error">
): Promise<void> {
  const messages = await loadSentMessages(store);
  const next = messages.map((message) => {
    if (message.deliveryId !== deliveryId) return message;
    return {
      ...message,
      status: delivery.status,
      answer: delivery.answer,
      error: delivery.error,
    };
  });
  await saveSentMessages(store, next);
}

export async function refreshOpenDeliveries(
  store: HistoryStore,
  messages: SentMessage[],
  fetchDelivery: (message: SentMessage) => Promise<{ ok: true; value: Delivery } | { ok: false }>
): Promise<SentMessage[]> {
  const open = messages.filter(
    (message) => message.status === "queued" || message.status === "starting" || message.status === "running"
  );
  if (open.length === 0) return messages;

  const updates = new Map<string, Delivery>();
  await Promise.all(
    open.map(async (message) => {
      const result = await fetchDelivery(message);
      if (result.ok) updates.set(message.deliveryId, result.value);
    })
  );

  if (updates.size === 0) return messages;

  const all = await loadSentMessages(store);
  const next = all.map((message) => {
    const delivery = updates.get(message.deliveryId);
    if (!delivery) return message;
    return { ...message, status: delivery.status, answer: delivery.answer, error: delivery.error };
  });
  await saveSentMessages(store, next);
  const saved = await loadSentMessages(store);
  const visible = new Set(messages.map((message) => message.deliveryId));
  return saved.filter((message) => visible.has(message.deliveryId));
}
