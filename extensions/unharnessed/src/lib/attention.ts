import { LocalStorage } from "@raycast/api";
import type { RunStatus, RunView } from "@/lib/runs/types";

/** Final statuses that mean the run stopped short and the user should look at it. */
export const ATTENTION_STATUSES: readonly RunStatus[] = ["blocked", "budget_limited", "error", "failed", "lost"];

const SEEN_KEY = "seen-runs";
const SEEN_LIMIT = 200;
/** Runs that ended longer ago than this no longer call for attention in the menu bar. */
const ATTENTION_WINDOW_MS = 24 * 60 * 60 * 1000;

export function isAttentionStatus(status: RunStatus): boolean {
  return ATTENTION_STATUSES.includes(status);
}

/** A run that ended badly within the last day. Whether the user has seen it is checked separately. */
export function wantsAttention(run: RunView, now = Date.now()): boolean {
  // A run another run continues no longer waits for the user.
  if (run.isActive || run.continuedBy || !isAttentionStatus(run.status)) return false;
  const endedAt = run.endedAt?.getTime() ?? run.startedAt.getTime();
  return now - endedAt < ATTENTION_WINDOW_MS;
}

async function readSeen(): Promise<string[] | undefined> {
  const stored = await LocalStorage.getItem<string>(SEEN_KEY);
  if (stored === undefined) return undefined;
  try {
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

async function writeSeen(ids: string[]): Promise<void> {
  await LocalStorage.setItem(SEEN_KEY, JSON.stringify(ids.slice(-SEEN_LIMIT)));
}

/** Remembers that the user opened these runs, so the menu bar stops flagging them. */
export async function markSeen(runIds: string[]): Promise<void> {
  if (!runIds.length) return;
  const seen = (await readSeen()) ?? [];
  const known = new Set(seen);
  const added = runIds.filter((id) => !known.has(id));
  if (added.length) await writeSeen([...seen, ...added]);
}

/**
 * The runs that ended badly in the last day and that the user has not opened since.
 * On the very first call, runs that already ended are taken as seen, so installing the
 * extension does not flag old failures.
 */
export async function runsNeedingAttention(runs: RunView[]): Promise<RunView[]> {
  const candidates = runs.filter((run) => wantsAttention(run));
  const seen = await readSeen();
  if (seen === undefined) {
    await writeSeen(candidates.map((run) => run.meta.id));
    return [];
  }
  const known = new Set(seen);
  return candidates.filter((run) => !known.has(run.meta.id));
}
