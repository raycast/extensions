import { getPreferenceValues, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { applicationNames } from "./applications.ts";
import { readKeepList } from "./keep-list.ts";
import { listingProblem, listNotificationSources } from "./lib/engine.ts";
import { peekContent } from "./lib/insights.ts";
import { toastOptions } from "./feedback.ts";
import { showDetailed } from "./summary-panel.ts";

/** Read-only even if a store or the protection list is unavailable. */
export default async function Peek(): Promise<void> {
  try {
    const [listing, rules, names] = await Promise.all([
      listNotificationSources(),
      readKeepList(),
      getPreferenceValues<Preferences>().feedback === "private"
        ? new Map<string, string>()
        : applicationNames(),
    ]);
    const issue = listingProblem(listing);
    if (issue) {
      await showToast(toastOptions(issue));
      return;
    }
    await showDetailed(peekContent(listing.sources, rules, names));
  } catch (error) {
    await showFailureToast(error, {
      title: "Could not preview waiting notifications",
    });
  }
}
