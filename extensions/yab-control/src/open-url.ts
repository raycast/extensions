import { getPreferenceValues, LaunchProps, showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { openInFront, toWebAddress } from "./lib/browser";
import { bringYabForward } from "./lib/ui";
import { runYab } from "./lib/yab";

export default async function Command(props: LaunchProps<{ arguments: Arguments.OpenUrl }>) {
  const address = toWebAddress(props.arguments.url);
  if (!address) {
    await showToast({
      style: Toast.Style.Failure,
      title: "That Isn't a Web Address",
      message: "Enter something like example.com or https://example.com/page.",
    });
    return;
  }

  const { openAs } = getPreferenceValues<Preferences.OpenUrl>();
  await showToast({ style: Toast.Style.Animated, title: "Opening in Yab…" });
  try {
    if (openAs === "link") {
      // Yab handles this like a link clicked in another app, which may open a Small Window.
      await runYab([address], { timeoutMs: 30_000 });
    } else {
      // The page loads first and is then brought in front as a tab of the person's own.
      await openInFront(address);
      await bringYabForward();
    }
    await showHUD("Opened in Yab");
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't Open the Page" });
  }
}
