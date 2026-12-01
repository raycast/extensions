import { Toast, showHUD, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { openUrlOrMediaOnTv } from "./core/router";
import { getActiveBrowserMediaTab, pauseBrowserTab } from "./macos/browser-bridge";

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
    // Pause the browser video ONLY on the selected tab AFTER TV handoff succeeds
    await pauseBrowserTab(tab).catch(() => undefined);
    await showHUD(res.summary);
  } catch (err) {
    await showFailureToast(err, { title: "Browser handoff failed" });
  }
}
