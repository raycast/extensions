import { open, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { signalDesktopUrl } from "./text.ts";

/**
 * Opens a chat in Signal Desktop. Signal Desktop only exposes signal.me links for phone numbers,
 * so groups and contacts without a known number just bring Signal to the front.
 */
export async function openInSignalDesktop(target: { type: string; number?: string | null; name: string }) {
  const url = signalDesktopUrl(target);
  try {
    await open(url ?? "/Applications/Signal.app");
  } catch (error) {
    await showFailureToast(error, {
      title: "Could not open Signal Desktop",
      message: "Is it installed? Get it from signal.org/download.",
    });
    return;
  }
  if (url) return;
  await showToast({
    style: Toast.Style.Success,
    title: "Opened Signal",
    message: `Signal Desktop can't link straight to ${target.type === "group" ? "groups" : "this chat"}. Look for "${target.name}".`,
  });
}
