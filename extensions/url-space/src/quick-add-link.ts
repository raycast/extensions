import {
  getPreferenceValues,
  open,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { createLink, fetchMetadata, showApiErrorToast } from "./api";
import { getActiveTab, getTabMetadata, isHttpUrl } from "./page-metadata";

const BROWSER_EXTENSION_URL = "https://www.raycast.com/browser-extension";
const TITLE_MAX = 255;

export default async function Command() {
  const preferences = getPreferenceValues<Preferences>();
  const tab = await getActiveTab();
  if (!tab) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Browser Extension required",
      message:
        "Quick Add reads the active tab through the Raycast Browser Extension.",
      primaryAction: {
        title: "Install Browser Extension",
        onAction: () => open(BROWSER_EXTENSION_URL),
      },
    });
    return;
  }

  if (!isHttpUrl(tab.url)) {
    await showToast({
      style: Toast.Style.Failure,
      title: "The active tab isn't a web page",
      message: tab.url,
    });
    return;
  }

  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Adding link",
  });

  try {
    let { title, description } = await getTabMetadata(tab);
    if (!title || !description) {
      const metadata = await fetchMetadata(tab.url).catch(() => undefined);
      title ||= metadata?.title ?? "";
      description ||= metadata?.description ?? "";
    }

    await createLink({
      url: tab.url,
      // The API requires a title, so fall back to the URL itself.
      title: title || [...tab.url].slice(0, TITLE_MAX).join(""),
      description,
      tags: [],
      favourite: preferences.favouriteByDefault,
      forLater: preferences.forLaterByDefault,
    });

    await toast.hide();
    await showHUD("Link added to url.space");
  } catch (error) {
    await toast.hide();
    await showApiErrorToast(error, "Could not add link");
  }
}
