import { environment } from "@raycast/api";
import fs from "fs";
import path from "path";
import type { RunState } from "@/lib/runs/types";

interface SupervisorModule {
  initialState(): RunState;
  reduceEvent(state: RunState, event: unknown): RunState;
}

export function supervisorScript(): string {
  return path.join(environment.assetsPath, "supervisor.js");
}

/**
 * The event reducer lives in the supervisor script, which also runs on its own
 * outside Raycast; load it from the assets so both share one implementation.
 */
export function loadSupervisorModule(): SupervisorModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require(supervisorScript()) as SupervisorModule;
}

/**
 * Raycast's Node runtime runs the supervisor. Use it only when it is a real Node
 * binary on disk; otherwise runs start without a supervisor.
 */
export function supervisorRuntime(): string | undefined {
  const exec = process.execPath;
  const name = path.basename(exec).toLowerCase();
  if (!/^node(\.exe)?$/.test(name)) return undefined;
  if (!fs.existsSync(exec) || !fs.existsSync(supervisorScript())) return undefined;
  return exec;
}
