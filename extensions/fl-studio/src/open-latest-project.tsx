import { open, openExtensionPreferences, showHUD, showToast, Toast } from "@raycast/api";
import { scanAllLocationsProjects } from "./lib/project-scanner.js";
import { DEFAULT_PROJECT_SORT, filterAndSortProjects } from "./lib/project-search.js";
import { loadLocations } from "./repositories/locations.js";
import { errorMessage, getProjectLocations, PRIMARY_LOCATION_ID, resolvePrimaryLocation } from "./utils.js";

export default async function Command() {
  try {
    const [primaryResolution, saved] = await Promise.all([resolvePrimaryLocation(), loadLocations().catch(() => [])]);
    const locations = getProjectLocations(primaryResolution.location, saved ?? []);

    if (locations.length === 0) {
      throw new Error(
        primaryResolution.missingMessage ??
          "Could not locate your FL Studio Projects folder. Set it in Extension Preferences.",
      );
    }

    const scans = await scanAllLocationsProjects(locations, PRIMARY_LOCATION_ID);
    const [latest] = filterAndSortProjects(
      scans.flatMap(({ projects }) => projects),
      "",
      DEFAULT_PROJECT_SORT,
    );

    if (!latest) {
      const message = scans.some(({ health }) => health.status === "available")
        ? "No .flp files found in your available project locations."
        : "None of your project locations could be scanned.";
      throw new Error(message);
    }

    await open(latest.latestFile.path);
    await showHUD(`Opened ${latest.name}`);
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open project",
      message: errorMessage(error),
      primaryAction: {
        title: "Open Extension Preferences",
        onAction: openExtensionPreferences,
      },
    });
  }
}
