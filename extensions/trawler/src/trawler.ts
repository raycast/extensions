import { Application, getApplications, open, showToast, Toast } from "@raycast/api";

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
