import { focusAgent, WaitResolved } from "./focus.ts";
import { execute, listAgents } from "./rex.ts";
import { isWaiting } from "./status.ts";

type JumpResult =
  { status: "none" | "resolved" | "focused" } | { status: "list"; context: { waitingOnly: true; blockId?: string } };

export async function jumpToWaiting(run = execute): Promise<JumpResult> {
  const agents = await listAgents(run);
  if (agents.some((agent) => agent.state === "unavailable")) {
    throw new Error("Some agent statuses are unavailable. Try again.");
  }
  const waiting = agents.filter(isWaiting);
  if (!waiting.length) return { status: "none" };
  if (waiting.length > 1) return { status: "list", context: { waitingOnly: true } };
  const agent = waiting[0];
  try {
    const result = await focusAgent(agent, undefined, run);
    if (result.status === "choose") return { status: "list", context: { waitingOnly: true, blockId: agent.blockId } };
    return result;
  } catch (error) {
    if (error instanceof WaitResolved) return { status: "resolved" };
    throw error;
  }
}
