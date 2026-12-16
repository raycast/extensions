import { environment } from "@raycast/api";
import { randomUUID } from "node:crypto";
import { unwatchFile, watchFile } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const selectionPath = join(environment.supportPath, "widget-hidden-providers.json");

export async function readHiddenProviders(): Promise<string[]> {
  try {
    const stored: unknown = JSON.parse(await readFile(selectionPath, "utf8"));
    return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : [];
  } catch (error) {
    if (error instanceof SyntaxError || (error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export async function writeHiddenProviders(hidden: string[]): Promise<void> {
  await mkdir(environment.supportPath, { recursive: true });
  const temporary = `${selectionPath}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify(hidden));
    await rename(temporary, selectionPath);
  } finally {
    await rm(temporary, { force: true });
  }
}

/** Refresh even when the widget is still running after the picker closes. */
export function watchProviderSelection(onChange: () => void): () => void {
  watchFile(selectionPath, { interval: 500, persistent: false }, onChange);
  return () => unwatchFile(selectionPath, onChange);
}
