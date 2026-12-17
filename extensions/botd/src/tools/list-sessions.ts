import { readShell, withBotd } from "../botd.ts";
import { socketPath } from "../live.ts";
import { byActivity } from "../shell.ts";

type Input = {
  /** Include archived sessions. Leave out unless the user asks about old or archived sessions. */
  archived?: boolean;
};

/** Lists botd's sessions, newest activity first. */
export default async function tool(input: Input) {
  const shell = await withBotd(socketPath(), readShell);
  return shell.threads
    .filter((t) => input.archived || !t.archived)
    .sort(byActivity)
    .map((t) => ({
      id: t.id,
      title: t.title,
      project: shell.projects.find((p) => p.id === t.project)?.title ?? t.project,
      status: t.status,
      openDecisions: t.open_decisions,
      archived: t.archived,
      lastActivity: new Date(t.last_activity_at).toISOString(),
    }));
}
