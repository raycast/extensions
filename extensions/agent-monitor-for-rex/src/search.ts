import type { Agent } from "./rex.ts";
import { isWaiting } from "./status.ts";

export function searchAgents(agents: Agent[], query: string, waitingOnly = false, selectedId?: string) {
  const candidates = waitingOnly ? agents.filter(isWaiting) : agents;
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const visible = candidates.filter(({ name, session, block, sessionId, windowId, blockId }) => {
    const text = [name, session, block, sessionId, windowId, blockId].join(" ").toLowerCase();
    return terms.every((term) => text.includes(term));
  });
  return {
    visible,
    selectedItemId: visible.find((agent) => agent.blockId === selectedId)?.blockId,
    unmatched: candidates.length > 0 && visible.length === 0,
  };
}
