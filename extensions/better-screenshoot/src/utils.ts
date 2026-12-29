import { closeMainWindow, confirmAlert, getApplications, open, showToast, Toast } from "@raycast/api";

const BUNDLE_ID = "com.betterscreenshoot.app";
const INSTALL_URL = "https://github.com/sriverogalan/better-screenshoot#install";

export type Action =
  | "capture-area"
  | "capture-screen"
  | "capture-window"
  | "capture-scroll"
  | "capture-gif"
  | "open-history"
  | "open-settings";

async function isAppInstalled(): Promise<boolean> {
  try {
    const applications = await getApplications();
    return applications.some((application) => application.bundleId === BUNDLE_ID);
  } catch {
    // Not knowing is no reason to stop someone who has the app: opening the link will tell.
    return true;
  }
}

async function offerInstall(): Promise<void> {
  const accepted = await confirmAlert({
    title: "Install Better Screenshoot",
    message:
      "These commands control the Better Screenshoot app, which is not on this Mac. It is free and needs macOS 12 or later on Apple Silicon.",
    icon: "extension-icon.png",
    primaryAction: { title: "Open Install Guide" },
  });
  if (accepted) {
    await open(INSTALL_URL);
  }
}

/** Hands the action to the app, or offers to install the app when it is missing. */
export async function runInApp(action: Action): Promise<void> {
  if (!(await isAppInstalled())) {
    await offerInstall();
    return;
  }

  try {
    // No message on success: it would end up in the capture, and only the app knows how it went.
    await closeMainWindow();
    await open(`betterscreenshoot://${action}`);
  } catch {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open Better Screenshoot",
      message: "Open the app once, then try again.",
      primaryAction: { title: "Open Install Guide", onAction: () => open(INSTALL_URL) },
    });
  }
}
