import { type Agent, execute, invoke, listAgents, query, rows } from "./rex.ts";
import { isWaiting } from "./status.ts";

export class WaitResolved extends Error {}

export type Client = { id: string; label: string };
type FocusResult = { status: "focused" } | { status: "choose"; clients: Client[] };

async function localClients(sessionId: string, run: typeof execute): Promise<Client[]> {
  const reply = await query(run, "client", "ls", "--json", "--short=false");
  const local = [];
  for (const client of rows(reply.clients)) {
    const { info, principal, client_id, session_ids } = client;
    if (!info || typeof info !== "object" || !("kind" in info) || info.kind !== "app") continue;
    if (!principal || typeof principal !== "object" || !("transport" in principal) || principal.transport !== "unix")
      continue;
    if (typeof client_id !== "string" || !client_id) continue;
    const label = "label" in info && typeof info.label === "string" && info.label ? info.label : "Rex";
    local.push({ id: client_id, label, attached: Array.isArray(session_ids) && session_ids.includes(sessionId) });
  }
  const attached = local.filter((client) => client.attached);
  return (attached.length ? attached : local).map(({ id, label }) => ({ id, label }));
}

export async function focusAgent(agent: Agent, clientId?: string, run = execute): Promise<FocusResult> {
  const { sessionId, windowId, blockId } = agent;
  const clients = await localClients(sessionId, run);
  if (!clients.length) throw new Error("No local Rex window is connected.");
  if (clientId === undefined && clients.length > 1) return { status: "choose", clients };
  const client = clientId === undefined ? clients[0] : clients.find(({ id }) => id === clientId);
  if (!client) throw new Error("Selected Rex window is unavailable.");
  const [current] = await listAgents(run, agent);
  if (!current || current.windowId !== windowId || current.pid !== agent.pid || current.name !== agent.name) {
    throw new Error("Agent changed or disappeared. Refresh and try again.");
  }
  if (current.state === "unavailable") throw new Error("Agent status unavailable. Try again.");
  if (current.state !== agent.state) {
    if (isWaiting(agent) && current.state !== "unknown" && !isWaiting(current)) {
      throw new WaitResolved("The agent is no longer waiting.");
    }
    throw new Error("Agent changed or disappeared. Refresh and try again.");
  }
  await invoke(run, "block", "focus", "-s", sessionId, "-w", windowId, blockId);
  await invoke(run, "-C", client.id, "do", "session.select", "session_id=" + sessionId, "window_id=" + windowId);
  return { status: "focused" };
}
