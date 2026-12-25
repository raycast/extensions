import { getPreferenceValues } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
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

const defaultCliPath = "/Applications/Pocketry.app/Contents/MacOS/pocketry-cli";

/** The CLI to run: the preference (Pocketry.app or the tool inside it), or the usual place. */
function resolvedCliPath(): string {
  const chosen = getPreferenceValues<Preferences>().cliPath?.trim().replace(/\/+$/, "");
  if (!chosen) return defaultCliPath;
  return chosen.endsWith(".app") ? `${chosen}/Contents/MacOS/pocketry-cli` : chosen;
}

/** Pocketry sends at most this many characters of an entry; longer ones come with `truncated`. */
export const sharedCharacterLimit = 4_000;

export class PocketryError extends Error {}

/**
 * Runs pocketry-cli and returns its JSON. The first call makes Pocketry ask you to approve "Raycast"; that question
 * can take as long as you like, so the timeout is generous.
 */
export async function cli(args: string[]): Promise<Record<string, unknown>> {
  const cliPath = resolvedCliPath();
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
        `pocketry-cli was not found at ${cliPath}. Install Pocketry, or choose where it is in this extension's preferences (Pocketry Location).`,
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
  await showFailureToast(error, { title: "Pocketry" });
}

/** A Markdown code block that shows the text as it is, even when it contains backticks. */
export function literalMarkdown(text: string): string {
  const longestRun = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(Math.max(3, longestRun + 1));
  return `${fence}\n${text}\n${fence}`;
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
