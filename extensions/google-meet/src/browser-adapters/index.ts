import type { Application } from "@raycast/api";
import { MeetError } from "../errors";
import type { SupportedBrowsers } from "../utils/scripts";
import { createArcFamilyAdapter } from "./arc";
import { createChromiumAdapter } from "./chromium";
import { createFirefoxFamilyAdapter } from "./firefox";
import { createSafariAdapter } from "./safari";
import { createStandardTabsAdapter } from "./standard-tabs";
import { SEARCH_BUNDLE_ID } from "../utils/scripts";
import type { MeetingUrlSource } from "./types";

export function getAdapterForBrowser(browserName: SupportedBrowsers, application: Application): MeetingUrlSource {
  switch (browserName) {
    case "Safari":
      return createSafariAdapter();
    case "Search":
      return createStandardTabsAdapter("Search", SEARCH_BUNDLE_ID);
    case "Arc":
    case "Dia":
    case "Ardia":
      return createArcFamilyAdapter(browserName);
    case "Firefox":
    case "Firefox Developer Edition":
    case "Mozilla Firefox":
    case "Zen":
      return createFirefoxFamilyAdapter(browserName);
    case "Google Chrome":
    case "Brave Browser":
    case "Helium":
    case "Microsoft Edge":
    case "Opera":
    case "Aside":
    case "QQ":
    case "Sogou Explorer":
    case "Vivaldi":
    case "Yandex":
    case "yab":
      return createChromiumAdapter(application);
    default: {
      const unsupportedBrowser: never = browserName;
      throw new MeetError("UNSUPPORTED_BROWSER", { message: `"${unsupportedBrowser}" isn't a supported browser.` });
    }
  }
}

export type { MeetingUrlSource } from "./types";
