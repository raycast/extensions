import { getPreferenceValues, openExtensionPreferences, showHUD, showToast, Toast } from "@raycast/api";
import { fetchRemoteScreen, parseRemoteLink, sendRemoteAction } from "./lib/remote";

interface Preferences {
  remoteUrl?: string;
}

export default async function TogglePlayCommand() {
  const { remoteUrl = "" } = getPreferenceValues<Preferences>();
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
    const nextAction = current && !current.open ? "open" : current?.going ? "pause" : "play";
    const after = await sendRemoteAction(remoteUrl, nextAction);
    if (after) {
      await showHUD(`YapCam: ${after.going ? "Playing" : "Paused"}`);
    } else {
      await showHUD(nextAction === "pause" ? "YapCam: Pause sent" : "YapCam: Play sent");
    }
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not reach YapCam",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
