import { Application, closeMainWindow, getApplications, open, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

const MAC_APP_STORE = "https://apps.apple.com/app/id6839450548";
const WEBSITE = "https://gettrawler.app";

/** Finds an installed copy of Trawler (Trawler or Trawler Lite), preferring Trawler. */
export async function findTrawler(): Promise<Application | undefined> {
  const apps = await getApplications();
  const trawlers = apps.filter(
    (app) =>
      app.bundleId?.startsWith("app.gettrawler.Trawler") || app.name === "Trawler" || app.name === "Trawler Lite",
  );
  return trawlers.find((app) => app.name === "Trawler") ?? trawlers[0];
}

/** The link that opens Trawler at a search. Spaces become %20, not "+". */
export function searchLink(text: string): string {
  return `trawler://search?q=${encodeURIComponent(text)}`;
}

export async function showNotInstalled(): Promise<void> {
  await showToast({
    style: Toast.Style.Failure,
    title: "Trawler is not installed",
    message: "Get it from the Mac App Store or gettrawler.app.",
    primaryAction: {
      title: "Open Mac App Store",
      onAction: () => open(MAC_APP_STORE),
    },
    secondaryAction: {
      title: "Open gettrawler.app",
      onAction: () => open(WEBSITE),
    },
  });
}

/** Trawler's own syntax for "only inside this folder". A quote in the path is written twice. */
export function inFolder(folder: string): string {
  return `in:"${folder.replace(/"/g, '""')}"`;
}

/** Opens Trawler at a search and closes Raycast, or explains what went wrong. */
export async function openTrawlerSearch(query: string): Promise<void> {
  await withTrawler((trawler) => open(searchLink(query), trawler));
}

/**
 * Finds Trawler and runs `action` with it, then closes Raycast. Says so if Trawler isn't installed,
 * and shows any failure, including one while looking for the app.
 */
export async function withTrawler(action: (trawler: Application) => Promise<void>): Promise<void> {
  try {
    const trawler = await findTrawler();
    if (!trawler) {
      await showNotInstalled();
      return;
    }
    await action(trawler);
    await closeMainWindow();
  } catch (error) {
    await showFailureToast(error, { title: "Could not open Trawler" });
  }
}
