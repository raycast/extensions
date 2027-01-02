import { isSafeTarget } from "./site";

/**
 * Settings changed in place: the ping target from the Internet pane, and pausing the
 * background checks. Pure rules here; storage in lib/raycast/storage.ts.
 */

const DEFAULT_TARGET = "1.1.1.1";

/** A ping target as typed: trimmed; an IP address or host name only (never something ping reads as an option). */
export function validTarget(input: string | null | undefined): string | null {
  const t = (input ?? "").trim();
  return t && isSafeTarget(t) ? t : null;
}

/** The ping target in use: the one set in the Internet pane, else the preference, else 1.1.1.1. */
export function chooseTarget(override: string | null | undefined, preference: string | null | undefined): string {
  return validTarget(override) ?? validTarget(preference) ?? DEFAULT_TARGET;
}

/**
 * What the menu bar does on its 2-minute run. Paused: no measuring, no automatic speed test; it shows its last
 * reading greyed with "Paused" and when that reading was taken.
 */
export function menuRun(paused: boolean): { measure: boolean; autoTest: boolean } {
  return paused ? { measure: false, autoTest: false } : { measure: true, autoTest: true };
}

/** "Paused, last check 14:02" (the time of the reading the menu bar still shows). */
export function pausedLabel(lastAt: number | null, locale?: string): string {
  if (!lastAt) return "Paused";
  const time = new Date(lastAt).toLocaleTimeString(locale ?? "en-US", { hour: "2-digit", minute: "2-digit" });
  return `Paused, last check ${time}`;
}

/** The background speed test runs only when started by hand, or automatically while checks aren't paused. */
export function backgroundTestRuns(o: { background: boolean; setting: string; paused: boolean }): boolean {
  if (!o.background) return true;
  return o.setting !== "off" && !o.paused;
}
