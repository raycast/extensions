import { exposedForAI, heading, orExplain } from "../lib/for-ai";
import { ask, EXPOSED } from "../lib/netfox";

/** The open ports Netfox found on the network, and the devices at risk with the reason. Read-only: it scans nothing. */
export default async function tool() {
  const answer = await orExplain(ask(EXPOSED));
  return { ...heading(answer), ...exposedForAI(answer) };
}
