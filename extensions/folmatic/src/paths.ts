import { homedir } from "node:os";

/** Expands a leading `~` to the home directory. */
export function expandTilde(path: string): string {
  return path.replace(/^~(?=$|\/)/, homedir());
}

/** Spotlight rejects quotes and backslashes inside its name predicate. */
export function sanitizeForSpotlight(input: string): string {
  return input.replace(/["\\]/g, "");
}

/** Shortens a path for display: `/Users/me/Code` → `~/Code`. */
export function tildify(path: string): string {
  const home = homedir();
  return path === home || path.startsWith(`${home}/`)
    ? `~${path.slice(home.length)}`
    : path;
}
