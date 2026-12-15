import { homedir } from "node:os";

/** Replaces the home folder at the start of a path with `~`, which is all a row has room for. */
export function shortenHomePath(path: string): string {
  const home = homedir();
  if (path === home) return "~";
  if (path.startsWith(`${home}/`)) return `~${path.slice(home.length)}`;
  return path;
}
