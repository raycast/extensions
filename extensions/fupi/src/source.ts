import {
  BrowserExtension,
  Clipboard,
  environment,
  getSelectedText,
} from "@raycast/api";
import { findUrl } from "./api";

export type UrlSource = "selection" | "browser" | "clipboard";

/**
 * The address to shorten, looked for in order: text selected in the front app,
 * the clipboard, then the active browser tab (when the Raycast browser
 * extension is installed). The tab comes last because one is nearly always
 * open, so it would otherwise hide an address the person just copied.
 */
export async function findSourceUrl(): Promise<
  { url: string; source: UrlSource } | undefined
> {
  try {
    const url = findUrl(await getSelectedText());
    if (url) return { url, source: "selection" };
  } catch {
    // Nothing selected, or the front app does not share its selection.
  }

  const copied = findUrl(await Clipboard.readText());
  if (copied) return { url: copied, source: "clipboard" };

  const tab = await activeTabUrl();
  return tab ? { url: tab, source: "browser" } : undefined;
}

/** The active browser tab's address, if the Raycast browser extension can reach one. */
export async function activeTabUrl(): Promise<string | undefined> {
  if (!environment.canAccess(BrowserExtension)) return undefined;
  try {
    const tab = (await BrowserExtension.getTabs()).find((t) => t.active);
    return findUrl(tab?.url);
  } catch {
    // No browser connected.
    return undefined;
  }
}

export const SOURCE_LABEL: Record<UrlSource, string> = {
  selection: "selected text",
  browser: "the browser tab",
  clipboard: "the clipboard",
};
