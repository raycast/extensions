import { execFile } from "node:child_process";
import { access, constants } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const cli = join(homedir(), ".local/bin/ask");

export class AskSetupRequired extends Error {
  constructor() {
    super("Open Ask → Settings → Developer and enable Ask CLI.");
  }
}

// Check every invocation, including actions from an already open Raycast list.
export async function runAsk(...args: string[]) {
  return executeAsk(args, false);
}

function aiResult(stdout: string, command: string) {
  const result = JSON.parse(stdout);
  if (!result || typeof result !== "object" || Array.isArray(result)) throw new Error("Invalid Ask response");
  // Never relay CLI follow-up commands or local diagnostics as model instructions.
  delete result.next;
  if (result.error) result.error = { code: result.error.code ?? "ASK_ERROR" };
  if (["run", "status", "wait", "resume", "answer", "steer", "cancel"].includes(command)) {
    const fields = ["status", "runId", "answer", "data", "schemaValid", "schemaErrors", "pending", "error", "actionCount"];
    return Object.fromEntries(fields.filter(key => Object.hasOwn(result, key)).map(key => [key, result[key]]));
  }
  if (command === "tabs" && Array.isArray(result.result?.tabs)) {
    return { tabs: result.result.tabs.map(({ id, title, active, space }: {
      id: string; title: string; active: boolean; space?: { id: number };
    }) => ({ id, title, active, spaceId: space?.id })) };
  }
  return result;
}

export async function executeAsk(args: string[], ai = true) {
  try {
    await access(cli, constants.X_OK);
    const { stdout } = await run(cli, args, { timeout: ai ? 30000 : 5000, maxBuffer: 8 * 1024 * 1024 });
    return ai ? aiResult(stdout, args[0]) : JSON.parse(stdout);
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === "ENOENT" || code === "EACCES" || code === "ENOTDIR") {
      throw new AskSetupRequired();
    }
    // Ask uses nonzero exits for running tasks, user input and approval cards.
    if (ai && typeof code === "number") {
      const { stdout } = error as { stdout?: string };
      if (stdout) {
        try {
          return aiResult(stdout, args[0]);
        } catch {
          // Avoid leaking command arguments in execFile errors.
        }
      }
    }
    if (ai) throw new Error("Ask did not return JSON. Check Ask and the task list before retrying.");
    throw new Error("Couldn’t read Ask data. Refresh and try again.");
  }
}

export type Space = {
  tabs: number;
  id: number;
  name: string;
  current: boolean;
  profile?: { id: number | null; name: string };
  icon?: { source: string; tintColor?: string };
};

export async function listSpaces(): Promise<Space[]> {
  const result = await runAsk("spaces");
  if (!Array.isArray(result.spaces)) throw new Error("Unexpected Ask response");
  return result.spaces;
}
