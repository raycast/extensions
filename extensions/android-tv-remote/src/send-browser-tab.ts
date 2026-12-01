import { Toast, showHUD, showToast } from "@raycast/api";
import { openUrlOrMediaOnTv } from "./core/router";
import { getActiveBrowserMediaTab } from "./macos/browser-bridge";

export default async function SendBrowserTabCommand() {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Reading active browser tab…" });
  try {
    const tab = await getActiveBrowserMediaTab();
    toast.title = `Beaming from ${tab.browserName}…`;
    const res = await openUrlOrMediaOnTv(tab.url, {
      forceStartSeconds: tab.currentTimeSeconds,
      directMediaSrc: tab.directMediaSrc,
      mediaTitle: tab.title,
    });
    await showHUD(res.summary);
  } catch (err) {
    toast.style = Toast.Style.Failure;
    toast.title = "Browser handoff failed";
    toast.message = err instanceof Error ? err.message : String(err);
  }
}
