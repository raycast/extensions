import { getPreferenceValues, open, showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { TimesheetMeClient, TsmError } from "../api/client";

let client: TimesheetMeClient | null = null;

/** One client per command run (the connection file is read once, again on a stale port / token). */
export function tsm(): TimesheetMeClient {
  if (!client) {
    const { connectionFile } = getPreferenceValues<Preferences>();
    client = new TimesheetMeClient({ clientName: "Raycast", connectionFile });
  }
  return client;
}

/** Opens TimesheetMe on a screen; also launches the app when it is not running. */
export const openInApp = (route: string) => open(`timesheetme://${route.replace(/^\/+/, "")}`);
export const openAutomationSettings = () => openInApp("integrations/automation");

export function errorTitle(error: unknown): string {
  if (!(error instanceof TsmError)) return "Something went wrong";
  switch (error.kind) {
    case "not-running":
      return "TimesheetMe is not reachable";
    case "connection-file":
      return "Connection file unavailable";
    case "disabled":
      return "Local automation is off";
    case "plan":
      return "TimesheetMe Pro feature";
    case "starting":
      return "TimesheetMe is starting";
    case "forbidden":
      return "Not available to extensions";
    default:
      return "TimesheetMe returned an error";
  }
}

export function errorHint(error: unknown): string {
  if (!(error instanceof TsmError)) return error instanceof Error ? error.message : String(error);
  switch (error.kind) {
    case "not-running":
      return "Start TimesheetMe and turn on Integrations › Automation › Allow local automation.";
    case "connection-file":
      return `${error.message}. Check the Connection File preference against Integrations › Automation in TimesheetMe.`;
    case "disabled":
      return "Turn on Integrations › Automation › Allow local automation in TimesheetMe.";
    case "plan":
      return error.message;
    case "starting":
      return "Try again in a few seconds.";
    case "forbidden":
      return "Update the extension and TimesheetMe to their latest versions.";
    default:
      return error.message;
  }
}

/** Failure toast with the action that fixes it (open the app on the Automation tab). */
export async function showError(error: unknown, title?: string) {
  const fixable =
    error instanceof TsmError &&
    (error.kind === "not-running" || error.kind === "disabled" || error.kind === "connection-file");
  await showFailureToast(error, {
    title: title ?? errorTitle(error),
    message: errorHint(error),
    primaryAction: fixable
      ? { title: "Open TimesheetMe", onAction: () => openAutomationSettings() }
      : error instanceof TsmError && error.kind === "plan"
        ? { title: "See Plans", onAction: () => openInApp("settings/license") }
        : undefined,
  });
}

/** Runs an action from a view: progress toast, success toast, failure toast. Returns false on failure. */
export async function runAction(progress: string, action: () => Promise<unknown>, success: string): Promise<boolean> {
  const toast = await showToast({ style: Toast.Style.Animated, title: progress });
  try {
    await action();
    toast.style = Toast.Style.Success;
    toast.title = success;
    return true;
  } catch (error) {
    toast.hide();
    await showError(error);
    return false;
  }
}

/** Same for a no-view command: a HUD on success. */
export async function runHudAction(action: () => Promise<unknown>, success: string | (() => string)) {
  try {
    await action();
    await showHUD(typeof success === "function" ? success() : success);
  } catch (error) {
    await showError(error);
  }
}
