import { getPreferenceValues, showHUD } from "@raycast/api";

import { showMetrixErrorToast } from "./components/settings-actions";
import { refreshAllEnabledDashboards } from "./lib/metrix";

export default async function RefreshAllDashboards() {
  const preferences = getPreferenceValues<Preferences>();
  try {
    const result = await refreshAllEnabledDashboards(preferences);
    if (result.total === 0) {
      await showHUD("No enabled Metrix.Bar dashboards to refresh");
      return;
    }
    if (result.failed > 0) {
      await showHUD(`Refreshed ${result.refreshed} of ${result.total} Metrix.Bar dashboards`);
      return;
    }
    await showHUD(`Refreshed ${result.refreshed} Metrix.Bar ${result.refreshed === 1 ? "dashboard" : "dashboards"}`);
  } catch (error) {
    await showMetrixErrorToast("Could Not Refresh Dashboards", error);
  }
}
