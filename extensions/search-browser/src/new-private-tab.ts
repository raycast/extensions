import { LaunchProps, getPreferenceValues, open, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import {
  createNewPrivateTab,
  isAccessibilityPermissionError,
  isAutomationPermissionError,
  isSearchBrowserInstalled,
  openUrlInPrivateTab,
  showNotInstalledToast,
} from "./lib/browser";
import { PRIVACY_ACCESSIBILITY_URL, PRIVACY_AUTOMATION_URL, SearchEngineId } from "./lib/constants";
import { readBrowserSettings } from "./lib/data";
import { buildNavigableUrl, getDomain, looksLikeUrl } from "./lib/utils";

export default async function NewPrivateTabCommand(props: LaunchProps<{ arguments: Arguments.NewPrivateTab }>) {
  if (!(await isSearchBrowserInstalled())) {
    await showNotInstalledToast();
    return;
  }

  const query = props.arguments.query?.trim() || "";

  try {
    if (query) {
      const preferences = getPreferenceValues<Preferences>();
      const settings = looksLikeUrl(query) ? null : readBrowserSettings();
      const { url, isSearch, engineName } = buildNavigableUrl(
        query,
        preferences.searchEngine as SearchEngineId | undefined,
        settings
      );
      await openUrlInPrivateTab(url);
      await showHUD(isSearch ? `Searching ${engineName} in Private Tab` : `Opened ${getDomain(url)} in Private Tab`);
      return;
    }

    await createNewPrivateTab();
    await showHUD("Opened New Private Tab in Search Browser");
  } catch (error) {
    await showFailureToast(error, {
      title: "Failed to open private tab",
      primaryAction: isAccessibilityPermissionError(error)
        ? {
            title: "Open Accessibility Settings",
            onAction: () => open(PRIVACY_ACCESSIBILITY_URL),
          }
        : isAutomationPermissionError(error)
          ? {
              title: "Open Automation Settings",
              onAction: () => open(PRIVACY_AUTOMATION_URL),
            }
          : undefined,
    });
  }
}
