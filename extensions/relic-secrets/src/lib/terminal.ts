import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { closeMainWindow, environment, open } from "@raycast/api";
import { commandScript } from "./script";
import { cliPath } from "./client";

/**
 * Runs an interactive Relic command in the user's default app for .command files.
 * The file holds only arguments and removes itself when it starts.
 */
export async function openInTerminal(args: string[]): Promise<void> {
  const script = commandScript(cliPath(), args);
  await mkdir(environment.supportPath, { recursive: true });
  const path = join(environment.supportPath, `relic-${randomUUID()}.command`);
  await writeFile(path, script, { mode: 0o700 });
  await closeMainWindow();
  await open(path);
}
