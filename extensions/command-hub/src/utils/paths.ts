import { homedir } from "node:os";
import { isAbsolute, normalize } from "node:path";

export function expandHome(value: string): string {
  const trimmed = value.trim();
  if (trimmed === "~") return homedir();
  if (trimmed.startsWith("~/")) return normalize(`${homedir()}/${trimmed.slice(2)}`);
  return normalize(trimmed);
}

/** Returns a normalized absolute path, or null when the input is not a safe absolute path. */
export function normalizeAbsolutePath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.includes("\0")) return null;
  const expanded = expandHome(trimmed);
  if (!isAbsolute(expanded)) return null;
  return normalize(expanded);
}

export function isPathInside(root: string, candidate: string): boolean {
  const normalizedRoot = normalize(root).replace(/\/+$/, "");
  const normalizedCandidate = normalize(candidate);
  return normalizedCandidate === normalizedRoot || normalizedCandidate.startsWith(`${normalizedRoot}/`);
}
