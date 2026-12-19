import type { ProjectSummary, ShellChange, ShellSnapshot, ThreadSummary } from "./protocol/types.ts";

/** Folds shell changes into a snapshot. */
export function applyShellChanges(shell: ShellSnapshot, changes: ShellChange[]): ShellSnapshot {
  let { projects, threads, decisions } = shell;
  for (const change of changes) {
    switch (change.kind) {
      case "project_upserted":
        projects = [...projects.filter((p) => p.id !== change.project.id), change.project];
        break;
      case "project_removed":
        projects = projects.filter((p) => p.id !== change.project);
        break;
      case "thread_upserted":
        threads = [...threads.filter((t) => t.id !== change.thread.id), change.thread];
        break;
      case "decision_opened":
        decisions = [...decisions.filter((d) => d.request !== change.decision.request), change.decision];
        break;
      case "decision_closed":
        decisions = decisions.filter((d) => d.request !== change.request);
        break;
    }
  }
  return { projects, threads, decisions };
}

/** Newest activity first. */
export function byActivity(a: ThreadSummary, b: ThreadSummary): number {
  return b.last_activity_at - a.last_activity_at;
}

export type SessionMatch = { session: ThreadSummary } | { error: string };

/**
 * Finds one session by its id, a unique id prefix of at least 4
 * characters, or its exact title, ignoring case. Nothing looser: Raycast AI
 * names the session, and a wrong guess sends work to the wrong agent.
 */
export function findSession(shell: ShellSnapshot, query: string): SessionMatch {
  const q = query.trim().toLowerCase();
  if (!q) return { error: "Name a session by its id or title." };
  const matches = shell.threads.filter(
    (t) => t.id === q || (q.length >= 4 && t.id.startsWith(q)) || t.title.toLowerCase() === q,
  );
  if (matches.length === 1) return { session: matches[0] };
  if (matches.length === 0)
    return { error: `No session has the id or title "${query}". Call list-sessions for the ids.` };
  return {
    error: `${matches.length} sessions match "${query}": ${matches.map((t) => `${t.title} (${t.id})`).join(", ")}. Use the id.`,
  };
}

/** Finds a project by its folder, its title, or its folder's name, when only one project fits. */
export function findProject(shell: ShellSnapshot, query: string): ProjectSummary | undefined {
  const q = query.trim().replace(/\/+$/, "");
  if (!q) return undefined;
  const lower = q.toLowerCase();
  const root = (p: ProjectSummary) => p.root.replace(/\/+$/, "");
  const one = (found: ProjectSummary[]) => (found.length === 1 ? found[0] : undefined);
  return (
    one(shell.projects.filter((p) => root(p) === q)) ??
    one(shell.projects.filter((p) => p.title.toLowerCase() === lower)) ??
    one(shell.projects.filter((p) => root(p).split("/").at(-1)?.toLowerCase() === lower))
  );
}
