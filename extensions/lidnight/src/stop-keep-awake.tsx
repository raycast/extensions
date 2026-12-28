import { Toast, open, showHUD, showToast } from "@raycast/api";
import { isLidnightInstalled } from "./status.ts";
import { APP_TAGLINE, DOWNLOAD_URL, STOP_URL } from "./urls.ts";

async function showInstallFallbackToast(title: string) {
  await showToast({
    style: Toast.Style.Failure,
    title,
    message: APP_TAGLINE,
    primaryAction: {
      title: "Download Lidnight",
      onAction: async (toast) => {
        await open(DOWNLOAD_URL);
        await toast.hide();
      },
    },
  });
}

export default async function StopKeepAwakeCommand() {
  if (!isLidnightInstalled()) {
    await showInstallFallbackToast("Lidnight Is Not Installed");
    return;
  }

  try {
    await open(STOP_URL);
    await showHUD("Lidnight: Stopped keep-awake");
  } catch {
    await showInstallFallbackToast("Could Not Open Lidnight");
  }
}
