import { execFile } from "node:child_process";
import { getApplications, getPreferenceValues, open, showHUD, showToast, Toast } from "@raycast/api";

const TELLIE_BUNDLE_ID = "io.skytech.Tellie";
const GET_TELLIE_URL = "https://tellieapp.com/?via=mkt-raycast";

/** The label shown beside this extension's lines in the notch. */
export function sourceName(): string {
  const { source } = getPreferenceValues<Preferences>();
  return source && source.trim() ? source.trim() : "Raycast";
}

/**
 * Builds a tellie:// URL. Values are encoded with encodeURIComponent so spaces
 * become %20 (Tellie reads "+" as a literal plus in some versions).
 */
export function tellieURL(verb: string, params: Record<string, string | undefined>): string {
  const query = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== "")
    .map(([key, value]) => `${key}=${encodeURIComponent(value as string)}`)
    .join("&");
  return query ? `tellie://${verb}?${query}` : `tellie://${verb}`;
}

async function isTellieInstalled(): Promise<boolean> {
  const apps = await getApplications();
  return apps.some((app) => app.bundleId === TELLIE_BUNDLE_ID);
}

/**
 * Opens a tellie:// URL in the background (`open -g`) so Tellie never takes
 * focus. If Tellie is missing, shows a toast that offers the download. Never
 * rejects: any failure becomes a failure toast.
 */
export async function sendToTellie(url: string, doneMessage: string): Promise<void> {
  try {
    if (!(await isTellieInstalled())) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Tellie is not installed",
        message: "Get the free Mac app to use these commands.",
        primaryAction: {
          title: "Get Tellie",
          onAction: () => open(GET_TELLIE_URL),
        },
      });
      return;
    }
    await new Promise<void>((resolve, reject) => {
      execFile("open", ["-g", url], (error) => (error ? reject(error) : resolve()));
    });
    await showHUD(doneMessage);
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not reach Tellie",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function showNothingToSend(what: string): Promise<void> {
  await showToast({ style: Toast.Style.Failure, title: `No ${what} to send` });
}
