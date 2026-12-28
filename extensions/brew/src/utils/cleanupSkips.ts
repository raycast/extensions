/**
 * Formulae whose old versions the user told Clean Up to leave alone.
 *
 * Kept by formula name because that is the only thing Homebrew can exempt
 * (`HOMEBREW_NO_CLEANUP_FORMULAE`). It has no equivalent for a cached download,
 * a cask or a log, so those can't be skipped.
 *
 * Unlike the Adopt ignore list, an unreadable value THROWS. Reading it as empty
 * would delete the very versions the user asked to keep.
 */

import { LocalStorage } from "@raycast/api";

const SKIPPED_KEY = "cleanup.skipped";

export async function loadCleanupSkips(): Promise<string[]> {
  const raw = await LocalStorage.getItem<string>(SKIPPED_KEY);
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || parsed.some((name) => typeof name !== "string")) {
    throw new Error("The list of skipped packages could not be read");
  }
  return parsed as string[];
}

export async function setCleanupSkip(name: string, skip: boolean): Promise<void> {
  const names = new Set(await loadCleanupSkips());
  if (skip) names.add(name);
  else names.delete(name);
  await LocalStorage.setItem(SKIPPED_KEY, JSON.stringify([...names].sort()));
}
