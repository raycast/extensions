// A per-pattern entry point (ISC-117): a raycast:// deeplink opens Run Fabric Pattern on one
// pattern, and a Quicklink saved from it can carry a Raycast hotkey. The link's `context` reaches
// the command as launchContext; this module is the one place that builds and reads it.
import { isPlainName } from "./argv";

/** What the deeplink's `context` carries. One key, so a future field can't be mistaken for it. */
export type PatternLaunchContext = { pattern: string };

export type PatternLaunch =
  /** No context: an ordinary launch from root search. */
  | { kind: "none" }
  | { kind: "pattern"; name: string }
  /** A context arrived but names no usable pattern; `shown` is safe to put in a toast. */
  | { kind: "invalid"; shown: string };

const SHOWN_MAX = 60;
/** Longer than any fabric pattern name; caps what a link can put in the search bar and a toast title. */
export const NAME_MAX = 100;
/** A value from a link, bounded and flattened to one line, so a toast never carries a wall or control bytes. */
function shownValue(v: unknown): string {
  let s: string;
  try {
    s = typeof v === "string" ? v : (JSON.stringify(v) ?? String(v));
  } catch {
    s = String(v);
  }
  // eslint-disable-next-line no-control-regex
  const flat = s.replace(/[\u0000-\u001f\u007f]/g, " ");
  return flat.length > SHOWN_MAX ? `${flat.slice(0, SHOWN_MAX)}…` : flat;
}

/** Reads a launchContext. Never throws: anything it can't use comes back `invalid` with a reason to show. */
export function parsePatternLaunch(context: unknown): PatternLaunch {
  if (context === undefined || context === null) return { kind: "none" };
  if (typeof context !== "object" || Array.isArray(context))
    return { kind: "invalid", shown: `The link's context is not an object: ${shownValue(context)}` };
  if (!("pattern" in context)) return { kind: "invalid", shown: "The link names no pattern." };
  const raw = (context as { pattern: unknown }).pattern;
  if (typeof raw !== "string") return { kind: "invalid", shown: `Not a pattern name: ${shownValue(raw)}` };
  const name = raw.trim();
  if (!name) return { kind: "invalid", shown: "The link names no pattern." };
  if (!isPlainName(name) || name.length > NAME_MAX)
    return { kind: "invalid", shown: `Not a pattern name: ${shownValue(name)}` };
  return { kind: "pattern", name };
}

/** The Quicklink's name, as root search and Settings › Shortcuts list it. */
export const quicklinkName = (pattern: string) => `Fabric: ${pattern}`;

/** The command a pattern link opens: Run Fabric Pattern. */
export const PATTERN_COMMAND = "search";
