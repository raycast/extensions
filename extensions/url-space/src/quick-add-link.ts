import {
  getPreferenceValues,
  open,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { createLink, fetchMetadata, showApiErrorToast } from "./api";
import {
  getActiveTab,
  getClipboardUrl,
  getTabMetadata,
  isHttpUrl,
} from "./page-metadata";

const BROWSER_EXTENSION_URL = "https://www.raycast.com/browser-extension";
const TITLE_MAX = 255;

export default async function Command() {
  const preferences = getPreferenceValues<Preferences>();
  const tab = await getActiveTab();
  const url = tab?.url ?? (await getClipboardUrl());
  if (!url) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No URL to add",
      message:
        process.platform === "darwin"
          ? "Install the Raycast Browser Extension to add the active tab, or copy a URL first."
          : "Copy a URL, then run Quick Add Link again.",
      primaryAction:
        process.platform === "darwin"
          ? {
              title: "Install Browser Extension",
              onAction: () => open(BROWSER_EXTENSION_URL),
            }
          : undefined,
    });
    return;
  }

  if (!isHttpUrl(url)) {
    await showToast({
      style: Toast.Style.Failure,
      title: "The active tab isn't a web page",
      message: url,
    });
    return;
  }

  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Adding link",
  });

  try {
    let { title, description } = tab
      ? await getTabMetadata(tab)
      : { title: "", description: "" };
    if (!title || !description) {
      const metadata = await fetchMetadata(url).catch(() => undefined);
      title ||= metadata?.title ?? "";
      description ||= metadata?.description ?? "";
    }

    await createLink({
      url,
      // The API requires a title, so fall back to the URL itself.
      title: title || [...url].slice(0, TITLE_MAX).join(""),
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
