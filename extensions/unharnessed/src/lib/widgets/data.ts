import { LaunchType, launchCommand } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { wantsAttention } from "@/lib/attention";
import { type RunActivity, readActivity } from "@/lib/runs/activity";
import { listRuns } from "@/lib/runs/store";
import type { RunView } from "@/lib/runs/types";
import { type SessionInfo, listRunningSessions } from "@/lib/sessions";
import { loadUsageHistory } from "@/lib/usage";

/** While a widget is on screen it keeps running: poll fast while something runs, slowly otherwise. */
const ACTIVE_POLL_MS = 3000;
const IDLE_POLL_MS = 20_000;
const USAGE_POLL_MS = 60_000;

/** Widgets can't show a toast on their own: errors are shown in the card instead. */
const quiet = { onError: () => undefined };

export interface Board {
  /** Runs started from Raycast, newest first. */
  runs: RunView[];
  /** Sessions a live Unharnessed process outside Raycast holds. */
  elsewhere: SessionInfo[];
}

export async function loadBoard(): Promise<Board> {
  const [runs, sessions] = await Promise.all([listRuns(), listRunningSessions().catch(() => [])]);
  // A session a Raycast run started is already shown as that run.
  const runSessions = new Set(runs.map((run) => run.state?.sessionId).filter(Boolean));
  return { runs, elsewhere: sessions.filter((session) => !runSessions.has(session.id)) };
}

function usePoll(revalidate: () => void, intervalMs: number) {
  useEffect(() => {
    const timer = setInterval(revalidate, intervalMs);
    return () => clearInterval(timer);
  }, [revalidate, intervalMs]);
}

/** The runs and outside sessions, refreshed while the card is visible. */
export function useBoard() {
  const result = usePromise(loadBoard, [], quiet);
  const busy = Boolean(result.data?.runs.some((run) => run.isActive) || result.data?.elsewhere.length);
  usePoll(result.revalidate, busy ? ACTIVE_POLL_MS : IDLE_POLL_MS);
  return result;
}

/**
 * The token and cost history of every session. A first scan of a long history is cut short by its time
 * budget: the card shows what was read so far (a run must finish within 30 seconds), and the scan goes on
 * while the card is visible or at the next refresh.
 */
export function useUsageHistory() {
  const result = usePromise(loadUsageHistory, [], quiet);
  const unfinished = result.data !== undefined && !result.data.complete;
  usePoll(result.revalidate, unfinished ? 1000 : USAGE_POLL_MS);
  return result;
}

async function readActivityOf(dir: string | undefined): Promise<RunActivity | null> {
  return dir ? readActivity(dir) : null;
}

/** What an active run is doing, from the end of its event log; polled while the run is active. */
export function useActivity(dir: string | undefined, active: boolean) {
  const result = usePromise(readActivityOf, [dir], quiet);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(result.revalidate, ACTIVE_POLL_MS);
    return () => clearInterval(timer);
  }, [active, result.revalidate]);
  return result;
}

/** Runs worth showing first: active ones, then those that stopped short in the last day, then the rest. */
export function orderRuns(runs: RunView[]): { active: RunView[]; attention: RunView[]; recent: RunView[] } {
  const active = runs.filter((run) => run.isActive);
  const attention = runs.filter((run) => wantsAttention(run));
  const shown = new Set([...active, ...attention]);
  return { active, attention, recent: runs.filter((run) => !shown.has(run)) };
}

/** Opens another command of the extension from a widget action. */
export async function openCommand(name: string, title: string, context?: Record<string, string>): Promise<void> {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context });
  } catch (error) {
    await showFailureToast(error, { title: `Could not open ${title}` });
  }
}

export function openRunDetails(runId: string): Promise<void> {
  return openCommand("runs", "the run", { runId });
}

/** Opens the Continue form for a stopped run in the Unharnessed Runs command. */
export function openRunContinue(runId: string): Promise<void> {
  return openCommand("runs", "Continue Run", { runId, continue: "open" });
}

/** Opens a run's details in the Unharnessed Runs command, which exports and opens its transcript. */
export function openRunTranscript(runId: string): Promise<void> {
  return openCommand("runs", "the transcript", { runId, transcript: "open" });
}

/** Opens the Unharnessed Runs list on a session running outside Raycast, which has no details view. */
export function openSessionInRuns(sessionId: string): Promise<void> {
  return openCommand("runs", "Unharnessed Runs", { sessionId });
}
