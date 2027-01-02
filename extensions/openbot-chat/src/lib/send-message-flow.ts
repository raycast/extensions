import type { OpenBotClient } from "./client";
import { trackReceipt, updateSentMessage, type HistoryStore } from "./history";
import { statusLabel } from "./messages";
import { DELIVERY_POLL_INTERVAL_MS, DELIVERY_POLL_MAX_ATTEMPTS, pollDelivery, sleep } from "./poll-delivery";
import { isTerminalDeliveryStatus, type Delivery, type DeliveryStatus, type UserIssue } from "./types";

export type AgentSendResult =
  | { type: "cancelled" }
  | { type: "issue"; issue: UserIssue }
  | { type: "accepted"; agentName: string; tracked: boolean }
  | { type: "pending"; agentName: string; status: DeliveryStatus }
  | { type: "reply"; agentName: string; text: string; delivery: Delivery };

/**
 * Sends one message to a chosen agent, records it, and optionally waits for the reply.
 * Chat calls this from Enter so the compose form stays closed.
 */
export async function runAgentSend(input: {
  agentId: string;
  agentName: string;
  text: string;
  client: OpenBotClient;
  waitForReply: boolean;
  store: HistoryStore;
  createClientMessageId: () => string;
  now: () => string;
  shouldContinue?: () => boolean;
  onWaiting?: () => Promise<void> | void;
  onStatus?: (label: string) => void;
  poll?: {
    intervalMs?: number;
    maxAttempts?: number;
    sleep?: (ms: number) => Promise<void>;
  };
}): Promise<AgentSendResult> {
  const text = input.text.trim();
  if (!text) return { type: "issue", issue: "empty-message" };

  const receipt = await input.client.sendMessage(input.agentId, text, input.createClientMessageId());
  if (!receipt.ok) return { type: "issue", issue: receipt.issue };

  const tracked = await trackReceipt(input.store, {
    agentId: input.agentId,
    agentName: input.agentName,
    text,
    receipt: receipt.value,
    now: input.now(),
  });

  if (!input.waitForReply || !tracked) {
    return { type: "accepted", agentName: input.agentName, tracked: tracked !== undefined };
  }

  await input.onWaiting?.();
  const poll = await pollDelivery({
    fetchDelivery: () => input.client.delivery(input.agentId, tracked.deliveryId),
    sleep: input.poll?.sleep ?? sleep,
    intervalMs: input.poll?.intervalMs ?? DELIVERY_POLL_INTERVAL_MS,
    maxAttempts: input.poll?.maxAttempts ?? DELIVERY_POLL_MAX_ATTEMPTS,
    shouldContinue: input.shouldContinue,
    onUpdate: async (delivery) => {
      await updateSentMessage(input.store, tracked.deliveryId, delivery);
      if (!input.shouldContinue || input.shouldContinue()) input.onStatus?.(statusLabel(delivery.status));
    },
  });

  if (input.shouldContinue && !input.shouldContinue()) return { type: "cancelled" };
  if (!poll.ok) return { type: "issue", issue: poll.issue };

  if (poll.timedOut || !isTerminalDeliveryStatus(poll.delivery.status)) {
    return { type: "pending", agentName: input.agentName, status: poll.delivery.status };
  }

  return { type: "reply", agentName: input.agentName, text, delivery: poll.delivery };
}
