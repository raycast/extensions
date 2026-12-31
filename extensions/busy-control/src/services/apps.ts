import type { BusyApi } from "../api/busy-api";
import { BusyError } from "../api/errors";
import type { BusyApp } from "../types/schemas";
import { waitFor } from "../utils/wait";
import { prepareDisplay } from "./media";

export async function listApps(api: BusyApi): Promise<BusyApp[]> {
  const { apps } = await api.listApps();
  return apps.filter((app) => !app.is_debug).sort((a, b) => a.name.localeCompare(b.name));
}

/** The API answers 404 when no app runs. */
export async function getRunningApp(api: BusyApi): Promise<string | null> {
  try {
    return (await api.runningApp()).app_id || null;
  } catch (error) {
    if (error instanceof BusyError && error.kind === "not-found") return null;
    throw error;
  }
}

/**
 * Like getRunningApp, but returns undefined when the firmware cannot tell.
 * Firmware before 1.6.2 can list, launch, and quit apps, but has no `apps/running`.
 */
async function findRunningApp(api: BusyApi): Promise<string | null | undefined> {
  try {
    return await getRunningApp(api);
  } catch (error) {
    if (error instanceof BusyError && error.kind === "unsupported") return undefined;
    throw error;
  }
}

/** Launches an app and, where the firmware supports it, confirms that the app runs. */
export async function launchApp(api: BusyApi, app: Pick<BusyApp, "id" | "name">): Promise<void> {
  try {
    await api.launchApp(app.id);
  } catch (error) {
    if (error instanceof BusyError && error.kind === "not-found") {
      throw new BusyError("not-found", `${app.name} is no longer installed on the BUSY Bar.`, 404);
    }
    // The API answers 409 for an occupied device and for an app that needs another API version.
    if (error instanceof BusyError && error.kind === "conflict" && /api version/i.test(error.message)) {
      throw new BusyError("unsupported", `${app.name} is not compatible with the firmware of this BUSY Bar.`, 409);
    }
    throw error;
  }
  const isRunning = await waitFor(async () => {
    const running = await findRunningApp(api);
    return running === undefined || running === app.id;
  });
  if (!isRunning) throw new BusyError("http", `The BUSY Bar accepted the request, but ${app.name} is not running.`);
  // Sent content is drawn above apps, so it would hide the app that was just launched.
  await prepareDisplay(api);
}

/**
 * Quits an app. Returns false when that app was not running. The API can only
 * quit the current app, so firmware that cannot name it quits any running app.
 */
export async function quitApp(api: BusyApi, id: string): Promise<boolean> {
  const before = await findRunningApp(api);
  if (before !== undefined && before !== id) return false;
  try {
    await api.quitApp();
  } catch (error) {
    // The app was not running, or it stopped on its own between the two requests.
    if (error instanceof BusyError && error.kind === "conflict" && !(await findRunningApp(api))) return false;
    throw error;
  }
  const hasStopped = await waitFor(async () => {
    const running = await findRunningApp(api);
    return running === undefined || running !== before;
  });
  if (!hasStopped) throw new BusyError("http", "The BUSY Bar accepted the request, but the app is still running.");
  return true;
}

/** The API has no restart endpoint, so this quits and then launches. */
export async function restartApp(api: BusyApi, app: Pick<BusyApp, "id" | "name">): Promise<void> {
  await quitApp(api, app.id);
  await launchApp(api, app);
}
