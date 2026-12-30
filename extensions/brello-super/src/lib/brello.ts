import { getPreferenceValues } from "@raycast/api";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Arguments, CallResult, McpTool, callTool, listTools, withServer } from "./mcp";

export const STORE_URL = "https://brello.ai/super/?utm_source=raycast&utm_medium=extension";
export const BUNDLE_ID = "ai.brello.mac";

/** Tools the extension doesn't list: the status check is used inside, and the rest work only in Brello Super's window. */
const HIDDEN = new Set(["brello_status", "undo_last_rename", "batch_rename", "organize_downloads"]);

/** What went wrong, and so which way out to offer. */
export type Problem =
  | { kind: "missing"; message: string }
  | { kind: "closed"; message: string }
  | { kind: "off"; message: string }
  | { kind: "failed"; message: string };

export class BrelloError extends Error {
  constructor(readonly problem: Problem) {
    super(problem.message);
  }
}

/** Where Brello Super.app is: the app chosen in the preferences, else the Applications folder. */
export function appPath(): string {
  const { brelloApp } = getPreferenceValues<Preferences>();
  return (brelloApp?.path || "/Applications/Brello Super.app").replace(/\/$/, "");
}

/** brello-mcp inside the app, or a "missing" problem. */
export function binary(): string {
  const path = join(appPath(), "Contents/MacOS/brello-mcp");
  if (!existsSync(path)) {
    throw new BrelloError({
      kind: "missing",
      message: "Brello Super isn't installed. These commands use its file tools, so get Brello Super first.",
    });
  }
  return path;
}

/** The results folder chosen in the preferences, if any. */
export function outputFolder(): string | undefined {
  const { outputFolder } = getPreferenceValues<Preferences>();
  return outputFolder?.trim() || undefined;
}

interface Status {
  licensed?: boolean;
  allowed?: boolean;
  tools_on?: number;
}

/** Why no tools are offered: the license, or Brello Super's switch for AI apps. */
function closedProblem(status: Status | undefined): Problem {
  if (status && status.licensed === false) {
    return {
      kind: "closed",
      message:
        "Brello Super needs an active license. Open Brello Super to buy or activate one, or to let it check its license, then try again.",
    };
  }
  if (status && status.allowed === false) {
    return {
      kind: "closed",
      message:
        "Brello Super's tools are turned off for other apps. In Brello Super, open Settings, then Toolbox, then AI Apps, and turn them on.",
    };
  }
  return {
    kind: "closed",
    message: "Every tool is switched off for other apps. Turn some on in Brello Super's Settings, under Toolbox.",
  };
}

/** Every tool Brello Super offers now, in its own order. */
export async function loadTools(): Promise<McpTool[]> {
  const path = binary();
  return withServer(path, async (session) => {
    const tools = await listTools(session);
    const usable = tools.filter((tool) => !HIDDEN.has(tool.name));
    if (usable.length > 0) return usable;
    const status = await callTool(session, "brello_status", {}).catch(() => undefined);
    throw new BrelloError(closedProblem(status?.structuredContent as Status | undefined));
  });
}

/** One tool by name, or an "off" problem when it is switched off in Brello Super. */
export async function loadTool(name: string): Promise<McpTool> {
  const tools = await loadTools();
  const tool = tools.find((candidate) => candidate.name === name);
  if (!tool) {
    throw new BrelloError({
      kind: "off",
      message:
        "This tool is switched off for other apps. Turn it on in Brello Super's Settings, under Toolbox, then AI Apps.",
    });
  }
  return tool;
}

/** Runs a tool and waits for it. Results never replace the originals. */
export async function runTool(
  name: string,
  args: Arguments,
  onProgress?: (fraction: number, message?: string) => void,
  signal?: AbortSignal,
): Promise<CallResult> {
  const path = binary();
  return withServer(path, (session) => callTool(session, name, args, onProgress), { signal });
}

/** A path with the home folder written as ~, for showing. */
export function tidyPath(path: string): string {
  const home = homedir();
  return path.startsWith(home + "/") ? "~" + path.slice(home.length) : path;
}

/** A problem from anything thrown. */
export function problemOf(error: unknown): Problem {
  if (error instanceof BrelloError) return error.problem;
  const message = error instanceof Error ? error.message : String(error);
  return { kind: "failed", message };
}
