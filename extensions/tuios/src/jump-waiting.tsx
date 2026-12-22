import { closeMainWindow, showHUD } from "@raycast/api";
import { jumpTo } from "./terminal";
import { Agent, cleanName, isUnreadDone, isWaiting, listAgents } from "./tuios";

const oldestFirst = (x: Agent, y: Agent) => x.agent_state_at - y.agent_state_at;

export default async function Command() {
  try {
    const agents = await listAgents();
    // Blocked agents first, oldest wait first. With none, the oldest finished turn not yet read.
    const waiting = agents.filter(isWaiting).sort(oldestFirst);
    const list = waiting.length ? waiting : agents.filter(isUnreadDone).sort(oldestFirst);
    if (!list.length) {
      await showHUD("Nothing is waiting on you");
      return;
    }
    const a = list[0];
    await closeMainWindow();
    const app = await jumpTo(a);
    const kind = waiting.length ? "" : "to review ";
    const more = list.length > 1 ? ` (+${list.length - 1} more ${kind}waiting)` : "";
    await showHUD(`${cleanName(a.name)} · ${app}${more}`);
  } catch (e) {
    await showHUD(`tuios: ${e instanceof Error ? e.message : String(e)}`);
  }
}
