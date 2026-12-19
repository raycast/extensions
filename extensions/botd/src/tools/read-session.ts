import { readShell, readThread, withBotd } from "../botd.ts";
import { socketPath } from "../live.ts";
import { findSession } from "../shell.ts";
import { toMarkdown } from "../transcript.ts";

type Input = {
  /** The session's id, a unique prefix of it, or its title. */
  session: string;
  /** How many of the latest turns to read. Defaults to 3. */
  turns?: number;
};

/** Reads the latest turns of one session as Markdown. */
export default async function tool(input: Input) {
  return withBotd(socketPath(), async (conn) => {
    const match = findSession(await readShell(conn), input.session);
    if ("error" in match) return match.error;
    return toMarkdown(await readThread(conn, match.session.id), input.turns ?? 3);
  });
}
