import { getPreferenceValues, openExtensionPreferences, showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { fetchRemoteScreen, parseRemoteLink, sendRemoteAction } from "./lib/remote";

export default async function TogglePlayCommand() {
  const { remoteUrl = "" } = getPreferenceValues<ExtensionPreferences>();
  if (!parseRemoteLink(remoteUrl)) {
    await showToast({
      style: Toast.Style.Failure,
      title: "YapCam Remote link not set",
      message: "Paste your Remote link from yapcam.cc/dock or yapcam.cc/teleprompter in Extension Preferences.",
      primaryAction: {
        title: "Open Preferences",
        onAction: () => {
          void openExtensionPreferences();
        },
      },
    });
    return;
  }

  try {
    const current = await fetchRemoteScreen(remoteUrl);
    if (!current) {
      throw new Error("YapCam did not respond. Keep yapcam.cc/dock or yapcam.cc/teleprompter open with Remote active.");
    }
    const nextAction = !current.open ? "open" : current.going ? "pause" : "play";
    const after = await sendRemoteAction(remoteUrl, nextAction);
    await showHUD(`YapCam: ${after.going ? "Playing" : "Paused"}`);
  } catch (error) {
    await showFailureToast(error, { title: "Could not toggle YapCam teleprompter" });
  }
}
