// Shared by the widget and the search command.
import { Color, Icon } from "@raycast/api";
import { openBbApp, openThread } from "./bb";
import { SAMPLE_PREFIX } from "./sample";
import type { Reason } from "./threads";

export const LOOK: Record<Reason, { icon: Icon; color: Color; label: string }> = {
  error: { icon: Icon.XMarkCircle, color: Color.Red, label: "Stopped with an error" },
  waiting: { icon: Icon.QuestionMarkCircle, color: Color.Orange, label: "Waiting on you" },
  unread: { icon: Icon.CircleFilled, color: Color.Blue, label: "New reply" },
  running: { icon: Icon.CircleProgress50, color: Color.Yellow, label: "Running" },
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Raycast stops a widget action after 30 seconds, so give up well before that.
const OPEN_DEADLINE_MS = 20_000;
const TRY_TIMEOUT_MS = 4_000;

/** Brings bb forward on the thread. Returns an error message, or null when it worked. */
export async function showInBb(bbPath: string, threadId: string): Promise<string | null> {
  if (threadId.startsWith(SAMPLE_PREFIX)) return `It's a sample thread. Turn off "Show sample threads" in settings.`;
  try {
    await openBbApp();
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  // If bb was closed, its server and window take a moment to start, so the CLI
  // may fail or find no window at first: keep trying until the deadline.
  const deadline = Date.now() + OPEN_DEADLINE_MS;
  let lastError = "No bb window answered";
  while (Date.now() < deadline) {
    try {
      const timeout = Math.min(TRY_TIMEOUT_MS, deadline - Date.now());
      if ((await openThread(bbPath, threadId, timeout)) > 0) return null;
      lastError = "No bb window answered";
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
    await sleep(1000);
  }
  return lastError;
}
