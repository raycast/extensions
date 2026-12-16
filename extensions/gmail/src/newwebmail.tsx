import { showToast, Toast, open, showHUD, openExtensionPreferences } from "@raycast/api";
import { MissingOAuthClientIdError } from "./lib/oauth";
import { fullscreenNewMailWebUrl, getAuthorizedGmailClient, getGMailCurrentProfile } from "./lib/gmail";
import { showFailureToast } from "@raycast/utils";

export default async function NewWebMailMain() {
  try {
    const gmail = await getAuthorizedGmailClient();
    const profile = await getGMailCurrentProfile(gmail);
    const url = fullscreenNewMailWebUrl(profile);
    if (!url) {
      await showToast({ style: Toast.Style.Failure, title: "Error", message: "Could not generate url" });
      return;
    }
    await open(url);
    showHUD("Open New Mail in Browser");
  } catch (error) {
    if (error instanceof MissingOAuthClientIdError) {
      await showToast({
        style: Toast.Style.Failure,
        title: "OAuth Client ID Required",
        message: error.message,
        primaryAction: {
          title: "Open Extension Preferences",
          onAction: () => openExtensionPreferences(),
        },
      });
      return;
    }
    showFailureToast(error);
  }
}
