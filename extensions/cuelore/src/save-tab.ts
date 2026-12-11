import { showToast, Toast } from "@raycast/api";
import { save } from "./api";
import { currentTab } from "./browser";
import { saving } from "./notify";

export default async function Command() {
  const tab = await currentTab();
  if (!tab) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No browser tab found",
      message: "Bring the page to the front in Safari, Chrome, Arc, Edge or Brave.",
    });
    return;
  }
  await saving(() => save({ url: tab.url, title: tab.title }));
}
