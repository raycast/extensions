import { existsSync } from "node:fs";

/** Dependency-free, so the metronome can use it without bundling the pitch detector. */
export function findSox(): string {
  const path = ["/opt/homebrew/bin/sox", "/usr/local/bin/sox", "/usr/bin/sox"].find(existsSync);
  if (!path) throw new Error("SoX is not installed. Run: brew install sox.");
  return path;
}
