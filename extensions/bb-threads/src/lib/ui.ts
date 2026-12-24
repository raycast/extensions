// Shared by the widget and the search command.
import { Color, Icon, open } from "@raycast/api";
import { openThread } from "./bb";
import { SAMPLE_PREFIX } from "./sample";
import type { Reason } from "./threads";

export const BB_APP = "/Applications/bb.app";

export const LOOK: Record<Reason, { icon: Icon; color: Color; label: string }> = {
  error: { icon: Icon.XMarkCircle, color: Color.Red, label: "Stopped with an error" },
  waiting: { icon: Icon.QuestionMarkCircle, color: Color.Orange, label: "Waiting on you" },
  unread: { icon: Icon.CircleFilled, color: Color.Blue, label: "New reply" },
  running: { icon: Icon.CircleProgress50, color: Color.Yellow, label: "Running" },
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Brings bb forward on the thread. Returns an error message, or null when it worked. */
export async function showInBb(bbPath: string, threadId: string): Promise<string | null> {
  if (threadId.startsWith(SAMPLE_PREFIX)) return "It's a sample thread. Turn off Show sample threads in settings.";
  try {
    await open(BB_APP);
    // If bb was closed, its window takes a moment to connect before it can take the thread.
    for (let tries = 0; tries < 6; tries++) {
      if ((await openThread(bbPath, threadId)) > 0) return null;
      await sleep(1000);
    }
    return "No bb window answered";
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
