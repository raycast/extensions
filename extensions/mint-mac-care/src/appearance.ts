// Which ink a command's pictures are drawn in.
//
// Raycast tells a command its appearance once, when it starts, and offers no theme-aware picture for markdown (a
// picture's own `prefers-color-scheme` stays light in a dark window). VM walk 9 (2026-12-22, Raycast 2.18.1): the first
// command opened after macOS switched still hears the appearance from before the switch, even with Raycast closed the
// whole time; the second one hears the right one. On a Mac set to Auto that is every evening's first opening: black
// ink on a dark window, the plan page unreadable but for its price. So the command asks macOS as well.
import { Cache, environment } from "@raycast/api";
import { execFileSync } from "node:child_process";
import type { Appearance } from "./mint-visuals";

/** What Raycast and macOS said when a command last opened. `own`: Raycast keeps a theme of its own, whatever macOS shows. */
export type Seen = { raycast: Appearance; system: Appearance; own?: boolean };

/**
 * The appearance to draw in. Raycast's word stands unless it is the old one: the two agreed at the last opening, macOS
 * has switched since and Raycast still says what it said. When they differ twice in a row it is Raycast's own theme
 * ("Follow System Appearance" off), and stays so until the two switch together again.
 */
export function appearanceFrom(
  raycast: Appearance,
  system: Appearance | undefined,
  last: Seen | undefined,
): { appearance: Appearance; seen?: Seen } {
  if (!system) return { appearance: raycast };
  if (raycast === system) {
    const own = last?.own === true && last.raycast === raycast;
    return { appearance: raycast, seen: { raycast, system, ...(own ? { own } : {}) } };
  }
  const behind = last !== undefined && !last.own && last.raycast === raycast && last.system === raycast;
  if (behind) return { appearance: system, seen: { raycast, system } };
  return { appearance: raycast, seen: { raycast, system, own: true } };
}

/** What macOS shows now: "Dark" is written only while it is dark, Auto included; the read fails while it is light. */
function systemAppearance(): Appearance | undefined {
  try {
    const style = execFileSync("/usr/bin/defaults", ["read", "-g", "AppleInterfaceStyle"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 1_000,
    });
    return style.trim() === "Dark" ? "dark" : "light";
  } catch (error) {
    return (error as { status?: number | null }).status === 1 ? "light" : undefined;
  }
}

const cache = new Cache({ namespace: "mint-appearance" });
const KEY = "seen";

function lastSeen(): Seen | undefined {
  const is = (value: unknown) => value === "light" || value === "dark";
  try {
    const seen = JSON.parse(cache.get(KEY) ?? "null") as Seen | null;
    return seen && is(seen.raycast) && is(seen.system) ? seen : undefined;
  } catch {
    return undefined;
  }
}

let drawn: Appearance | undefined;

/** The appearance this command draws its pictures in, decided once at its first picture (about 5 ms). */
export function appearanceNow(): Appearance {
  if (drawn) return drawn;
  const raycast = environment.appearance === "light" ? "light" : "dark";
  const { appearance, seen } = appearanceFrom(raycast, systemAppearance(), lastSeen());
  if (seen) cache.set(KEY, JSON.stringify(seen));
  drawn = appearance;
  return appearance;
}
