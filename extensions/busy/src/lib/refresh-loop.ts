import type { Office } from "./config";

/**
 * What a running refresh should do next:
 * - `continue`: go on to the next office.
 * - `stopAndReturn`: stop before the next office, but still switch back to the default office
 *   (you used the extension, but did not choose a workspace).
 * - `stopHere`: stop and leave Busy where it is (you switched workspace yourself).
 */
export type StopDecision = "continue" | "stopAndReturn" | "stopHere";

export interface RefreshLoopDeps {
  switchTo(office: Office): Promise<void>;
  fetchOffice(office: Office): Promise<void>;
  onError(office: Office, error: unknown): void;
  /** Called before each office, for progress messages. */
  onStart?(office: Office, index: number, total: number): void;
  /** Asked before each office and again before the final switch back. Defaults to `continue`. */
  shouldStop?(): StopDecision;
}

/**
 * Switches to each office and fetches it. A failing office does not stop the others.
 * The default office goes last, and Busy is switched back to it at the end even when
 * something failed or the run was stopped, unless `shouldStop` answered `stopHere`.
 * Returns the names of offices that failed.
 */
export async function runRefreshLoop(offices: Office[], defaultId: string, deps: RefreshLoopDeps): Promise<string[]> {
  const home = offices.find((o) => o.id === defaultId);
  const ordered = home ? [...offices.filter((o) => o !== home), home] : offices;
  const decide = () => deps.shouldStop?.() ?? "continue";
  const failed: string[] = [];
  let leaveHere = false;
  let switchedAway = false;
  try {
    for (const [index, office] of ordered.entries()) {
      const decision = decide();
      if (decision !== "continue") {
        leaveHere = decision === "stopHere";
        break;
      }
      deps.onStart?.(office, index, ordered.length);
      switchedAway = true;
      try {
        await deps.switchTo(office);
        await deps.fetchOffice(office);
      } catch (error) {
        deps.onError(office, error);
        failed.push(office.name);
      }
    }
  } finally {
    // Ask once more: you may have switched workspace yourself during the last office.
    if (home && switchedAway && !leaveHere && decide() !== "stopHere") await deps.switchTo(home);
  }
  return failed;
}

/** Cache timestamps a background refresh compares against their values when it started. */
export interface UseMarks {
  /** Last time you used the extension at all. */
  usedAt?: number;
  /** Last time you switched Busy workspace yourself. */
  switchedAt?: number;
}

/**
 * A switch you made yourself since the run started leaves Busy where you put it; mere use
 * stops the run but still takes you back to the default office.
 */
export function stopDecision(atStart: UseMarks, now: UseMarks): StopDecision {
  if (now.switchedAt !== atStart.switchedAt) return "stopHere";
  if (now.usedAt !== atStart.usedAt) return "stopAndReturn";
  return "continue";
}

/**
 * What a run should do: a background run stops on any use; a run you started only stops
 * when you switch workspace yourself, and then leaves Busy where you put it.
 */
export function runDecision(background: boolean, atStart: UseMarks, now: UseMarks): StopDecision {
  const decision = stopDecision(atStart, now);
  return background || decision === "stopHere" ? decision : "continue";
}

export interface PollOptions {
  intervalMs: number;
  timeoutMs: number;
  sleep(ms: number): Promise<void>;
  now(): number;
}

/**
 * Calls `attempt` right away and then every `intervalMs` until it answers something other
 * than undefined, or `timeoutMs` has passed. Answers undefined on timeout.
 */
export async function pollUntil<T>(attempt: () => T | undefined, opts: PollOptions): Promise<T | undefined> {
  const deadline = opts.now() + opts.timeoutMs;
  for (;;) {
    const value = attempt();
    if (value !== undefined) return value;
    if (opts.now() + opts.intervalMs > deadline) return undefined;
    await opts.sleep(opts.intervalMs);
  }
}
