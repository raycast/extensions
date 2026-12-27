// What the Timer widget's card says, read from the vault. No Raycast APIs in this file: the tests run
// it in plain Node.
import { type Timer, type Vault, VaultError } from "./vault.ts";

export type Card =
  // `late`: left running on an earlier day, so its end time has to be typed in its note
  | { kind: "running" | "late"; timer: Timer; title: string; subtitle?: string; startedAt: number }
  | { kind: "none"; title: string }
  | { kind: "error"; title: string; settings: boolean };

// "42:10", then "1:05:30" from an hour on: the time between two moments, in ms
export function clockTime(from: number, to: number): string {
  const s = Math.max(0, Math.floor((to - from) / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  const minutes = Math.floor(s / 60) % 60;
  const hours = Math.floor(s / 3600);
  return hours ? `${hours}:${two(minutes)}:${two(s % 60)}` : `${minutes}:${two(s % 60)}`;
}

export function readCard(v: Vault): Card {
  try {
    const timer = v.running();
    if (!timer) return { kind: "none", title: "No timer running" };
    const now = v.clock();
    // Entries keep whole minutes, so the seconds count from the start of the entry's minute
    const startedAt = now.clone().startOf("minute").valueOf() - timer.minutes * 60_000;
    const title = timer.title || "Timer";
    if (timer.daysAgo === 0) return { kind: "running", timer, title, subtitle: timer.project, startedAt };
    const day = now.clone().subtract(timer.daysAgo, "days").format("M/D");
    return { kind: "late", timer, title: `⚠ ${title}`, subtitle: `Running since ${day} ${timer.start}`, startedAt };
  } catch (error) {
    const known = error instanceof VaultError;
    return {
      kind: "error",
      title: known ? error.message : "Couldn't read the vault",
      settings: known && error.kind === "settings",
    };
  }
}
