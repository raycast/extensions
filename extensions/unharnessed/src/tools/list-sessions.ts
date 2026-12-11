import path from "path";
import { listSessions } from "@/lib/sessions";

type Input = {
  /** Only sessions of this project folder (its name or path). */
  project?: string;
  /** Maximum number of sessions to return, newest first. Defaults to 10. */
  limit?: number;
};

/** Lists saved Unharnessed sessions, newest first. */
export default async function tool(input: Input) {
  const limit = input.limit && input.limit > 0 ? Math.min(input.limit, 50) : 10;
  const sessions = await listSessions({ project: input.project, limit });
  return sessions.map((session) => ({
    id: session.id,
    project: session.cwd ? path.basename(session.cwd) : undefined,
    folder: session.cwd,
    title: session.title,
    updatedAt: session.updatedAt.toISOString(),
    running: session.running,
    goalStatus: session.goal?.status,
    goalObjective: session.goal?.objective,
  }));
}
