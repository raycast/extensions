import { isPort } from "../lib/address";
import { heading, orExplain } from "../lib/for-ai";
import { ask, LISTENERS } from "../lib/netfox";

type Input = {
  /** A TCP port to ask about, such as 3000. Leave it out for every port this Mac listens on. */
  port?: number;
};

/** The TCP ports this Mac listens on, read now, and whether the network can reach each. Read-only. */
export default async function tool(input: Input) {
  const port = input.port;
  if (port !== undefined && !isPort(port)) throw new Error('"port" is a whole number from 1 to 65535.');
  const answer = await orExplain(ask(LISTENERS));
  const listeners = answer.listeners?.filter((listener) => port === undefined || listener.port === port) ?? null;
  return {
    ...heading(answer),
    firewall: "openToNetwork says where a program listens. The macOS firewall, not checked, may still block it.",
    listeners,
    nothingFound:
      listeners?.length === 0
        ? "None of the user's own programs listens there. One of the system or of another user would not be listed."
        : null,
  };
}
