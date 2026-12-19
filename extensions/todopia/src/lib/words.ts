// What the HUD says after a run (spec "What the person is told").

import type { Report, Stop } from "./send";

/** why is the reason a run left captures in the queue, in the person's words. */
const why: Record<Stop, string> = {
  offline: "no connection to todopia",
  later: "todopia is busy",
  signin: "sign in to todopia to add it",
  "view-only": "reconnect todopia with “Allow changes” on (log out in the extension's settings)",
  paused: "todopia has paused changes until you choose a plan",
  busy: "another send is running",
};

/** saved is the HUD for a capture left in the queue: why, and when it goes. */
function saved(stop: Stop): string {
  const fix = stop === "signin" || stop === "view-only" || stop === "paused";
  return fix ? `Saved — ${why[stop]}` : `Saved — ${why[stop]}; it's sent next time you open Quick Add`;
}

/** quickAddWords is Quick Add's HUD for its capture (id) after the run's report. */
export function quickAddWords(id: string, r: Report): string {
  const refused = r.refused.find((x) => x.capture.id === id);
  if (refused) return `todopia didn't take it: ${refused.reason} It's on the clipboard.`;
  if (r.added.some((c) => c.id === id)) {
    const earlier = r.added.length - 1;
    return earlier > 0 ? `Added to todopia, with ${earlier} saved earlier` : "Added to todopia";
  }
  return saved(r.stop ?? "busy");
}

/** waitingWords heads the list of captures still in the queue. */
export function waitingWords(n: number): string {
  return n === 1 ? "1 task waiting to sync" : `${n} tasks waiting to sync`;
}

/** sendNowWords is the toast after Send Now: what went in, and why the rest waits. */
export function sendNowWords(r: Report): string {
  const sent = r.added.length;
  const head = sent === 1 ? "Added 1 task to todopia" : sent > 1 ? `Added ${sent} tasks to todopia` : "";
  if (r.stop) {
    return head ? `${head}; the rest wait: ${why[r.stop]}` : `Not sent — ${why[r.stop]}`;
  }
  if (r.refused.length > 0) {
    const last = r.refused[r.refused.length - 1];
    return `${head ? head + ". " : ""}todopia didn't take “${last.capture.title}”: ${last.reason} It's on the clipboard.`;
  }
  return head || "Nothing waiting — every task is in todopia";
}
