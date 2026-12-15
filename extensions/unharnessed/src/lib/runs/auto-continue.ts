import { continueSession, modeFor, targetForRun } from "@/lib/runs/continue";
import type { RunView } from "@/lib/runs/types";

/** Automatic continuations in a row before a run waits for the user. */
export const MAX_AUTO_CONTINUES = 2;
/** The least a run waits before it is continued, so a failing provider is not hammered. */
const MIN_DELAY_MS = 5 * 60_000;
/** Margin past the provider's own wait, so its window has rolled over. */
const PROVIDER_GRACE_MS = 30_000;
/** Runs that ended longer ago than this are left alone. */
const WINDOW_MS = 24 * 60 * 60_000;

/** The wait a provider asked for, from Unharnessed's error text ("Provider requested a 5006s wait …"). */
export function providerWaitMs(text: string | null | undefined): number | undefined {
  const match = text?.match(/requested an? (\d+(?:\.\d+)?)\s*s(?:econds?)? wait/i);
  return match ? Math.round(Number(match[1]) * 1000) : undefined;
}

/** How many automatic continuations led to this run. */
function autoAttempts(run: RunView): number {
  const link = run.meta.continues;
  return link?.auto ? link.attempt : 0;
}

/** When Auto-Continue may pick the run up, or null when it never should. */
export function autoContinueDueAt(run: RunView, now = Date.now()): number | null {
  if (run.meta.kind !== "goal" || (run.status !== "error" && run.status !== "lost")) return null;
  if (run.continuedBy || run.killedAt || !run.state?.sessionId) return null;
  if (autoAttempts(run) >= MAX_AUTO_CONTINUES) return null;
  const endedAt = (run.endedAt ?? run.startedAt).getTime();
  if (now - endedAt > WINDOW_MS) return null;
  const asked = providerWaitMs(run.state?.lastError) ?? providerWaitMs(run.state?.goal?.lastError);
  return endedAt + Math.max(MIN_DELAY_MS, (asked ?? 0) + PROVIDER_GRACE_MS);
}

/**
 * Continues the goals that ended in error or were lost, once their wait is over. Only a goal the session
 * still shows as active or in error is continued: a blocked, paused, out-of-budget or complete goal waits
 * for the user. Returns the runs started. A run that cannot be continued now (its session still held,
 * its folder no longer allowed) is tried again at the next refresh.
 */
export async function autoContinue(runs: RunView[], now = Date.now()): Promise<RunView[]> {
  const started: RunView[] = [];
  for (const run of runs) {
    const dueAt = autoContinueDueAt(run, now);
    if (dueAt === null || now < dueAt) continue;
    try {
      const target = await targetForRun(run);
      const mode = modeFor(target);
      const revivable = mode === "continue" || (mode === "restart" && target.goal?.status === "error");
      if (!revivable) continue;
      started.push(await continueSession(target, {}, { auto: true }));
    } catch {
      // Left for the next refresh, or for the user.
    }
  }
  return started;
}
