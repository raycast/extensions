// Brello's helper (Brello.app/Contents/MacOS/brello-mcp): one tool asked, and when it says no, why.
// This file has no Raycast imports, so it can be exercised from plain Node.

import { existsSync } from "node:fs";
import { join } from "node:path";
import { Arguments, CallResult, callTool, resultText, withServer } from "./mcp";

export const STORE_URL = "https://brello.ai/brello/?utm_source=raycast&utm_medium=extension";

/** What went wrong, and so which way out to offer. */
export type Problem =
  | { kind: "missing"; message: string }
  | { kind: "outdated"; message: string }
  | { kind: "unlicensed"; message: string }
  | { kind: "off"; message: string }
  | { kind: "failed"; message: string };

export class BrelloError extends Error {
  constructor(readonly problem: Problem) {
    super(problem.message);
  }
}

const TURN_ON =
  "1. Open Brello.\n2. Open **Settings** in Brello's sidebar.\n3. Under **AI Apps**, turn on **Let AI apps read Brello**.";

export const PROBLEMS = {
  missing: {
    kind: "missing",
    message:
      "These commands read your Mac through Brello, so Brello needs to be installed. If it's somewhere other than the Applications folder, choose it in this extension's preferences.",
  },
  outdated: {
    kind: "outdated",
    message:
      "Raycast reads your Mac through Brello's helper, which came in Brello 0.3.0. Open Brello and choose Brello ▸ Check for Updates, then try again.",
  },
  unlicensed: {
    kind: "unlicensed",
    message:
      "Brello needs an active license. Open Brello to buy or activate one, or to let it check its license, then try again.",
  },
  off: {
    kind: "off",
    message: `Raycast reads your Mac through Brello's helper, which stays off until you turn it on:\n\n${TURN_ON}\n\nThen try again. Raycast can read your Mac's health, its busiest apps, your files' names, what Clean up found and your latest downloads. It can't delete, quit or change anything: that stays in Brello.`,
  },
  wrongApp: {
    kind: "failed",
    message:
      "The app chosen in this extension's preferences isn't Brello. Choose Brello there, or leave it empty to use Brello in the Applications folder.",
  },
} satisfies Record<string, Problem>;

/** brello-mcp inside the app, or why there is none: no Brello, or a Brello from before the helper. */
export function helperIn(appPath: string): string {
  const app = appPath.replace(/\/$/, "");
  const path = join(app, "Contents/MacOS/brello-mcp");
  if (existsSync(path)) return path;
  throw new BrelloError(existsSync(join(app, "Contents/MacOS/Brello")) ? PROBLEMS.outdated : PROBLEMS.missing);
}

interface Status {
  licensed?: boolean;
  allowed?: boolean;
}

/** Why the helper said no: its license, its switch, or the tool's own words. */
function problemFor(status: Status | undefined, refusal: string): Problem {
  if (status?.licensed === false) {
    if (status.allowed === false) {
      return {
        kind: "unlicensed",
        message: `${PROBLEMS.unlicensed.message}\n\nThen let Raycast read Brello:\n\n${TURN_ON}`,
      };
    }
    return PROBLEMS.unlicensed;
  }
  if (status?.allowed === false) return PROBLEMS.off;
  return { kind: "failed", message: refusal || "Brello couldn't read that. Try again." };
}

/**
 * Asks Brello's helper one tool and returns its answer. Every tool only reads: nothing on the Mac changes.
 * `extraArgs` passes words to the helper itself (only the tests use it, for `--sandbox <folder>`).
 */
export async function ask(
  helper: string,
  name: string,
  args: Arguments = {},
  extraArgs: string[] = [],
): Promise<CallResult> {
  return withServer(
    helper,
    async (session) => {
      let result: CallResult;
      try {
        result = await callTool(session, name, args);
      } catch (error) {
        // Brello Super's helper, or an older Brello's, has no such tool.
        if (error instanceof Error && /Unknown tool/i.test(error.message)) throw new BrelloError(PROBLEMS.wrongApp);
        throw error;
      }
      if (!result.isError) return result;
      const status = await callTool(session, "brello_status", {}).catch(() => undefined);
      throw new BrelloError(problemFor(status?.structuredContent as Status | undefined, resultText(result)));
    },
    { args: extraArgs },
  );
}

/** A problem from anything thrown. */
export function problemOf(error: unknown): Problem {
  if (error instanceof BrelloError) return error.problem;
  const message = error instanceof Error ? error.message : String(error);
  return { kind: "failed", message };
}

// The answers' shapes, as Brello's helper gives them in structuredContent.

export interface CheckupArea {
  area: string;
  status: string;
  verdict: string;
}

export interface CheckupFinding {
  area: string;
  status: string;
  title: string;
  detail: string;
}

export interface Checkup {
  score: number;
  grade: string;
  verdict: string;
  read?: string;
  attention: CheckupFinding[];
  areas: CheckupArea[];
}

export interface ProcessRow {
  name: string;
  pid: number;
  cpuPercent: number;
  memoryBytes: number;
  kind?: string;
}

export interface FileRow {
  name: string;
  path: string;
  bytes: number;
  kind?: string;
  date?: string;
  from?: string[];
}

export interface Finding {
  list: string;
  count: number;
  bytes: number;
  partial?: boolean;
  examples: FileRow[];
}

export interface SearchAnswer {
  total: number;
  files: FileRow[];
  note?: string;
}

export const readers = {
  checkup: async (helper: string, extraArgs?: string[]) =>
    (await ask(helper, "health_checkup", {}, extraArgs)).structuredContent as unknown as Checkup,
  processes: async (helper: string, sort: "cpu" | "memory", extraArgs?: string[]) =>
    ((await ask(helper, "top_processes", { sort, limit: 30 }, extraArgs)).structuredContent?.processes ??
      []) as ProcessRow[],
  search: async (helper: string, query: string, extraArgs?: string[]): Promise<SearchAnswer> => {
    const result = await ask(helper, "search_files", { query, limit: 50 }, extraArgs);
    const content = result.structuredContent ?? {};
    const text = resultText(result).split("\n");
    // The note, when there is one, is the line after the files (what the search read the words as, or what it left out).
    const files = (content.files ?? []) as FileRow[];
    const note = text.length > files.length + 1 ? text.slice(files.length + 1).join(" ") : undefined;
    return { total: Number(content.total ?? files.length), files, note };
  },
  cleanUp: async (helper: string, extraArgs?: string[]) =>
    ((await ask(helper, "clean_up_findings", {}, extraArgs)).structuredContent?.findings ?? []) as Finding[],
  downloads: async (helper: string, extraArgs?: string[]) =>
    ((await ask(helper, "latest_downloads", { limit: 30 }, extraArgs)).structuredContent?.files ?? []) as FileRow[],
};
