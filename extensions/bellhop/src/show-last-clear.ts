import { getPreferenceValues } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { applicationNames } from "./applications.ts";
import { replayContent } from "./lib/insights.ts";
import { loadStatistics } from "./statistics.ts";
import { showDetailed } from "./summary-panel.ts";

/**
 * Replay the last nonempty local result. Missing history yields a setup hint without
 * scanning or clearing notifications.
 */
export default async function ShowLastClear(): Promise<void> {
  try {
    const { last } = await loadStatistics();
    const { feedback, statistics } = getPreferenceValues<Preferences>();
    if (!last) {
      await showDetailed({
        kind: "replay",
        title: "No recorded clear yet",
        subtitle:
          statistics === false
            ? "Tracking is paused"
            : "Your next nonempty clear will appear here.",
        rows: [],
      });
      return;
    }
    const names =
      feedback === "private"
        ? new Map<string, string>()
        : await applicationNames();
    await showDetailed(replayContent(last, names));
  } catch (error) {
    await showFailureToast(error, { title: "Could not load the last clear" });
  }
}
