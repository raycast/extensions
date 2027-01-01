/**
 * The checks every refresh starts with, in the commands and the widgets alike:
 * is the installed app new enough, and is it running
 */

import { getProcessTable, ProcessTable } from "./apps";
import { isTooOld, readInstalledVersion } from "./appVersion";

/** Whether the database can be read right now */
export interface MonitorStatus {
  outdatedVersion: string | null; // the installed version when it is too old, otherwise null
  table: ProcessTable | null; // the running processes, or null when the app is too old or not running
}

/** Checks the installed version first, then whether the app is running */
export async function readMonitorStatus(): Promise<MonitorStatus> {
  const installedVersion = await readInstalledVersion();
  if (installedVersion !== null && isTooOld(installedVersion)) {
    return { outdatedVersion: installedVersion, table: null };
  }

  const table = await getProcessTable();
  if (!table.isMonitorRunning) {
    return { outdatedVersion: null, table: null };
  }
  return { outdatedVersion: null, table: table };
}
