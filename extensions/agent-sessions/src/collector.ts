import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { environment } from "@raycast/api";
import type { Session } from "./status";

export interface Snapshot {
  sessions: Session[];
  warnings: string[];
  checkedAt: number;
  hooksInstalled: boolean;
  hiddenWorkbenchSessionIds?: string[];
  workbenchParents?: Record<string, string>;
}
const execute = promisify(execFile);
export async function runCollector(
  command = "snapshot",
  ...args: string[]
): Promise<string> {
  const { stdout } = await execute(
    "/usr/bin/python3",
    [join(environment.assetsPath, "agent_status.py"), command, ...args],
    {
      timeout: 15_000,
      maxBuffer: 2 * 1024 * 1024,
    },
  );
  return stdout;
}
