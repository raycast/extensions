import { getPreferenceValues, showToast, Toast } from "@raycast/api";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

/** One entry as `pocketry-cli --json` prints it. */
export interface Entry {
  index: number;
  text: string;
  kind: string;
  date: string;
  pinned: boolean;
  app?: string;
  collection?: string;
  note?: string;
  truncated?: boolean;
}

interface Preferences {
  cliPath: string;
}

export class PocketryError extends Error {}

/**
 * Runs pocketry-cli and returns its JSON. The first call makes Pocketry ask you to approve "Raycast"; that question
 * can take as long as you like, so the timeout is generous.
 */
export async function cli(args: string[]): Promise<Record<string, unknown>> {
  const { cliPath } = getPreferenceValues<Preferences>();
  try {
    const { stdout } = await run(cliPath, ["--json", "--client", "Raycast", ...args], {
      timeout: 5 * 60 * 1000,
      maxBuffer: 8 * 1024 * 1024,
    });
    return JSON.parse(stdout);
  } catch (error) {
    const e = error as { code?: string; stderr?: string; message?: string };
    if (e.code === "ENOENT") {
      throw new PocketryError(
        `pocketry-cli was not found at ${cliPath}. Install Pocketry, or set the path in this extension's preferences.`,
      );
    }
    const message = (e.stderr ?? e.message ?? "Pocketry refused the request.")
      .split("\n")
      .filter((line) => line && !line.startsWith("Waiting for you to approve"))
      .join(" ")
      .trim();
    throw new PocketryError(message || "Pocketry refused the request.");
  }
}

export async function entries(args: string[]): Promise<Entry[]> {
  const result = await cli(args);
  return (result.entries as Entry[] | undefined) ?? [];
}

export async function reportError(error: unknown) {
  await showToast({
    style: Toast.Style.Failure,
    title: "Pocketry",
    message: error instanceof Error ? error.message : String(error),
  });
}

/** The first line, trimmed, for a list row. */
export function titleOf(entry: Entry): string {
  const first = entry.text.trim().split("\n")[0] ?? "";
  return first.length > 100 ? first.slice(0, 100) + "…" : first;
}

export function subtitleOf(entry: Entry): string {
  const parts = [entry.app, entry.collection ? `in ${entry.collection}` : undefined, entry.note].filter(Boolean);
  return parts.join(" · ");
}
