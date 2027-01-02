import { readShell, withBotd } from "../botd.ts";
import { socketPath } from "../live.ts";

/** Lists the approvals and questions botd's sessions are waiting on. */
export default async function tool() {
  const shell = await withBotd(socketPath(), readShell);
  return shell.decisions.map((d) => ({
    decision: d.request,
    session: shell.threads.find((t) => t.id === d.thread)?.title ?? d.thread,
    project: shell.projects.find((p) => p.id === d.project)?.title ?? d.project,
    ...(d.details.kind === "approval"
      ? { kind: "approval", action: d.details.action, summary: d.details.summary, options: d.details.options }
      : { kind: "question", questions: d.details.questions }),
  }));
}
