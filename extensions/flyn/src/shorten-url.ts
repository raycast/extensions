import {
  BrowserExtension,
  Clipboard,
  LaunchProps,
  Toast,
  environment,
  getPreferenceValues,
  getSelectedText,
  showHUD,
  showToast,
} from "@raycast/api";
import { flynClient, withFlynAuth } from "./lib/auth";
import { showFlynError } from "./lib/errors";
import { extractUrl, validateSlug } from "./lib/url";

type Arguments = { url?: string; slug?: string };

async function fromSelection(): Promise<string | null> {
  try {
    return extractUrl(await getSelectedText());
  } catch {
    // No selection, or the frontmost app does not expose it.
    return null;
  }
}

async function fromClipboard(): Promise<string | null> {
  try {
    return extractUrl(await Clipboard.readText());
  } catch {
    return null;
  }
}

async function fromBrowserTab(): Promise<string | null> {
  if (!environment.canAccess(BrowserExtension)) return null;
  try {
    const tabs = await BrowserExtension.getTabs();
    const active = tabs.find((tab) => tab.active);
    return active ? extractUrl(active.url) : null;
  } catch {
    return null;
  }
}

async function findUrl(preferBrowserTab: boolean): Promise<string | null> {
  const selected = await fromSelection();
  if (selected) return selected;
  const order = preferBrowserTab ? [fromBrowserTab, fromClipboard] : [fromClipboard, fromBrowserTab];
  for (const source of order) {
    const url = await source();
    if (url) return url;
  }
  return null;
}

async function shortenUrl(props: LaunchProps<{ arguments: Arguments }>) {
  const { preferBrowserTab } = getPreferenceValues<{ preferBrowserTab?: boolean }>();
  const typed = props.arguments?.url?.trim() ?? "";
  const slug = props.arguments?.slug?.trim() ?? "";

  const slugProblem = validateSlug(slug);
  if (slugProblem) {
    await showToast({ style: Toast.Style.Failure, title: "Invalid back-half", message: slugProblem });
    return;
  }

  let url: string | null;
  if (typed) {
    url = extractUrl(typed, { allowBareHost: true });
    if (!url) {
      await showToast({ style: Toast.Style.Failure, title: "Not a URL", message: `"${typed}" is not a web address.` });
      return;
    }
  } else {
    url = await findUrl(Boolean(preferBrowserTab));
  }

  if (!url) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No URL found",
      message: "Type a URL, select one, copy one, or open a page in your browser.",
    });
    return;
  }

  const toast = await showToast({ style: Toast.Style.Animated, title: "Shortening", message: url });
  try {
    const result = await flynClient().shorten(url, slug || undefined);
    await Clipboard.copy(result.shortUrl);
    await toast.hide();
    await showHUD(`Copied ${result.shortUrl}`);
  } catch (error) {
    await toast.hide();
    await showFlynError(error, "Could not shorten the URL");
  }
}

export default withFlynAuth(shortenUrl);
