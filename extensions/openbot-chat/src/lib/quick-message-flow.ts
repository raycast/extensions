import { trackReceipt } from "./history";
import type { HistoryStore } from "./history";
import { selectAgent } from "./select-agent";
import type { OpenBotClient } from "./client";
import type { UserIssue } from "./types";

export type QuickMessageOutcome = { ok: true; agentName: string; tracked: boolean } | { ok: false; issue: UserIssue };

/**
 * Quick Message always targets the main agent.
 * The Default Agent preference wins when it matches. Otherwise the first authorized agent is used.
 */
export async function performQuickMessage(input: {
  message: string;
  defaultAgent?: string;
  client: OpenBotClient;
  store: HistoryStore;
  createClientMessageId: () => string;
  now: () => string;
}): Promise<QuickMessageOutcome> {
  const text = input.message.trim();
  if (!text) return { ok: false, issue: "empty-message" };

  const agentsResult = await input.client.listAgents();
  if (!agentsResult.ok) return { ok: false, issue: agentsResult.issue };

  const selection = selectAgent(agentsResult.value, {
    preference: input.defaultAgent,
  });
  if (!selection.ok) {
    return { ok: false, issue: selection.reason === "none" ? "no-authorized-agent" : "agent-not-found" };
  }

  const receipt = await input.client.sendMessage(selection.agent.id, text, input.createClientMessageId());
  if (!receipt.ok) return { ok: false, issue: receipt.issue };

  const tracked = await trackReceipt(input.store, {
    agentId: selection.agent.id,
    agentName: selection.agent.name,
    text,
    receipt: receipt.value,
    now: input.now(),
  });

  return { ok: true, agentName: selection.agent.name, tracked: tracked !== undefined };
}
