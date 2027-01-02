// What selecting the Timer row does. No Raycast APIs in this file: the tests run it in plain Node.
import type { Timer } from "./vault.ts";

export type Press =
  | "start" // none is running: open Start Timer
  | "open" // left running on an earlier day: its end time gets typed in its note
  | "show" // a new install's first press: say what's running, and leave it running
  | "stop";

// Until the row first refreshes by itself, Raycast labels it "Activate Background Refresh", and nobody
// would expect that to stop their timer. `refreshes`: the row has refreshed or been selected before.
export function press(timer: Timer | null, refreshes: boolean): Press {
  if (!timer) return "start";
  if (timer.daysAgo > 0) return "open";
  return refreshes ? "stop" : "show";
}

// Whether a run of the Timer command shows that the row refreshes by itself or has been selected. A run
// that Start Timer or the widget asked for shows neither: a new install gets those before its first press.
export function countsAsRefresh(context: { asked?: boolean } | undefined): boolean {
  return !context?.asked;
}
