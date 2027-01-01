import { Application, closeMainWindow, getApplications, open, popToRoot } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { CHROMIUM_BROWSERS } from "../chromium";
import { WINDOWS_MOZILLA_BROWSERS } from "../constants";
import { SupportedBrowsers } from "../interfaces";

async function findApplication(names: string[]): Promise<Application> {
  const lowerCaseNames = names.map((name) => name.toLowerCase());
  const application = (await getApplications()).find(({ name }) => lowerCaseNames.includes(name.toLowerCase()));
  if (!application) throw new Error(`${names[0]} was not found among the installed applications`);
  return application;
}

/** Opens the URL in the application with one of these names, or in the default browser if no names are given. */
export async function openInApplication(names: string[], url: string): Promise<void> {
  try {
    await open(url, names.length > 0 ? await findApplication(names) : undefined);
  } catch (error) {
    await showFailureToast(error, {
      title: `Cannot open ${names[0] ?? "the default browser"}`,
      primaryAction: { title: "Open in Default Browser", onAction: () => open(url) },
    });
    return;
  }
  await closeMainWindow({ clearRootSearch: true });
  await popToRoot();
}

const getWindowsApplicationNames = (browser: SupportedBrowsers) =>
  (WINDOWS_MOZILLA_BROWSERS[browser] ?? CHROMIUM_BROWSERS.find(({ id }) => id === browser))?.names ?? [];

export async function openNewTab(browser: SupportedBrowsers, url: string): Promise<void> {
  if (process.platform === "win32") return openInApplication(getWindowsApplicationNames(browser), url);

  let appName = "";
  switch (browser) {
    case SupportedBrowsers.Chrome:
      appName = "Google Chrome";
      break;
    case SupportedBrowsers.Firefox:
      appName = "Firefox";
      break;
    case SupportedBrowsers.Safari:
      appName = "Safari";
      break;
    case SupportedBrowsers.Edge:
      appName = "Microsoft Edge";
      break;
    case SupportedBrowsers.Brave:
      appName = "Brave Browser";
      break;
    case SupportedBrowsers.Vivaldi:
      appName = "Vivaldi";
      break;
    case SupportedBrowsers.Arc:
      appName = "Arc";
      break;
    case SupportedBrowsers.Opera:
      appName = "Opera";
      break;
    case SupportedBrowsers.Iridium:
      appName = "Iridium";
      break;
    case SupportedBrowsers.Orion:
      appName = "Orion";
      break;
    case SupportedBrowsers.Sidekick:
      appName = "Sidekick";
      break;
    case SupportedBrowsers.Dia:
      appName = "Dia";
      break;
    case SupportedBrowsers.Helium:
      appName = "Helium";
      break;
    case SupportedBrowsers.Comet:
      appName = "Comet";
      break;
    case SupportedBrowsers.ChatGPTAtlas:
      appName = "ChatGPT Atlas";
      break;
    case SupportedBrowsers.Zen:
      appName = "app.zen-browser.zen";
      break;
    case SupportedBrowsers.Roar:
      appName = "Roar";
      break;
    default:
      throw new Error(`Unsupported browser: ${browser}`);
  }

  popToRoot();
  closeMainWindow({ clearRootSearch: true });
  await open(url, appName);
}
