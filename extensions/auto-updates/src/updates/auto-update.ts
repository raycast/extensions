import { checkForUpdates, findBlocker, installUpdate } from ".";
import { errorMessage } from "./system";
import { AvailableUpdate } from "./types";

export type FailedInstall = { id: string; newVersion: string; reason: string };

export type AutoUpdateRun = {
  installed: number;
  waiting: number;
  failedChecks: number;
  failedInstalls: FailedInstall[];
};

export async function installUnblocked(
  updates: AvailableUpdate[],
  onStart?: (update: AvailableUpdate) => void,
): Promise<AutoUpdateRun> {
  const run: AutoUpdateRun = { installed: 0, waiting: 0, failedChecks: 0, failedInstalls: [] };
  for (const update of updates) {
    try {
      if (await findBlocker(update)) {
        run.waiting++;
        continue;
      }
      onStart?.(update);
      const outcome = await installUpdate(update, "skip");
      if (outcome === "installed") run.installed++;
      else run.waiting++;
    } catch (error) {
      run.failedInstalls.push({ id: update.id, newVersion: update.newVersion, reason: errorMessage(error) });
    }
  }
  return run;
}

export async function runAutoUpdate(folders?: string[]): Promise<AutoUpdateRun> {
  const { updates, failures } = await checkForUpdates(folders);
  return { ...(await installUnblocked(updates)), failedChecks: failures.length };
}

export function hasFailed(run: AutoUpdateRun): boolean {
  return run.failedChecks + run.failedInstalls.length > 0;
}

export function summarize(run: AutoUpdateRun): string {
  const parts = [
    run.installed > 0 && `${run.installed} updated`,
    run.waiting > 0 && `${run.waiting} waiting`,
    hasFailed(run) && `${run.failedChecks + run.failedInstalls.length} failed`,
  ].filter((part) => part !== false);
  return parts.join(", ") || "Everything is up to date";
}

export function findFailure(run: AutoUpdateRun | undefined, update: AvailableUpdate): FailedInstall | undefined {
  return run?.failedInstalls.find((failed) => failed.id === update.id && failed.newVersion === update.newVersion);
}
