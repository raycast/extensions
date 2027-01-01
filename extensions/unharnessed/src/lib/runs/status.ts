import type { GoalState, RunMeta, RunState, RunStatus } from "@/lib/runs/types";

export const HEARTBEAT_STALE_MS = 30_000;
const STARTING_GRACE_MS = 60_000;

const TERMINAL_GOAL: Partial<Record<string, RunStatus>> = {
  complete: "complete",
  blocked: "blocked",
  budget_limited: "budget_limited",
  error: "error",
};

export const ACTIVE_STATUSES: RunStatus[] = ["starting", "running"];

export interface StatusInput {
  meta: RunMeta;
  state: RunState | null;
  killedAt: string | null;
  /**
   * Whether the run's own process (the supervisor, or Unharnessed when unsupervised)
   * is still alive and still the same process. Only consulted when the heartbeat
   * cannot settle it.
   */
  processAlive: boolean;
  now: number;
}

export function heartbeatIsFresh(state: RunState | null, now: number): boolean {
  const heartbeat = state?.heartbeatAt ? Date.parse(state.heartbeatAt) : NaN;
  return Number.isFinite(heartbeat) && now - heartbeat < HEARTBEAT_STALE_MS;
}

/**
 * Derives a run's status. Rules:
 * - A goal run's verdict is its last goal status, never the exit code: Unharnessed
 *   exits 0 in JSON mode even when the goal ends blocked, budget limited or in error.
 * - An autonomous run reports gates only through its exit code: 0 is complete,
 *   anything else is failed (its reason is in stderr).
 * - A run the user stopped is killed; one ended by a signal nobody asked for is failed.
 * - A process that ends without a goal verdict is failed on a non-zero exit, else finished.
 * - A supervised run is running while its heartbeat is fresh or its supervisor is
 *   alive; with neither and no exit record, it is lost.
 */
export function deriveStatus({ meta, state, killedAt, processAlive, now }: StatusInput): RunStatus {
  const goalStatus = state?.goal?.status ? TERMINAL_GOAL[state.goal.status] : undefined;
  const assistantFailed = state?.lastStopReason === "error";

  if (state?.exit) {
    const { code, signal, endedAt, spawnError } = state.exit;
    if (spawnError) return "failed";
    // A stop request only counts if it came before the run ended on its own.
    const stoppedByUser = Boolean(killedAt && Date.parse(killedAt) <= Date.parse(endedAt) + 1000);
    if (stoppedByUser) return goalStatus ?? "killed";
    if (meta.kind === "goal" && goalStatus) return goalStatus;
    if (signal) return "failed";
    if (code !== null && code !== 0) return "failed";
    if (meta.kind === "autonomous") return code === 0 ? "complete" : "finished";
    if (meta.kind === "ask") return assistantFailed ? "error" : code === 0 ? "complete" : "finished";
    return "finished";
  }

  if (meta.supervised) {
    // taskkill /F (Windows) ends the supervisor before it can record an exit.
    if (killedAt && !processAlive) return goalStatus ?? "killed";
    if (heartbeatIsFresh(state, now) || processAlive) return state ? "running" : "starting";
    if (!state && now - Date.parse(meta.createdAt) < STARTING_GRACE_MS) return "starting";
    return "lost";
  }

  // Unsupervised fallback: liveness from the process, verdict from the events seen.
  if (processAlive) return state?.eventCount ? "running" : "starting";
  if (killedAt) return goalStatus ?? "killed";
  if (meta.kind === "goal" && goalStatus) return goalStatus;
  if (!state || state.assistantMessages === 0) return "failed";
  return assistantFailed ? "error" : "finished";
}

/** Goal state to show: the reported one, or the launch parameters until the first goal_update. */
export function displayGoal(meta: RunMeta, state: RunState | null): GoalState | null {
  if (meta.kind !== "goal") return state?.goal ?? null;
  if (state?.goal) return state.goal;
  // A continuation reports its goal only once it changes.
  if (meta.startGoal) return meta.startGoal;
  return {
    active: true,
    status: "active",
    objective: meta.objective,
    tokenBudget: meta.tokenBudget,
    tokensUsed: 0,
  };
}
