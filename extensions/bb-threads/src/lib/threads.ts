// Which bb threads the widget shows, and in what order. No Raycast imports, so
// the tests can run it under plain Node.

export type BbThread = {
  id: string;
  projectId: string;
  title: string | null;
  titleFallback?: string | null;
  status: string;
  parentThreadId: string | null;
  archivedAt: number | null;
  lastReadAt: number | null;
  latestAttentionAt: number | null;
  statusChangedAt?: number | null;
  updatedAt: number;
  hasPendingInteraction?: boolean;
  runtime?: { displayStatus?: string; failure?: unknown } | null;
};

export type BbProject = { id: string; name: string };

export type Reason = "error" | "waiting" | "unread" | "running";

export type ShownThread = {
  id: string;
  title: string;
  project: string;
  reason: Reason;
  /** When the thing that put it on the card happened, ms since epoch. */
  at: number;
};

const RANK: Record<Reason, number> = { error: 0, waiting: 1, unread: 2, running: 3 };

export const MAX_ITEMS = 12; // Raycast drops anything past twelve.

/** Why a thread belongs on the card, or null if it doesn't. */
export function reasonFor(t: BbThread): Reason | null {
  if (t.archivedAt) return null;
  const display = t.runtime?.displayStatus ?? t.status;
  if (t.status === "error" || display === "error") return "error";
  if (t.hasPendingInteraction) return "waiting";
  if ((t.latestAttentionAt ?? 0) > (t.lastReadAt ?? 0)) return "unread";
  // bb keeps status "active" while a thread's machine is offline and says so in
  // displayStatus ("waiting-for-host"), so displayStatus decides when it is there.
  if (display === "active" || display === "provisioning") return "running";
  return null;
}

function toShown(t: BbThread, reason: Reason | null, names: Map<string, string>) {
  return {
    id: t.id,
    title: (t.title || t.titleFallback || "Untitled thread").trim(),
    project: names.get(t.projectId) ?? "",
    reason,
    at: (reason === "unread" ? t.latestAttentionAt : reason ? t.statusChangedAt : t.updatedAt) ?? t.updatedAt,
  };
}

const byRankThenNewest = (a: { reason: Reason | null; at: number }, b: { reason: Reason | null; at: number }) =>
  RANK[a.reason ?? "running"] - RANK[b.reason ?? "running"] || b.at - a.at;

export function pickThreads(
  threads: BbThread[],
  projects: BbProject[],
  opts: { includeRunning: boolean },
): ShownThread[] {
  const names = new Map(projects.map((p) => [p.id, p.name]));
  const shown: ShownThread[] = [];
  for (const t of threads) {
    // A child thread reports to its parent, which surfaces it, so only top-level
    // threads go on the card.
    if (t.parentThreadId) continue;
    const reason = reasonFor(t);
    if (!reason) continue;
    if (reason === "running" && !opts.includeRunning) continue;
    shown.push(toShown(t, reason, names) as ShownThread);
  }
  shown.sort(byRankThenNewest);
  return shown.slice(0, MAX_ITEMS);
}

/** A thread in the search command, which lists every one; `reason` is null for a quiet thread. */
export type ListedThread = Omit<ShownThread, "reason"> & { reason: Reason | null };

/**
 * Every top-level, unarchived thread for the search command, in three groups:
 * the ones that need you (error, question, unread), the running ones, and the rest.
 */
export function groupAll(
  threads: BbThread[],
  projects: BbProject[],
): { needYou: ListedThread[]; running: ListedThread[]; rest: ListedThread[] } {
  const names = new Map(projects.map((p) => [p.id, p.name]));
  const needYou: ListedThread[] = [];
  const running: ListedThread[] = [];
  const rest: ListedThread[] = [];
  for (const t of threads) {
    if (t.parentThreadId || t.archivedAt) continue;
    const reason = reasonFor(t);
    const item = toShown(t, reason, names);
    (reason === "running" ? running : reason ? needYou : rest).push(item);
  }
  needYou.sort(byRankThenNewest);
  running.sort((a, b) => b.at - a.at);
  rest.sort((a, b) => b.at - a.at);
  return { needYou, running, rest };
}

export function countNeedingYou(threads: ShownThread[]): number {
  return threads.filter((t) => t.reason !== "running").length;
}

/** "now", "5m", "3h", "2d" */
export function shortAgo(at: number, now = Date.now()): string {
  const mins = Math.floor((now - at) / 60000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}
