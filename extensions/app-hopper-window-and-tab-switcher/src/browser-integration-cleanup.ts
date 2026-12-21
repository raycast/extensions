import { getApplications } from "@raycast/api";
import path from "node:path";
import { disconnectSearch } from "./browsers/search-bridge";
import { removeSearchHost } from "./browsers/search-integration";
import { geckoConfig, type GeckoBrowserId } from "./browsers/gecko-config";
import { removeCompanionSessions, type CompanionRemovalState } from "./browsers/firefox";
import { removeFirefoxHost } from "./browsers/firefox-integration";
import { defaultZenResources, removeZenWorkspaceBridge } from "./browsers/zen-workspace-files";

export interface CleanupResult {
  id: GeckoBrowserId | "search";
  appName: string;
  message: string;
  manualProfiles: number;
  verifyProfiles: number;
  requestedProfiles: number;
  profiles: Record<string, CompanionRemovalState>;
  restartZen: boolean;
  error?: Error;
}

export async function removeBrowserIntegration(
  id: CleanupResult["id"],
  appPath?: string,
  previous?: CleanupResult,
): Promise<CleanupResult> {
  if (id === "search") {
    const result: CleanupResult = {
      id,
      appName: "Search",
      profiles: {},
      manualProfiles: 0,
      verifyProfiles: 0,
      requestedProfiles: 0,
      restartZen: false,
      message: "Local cleanup finished. If installed, remove App Hopper for Search in Search Settings → Extensions.",
    };
    try {
      await removeSearchHost(disconnectSearch);
    } catch (cause) {
      result.error = cause instanceof Error ? cause : new Error(String(cause));
      result.message = result.error.message;
    }
    return result;
  }
  const { appName, bundleId } = geckoConfig(id);
  const notes: string[] = [];
  let restartZen = previous?.restartZen ?? false;
  const profiles = { ...previous?.profiles };
  let error: Error | undefined;
  try {
    if (id === "zen") {
      const resources = appPath
        ? [path.join(appPath, "Contents", "Resources")]
        : [
            defaultZenResources,
            ...(await getApplications())
              .filter((app) => app.bundleId === bundleId)
              .map((app) => path.join(app.path, "Contents", "Resources")),
          ];
      for (const directory of new Set(resources)) {
        if (await removeZenWorkspaceBridge(directory)) restartZen = true;
      }
    }
    await removeFirefoxHost(async () => {
      const result = await removeCompanionSessions(id);
      Object.assign(profiles, result.profiles);
      if (result.error) throw result.error;
    }, id);
    notes.unshift("Local helper cleanup finished.");
  } catch (cause) {
    error = cause instanceof Error ? cause : new Error(String(cause));
    notes.push(`Cleanup needs attention. ${error.message} Resolve the issue and run cleanup again.`);
  }
  const states = Object.values(profiles);
  const manualProfiles = states.filter((state) => state === "manual").length;
  const verifyProfiles = states.filter((state) => state === "requested-verify").length;
  const requestedProfiles = states.length - manualProfiles;
  const profileCount = (count: number) => `${count} connected ${appName} ${count === 1 ? "profile" : "profiles"}`;
  if (requestedProfiles) notes.push(`Companion removal requested in ${profileCount(requestedProfiles)}.`);
  if (manualProfiles)
    notes.push(`Open about:addons to finish removing App Hopper Companion in ${profileCount(manualProfiles)}.`);
  if (verifyProfiles)
    notes.push(
      `Check about:addons in ${profileCount(verifyProfiles)} for a restored copy of App Hopper Companion. Removing a temporary add-on can restore the previously installed version. Remove that copy if present.`,
    );
  if (restartZen) notes.push("Restart Zen to unload the workspace bridge.");
  return {
    id,
    appName,
    message: notes.join(" "),
    profiles,
    manualProfiles,
    verifyProfiles,
    requestedProfiles,
    restartZen,
    error,
  };
}
