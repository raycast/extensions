import { captureException, closeMainWindow, open } from "@raycast/api";
import { readPreferredBrowser } from "./preferences";

/** Opens the search link in the preferred browser and leaves Raycast's windows as they are. Returns whether it opened. */
export async function openSearchLink(searchLink: string): Promise<boolean> {
  try {
    await open(searchLink, readPreferredBrowser());
  } catch (error) {
    captureException(error);
    return false;
  }
  return true;
}

/** Opens the search link, then closes Raycast's main window once it opened. Returns whether it opened. */
export async function openSearchLinkAndCloseMainWindow(searchLink: string): Promise<boolean> {
  const hasOpened = await openSearchLink(searchLink);
  if (hasOpened) await closeMainWindowAfterOpening();
  return hasOpened;
}

async function closeMainWindowAfterOpening(): Promise<void> {
  try {
    await closeMainWindow();
  } catch (error) {
    captureException(error);
  }
}
