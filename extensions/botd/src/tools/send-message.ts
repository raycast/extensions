import type { Tool } from "@raycast/api";
import { readShell, sendMessage, waitForTurn, withBotd } from "../botd.ts";
import { replyTimeoutMs, socketPath } from "../live.ts";
import { findSession } from "../shell.ts";

type Input = {
  /** The session's id, a unique prefix of it, or its title. */
  session: string;
  /** The message to send. */
  message: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const shell = await withBotd(socketPath(), readShell);
  const match = findSession(shell, input.session);
  if ("error" in match) return undefined;
  const project = shell.projects.find((p) => p.id === match.session.project);
  return {
    message: "Send this to the botd session? Its agent can read and change files in the project.",
    info: [
      { name: "Session", value: match.session.title },
      { name: "Project", value: project ? `${project.title} (${project.root})` : match.session.project },
      { name: "Message", value: input.message },
    ],
  };
};

/**
 * Sends a message and waits for the reply. State is "settled" when the
 * turn is over, "waiting" when the agent needs a decision, and "running"
 * when the reply took longer than the timeout.
 */
export default async function tool(input: Input) {
  return withBotd(socketPath(), async (conn) => {
    const match = findSession(await readShell(conn), input.session);
    if ("error" in match) return match.error;
    const { turn } = await sendMessage(conn, match.session.id, input.message);
    const result = await waitForTurn(conn, match.session.id, turn, replyTimeoutMs());
    return { session: match.session.id, state: result.state, reply: result.reply };
  });
}
