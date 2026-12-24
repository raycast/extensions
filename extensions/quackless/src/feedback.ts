import { open, showHUD, showToast, Toast } from "@raycast/api";
import { NotInstalledError, type Status } from "./agent";
import { summarize } from "./presentation";

export const PRIVACY_SETTINGS = "x-apple.systempreferences:com.apple.preference.security?Privacy_AudioCapture";
export const SETUP_GUIDE = "https://github.com/yosofbadr/quackless#install";

export async function reportProblem(error: unknown) {
  const missing = error instanceof NotInstalledError;
  await showToast({
    style: Toast.Style.Failure,
    title: missing ? "Quackless is not installed" : "Quackless had a problem",
    message: missing ? "Install the free app first" : String(error instanceof Error ? error.message : error),
    primaryAction: missing ? { title: "Open Setup Guide", onAction: () => open(SETUP_GUIDE) } : undefined,
  });
}

export async function reportStatus(status: Status) {
  const { title, tone } = summarize(status);
  if (tone !== "problem") return showHUD(title);
  await showToast({
    style: Toast.Style.Failure,
    title,
    primaryAction: { title: "Open Privacy Settings", onAction: () => open(PRIVACY_SETTINGS) },
  });
}
