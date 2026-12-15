import { isNewerCompanion, type SearchCompanionRelease } from "./browsers/companion-release";
import type { SearchCompanion } from "./browsers/search-companion";

export interface SearchSetupStatus {
  installed: boolean;
  version?: string;
  versions: string[];
  missingBackground?: boolean;
  bundled: SearchCompanion;
  release?: SearchCompanionRelease;
}

export function searchSetup({ installed, version, versions, bundled, release }: SearchSetupStatus) {
  const available = release?.version ?? bundled.version;
  const connected = versions.length > 0;
  const runningAhead = (target: string) => versions.some((running) => isNewerCompanion(running, target));
  const newerRunning = runningAhead(available);
  const update = !!version && !newerRunning && isNewerCompanion(available, version);
  const needsReload = !!version && versions.some((running) => isNewerCompanion(version, running));
  const prepare = !version && !newerRunning;
  const steps = ["# Search Integration"];
  if (connected) steps.push(`Connected — companion ${versions.join(", ")}.`);
  else if (installed) steps.push("Waiting for Search.");
  if (update) {
    steps.push(
      `Companion ${available} is available. Choose **Update Search Companion**, then reload it in Search → Settings → Extensions.`,
    );
  } else if (needsReload) {
    steps.push(
      `Companion ${version} is installed. Reload **App Hopper for Search** in Search → Settings → Extensions, then choose **Check Connection**.`,
    );
  } else if (newerRunning && (!version || runningAhead(version))) {
    steps.push("Search is running a newer companion. Check for updates before replacing the local files.");
  }
  if (prepare) {
    const source = release ? "download and verify" : "use the bundled";
    steps.push(
      `Choose **Prepare Search Companion** to ${source} version ${available}. Finder will select the companion folder.`,
    );
  }
  if (!connected && !update && (version || prepare)) {
    if (version)
      steps.push(
        `Companion ${version} is installed. Reload it in Search if already added, or choose **Show Companion in Finder**.`,
      );
    steps.push(
      "In **Search → Settings → Extensions**, choose **Load an unpacked extension → Choose…**. Select the **companion** folder and click **Load Extension**.",
      "Confirm **Add Extension**, then return here and choose **Check Connection**.",
    );
  }
  const canUseBundle = prepare && !!release && !runningAhead(bundled.version);
  return { markdown: steps.join("\n\n"), update, prepare, canUseBundle };
}
