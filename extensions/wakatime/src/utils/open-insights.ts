import { launchCommand, LaunchType } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import type { InsightContext } from "../coding-insights";

export async function openInsights(context?: InsightContext) {
  try {
    await launchCommand({ name: "coding-insights", type: LaunchType.UserInitiated, context });
  } catch (error) {
    await showFailureToast(error, { title: "Could not open Coding Insights" });
  }
}
